import { eq, inArray } from "drizzle-orm";
import type { Diet, KnownAllergen, VegType } from "@/server/contracts/safety";
import { getDb } from "@/server/db/client";
import { dishes, restaurants } from "@/server/db/schema";
import { checkAllergens } from "@/server/safety/allergens";
import { checkCity, checkRestaurantOpen, normalizeServedCity } from "@/server/safety/availability";
import { checkDiet } from "@/server/safety/diet";
import { calculateEtaMinutes } from "@/server/safety/eta";

export type IstTimeSlot = "morning" | "noon" | "afternoon" | "evening" | "night" | "late";

export type WeatherCondition = "rain" | "cool" | "hot" | "mild";

export interface CityWeatherSnapshot {
  temperatureC: number;
  precipitationMm: number;
  weatherCode: number;
  condition: WeatherCondition;
  fetchedAtMs: number;
}

export interface SuggestionCatalogEntry {
  dishId: string;
  dishName: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  cuisine: string;
  isOpen: boolean;
  lat: number;
  lng: number;
}

export interface SuggestionItem {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  price: number;
  rating: number;
  eta_minutes: number;
  reason: string;
  prompt: string;
}

export interface SuggestionsResult {
  city: string;
  slot: IstTimeSlot;
  weather: {
    condition: WeatherCondition;
    temperature_c: number;
    precipitation_mm: number;
  } | null;
  suggestions: SuggestionItem[];
  attribution: "Weather data by Open-Meteo.com";
  hint?: string;
}

export interface SuggestionsDeps {
  weatherFetcher?: (lat: number, lng: number) => Promise<CityWeatherSnapshot | null>;
  catalogLoader?: (city: string) => Promise<SuggestionCatalogEntry[]>;
  bypassWeatherCache?: boolean;
}

export const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;
const WEATHER_TIMEOUT_MS = 3000;

const weatherCache = new Map<string, CityWeatherSnapshot>();

const TIME_RULES: Record<IstTimeSlot, { cuisines: string[]; keywords: string[]; label: string }> = {
  morning: {
    cuisines: ["South Indian", "North Indian"],
    keywords: ["idli", "dosa", "upma", "vada", "paratha", "chole bhature"],
    label: "Morning breakfast pick",
  },
  noon: {
    cuisines: ["North Indian", "South Indian", "Biryani", "Seafood"],
    keywords: ["thali", "dal", "rice", "biryani", "paneer butter masala", "butter chicken"],
    label: "Midday meal pick",
  },
  afternoon: {
    cuisines: ["Street Food", "Healthy", "Desserts", "South Indian"],
    keywords: ["pav bhaji", "vada pav", "chaat", "dabeli", "idli", "custard"],
    label: "Afternoon snack pick",
  },
  evening: {
    cuisines: ["Street Food", "Chinese"],
    keywords: [
      "pani puri",
      "bhel puri",
      "pav bhaji",
      "vada pav",
      "dabeli",
      "kathi roll",
      "chilli paneer",
    ],
    label: "Evening snack & chaat pick",
  },
  night: {
    cuisines: ["Biryani", "North Indian", "Chinese", "Seafood"],
    keywords: [
      "biryani",
      "kadai paneer",
      "dal makhani",
      "hakka noodles",
      "rogan josh",
      "butter chicken",
    ],
    label: "Dinner & biryani pick",
  },
  late: {
    cuisines: ["Healthy", "Desserts", "South Indian"],
    keywords: ["khichdi", "salad", "chaat", "idli", "upma", "custard"],
    label: "Light late-night pick",
  },
};

const WEATHER_RULES: Record<
  Exclude<WeatherCondition, "mild">,
  { cuisines: string[]; keywords: string[] }
> = {
  rain: {
    cuisines: ["Street Food", "Biryani", "Chinese", "North Indian"],
    keywords: [
      "vada",
      "pav bhaji",
      "biryani",
      "manchurian",
      "noodles",
      "paratha",
      "chole",
      "gulab jamun",
    ],
  },
  cool: {
    cuisines: ["Biryani", "North Indian", "Street Food"],
    keywords: ["biryani", "dal", "paratha", "vada", "gulab jamun", "pav bhaji", "kadai"],
  },
  hot: {
    cuisines: ["Desserts", "Healthy"],
    keywords: ["custard", "rasmalai", "salad", "chaat", "khichdi", "lemon rice"],
  },
};

/** Compute the Indian Standard Time (UTC+05:30) meal slot deterministically. */
export function getIstTimeSlot(now: Date): IstTimeSlot {
  const istMs = now.getTime() + 330 * 60 * 1000;
  const hour = new Date(istMs).getUTCHours();
  if (hour >= 5 && hour <= 10) return "morning";
  if (hour >= 11 && hour <= 14) return "noon";
  if (hour >= 15 && hour <= 16) return "afternoon";
  if (hour >= 17 && hour <= 19) return "evening";
  if (hour >= 20 && hour <= 22) return "night";
  return "late";
}

/** Map Open-Meteo precipitation, WMO code, and temperature to our 4 weather buckets. */
export function classifyWeather(
  temperatureC: number,
  precipitationMm: number,
  weatherCode: number
): WeatherCondition {
  const isRainCode =
    (weatherCode >= 51 && weatherCode <= 67) ||
    (weatherCode >= 80 && weatherCode <= 82) ||
    (weatherCode >= 95 && weatherCode <= 99);
  if (precipitationMm > 0 || isRainCode) return "rain";
  if (temperatureC < 20) return "cool";
  if (temperatureC >= 30) return "hot";
  return "mild";
}

export function clearWeatherCacheForTests(): void {
  weatherCache.clear();
}

async function fetchOpenMeteoWeather(
  lat: number,
  lng: number,
  nowMs: number
): Promise<CityWeatherSnapshot | null> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    "&current=temperature_2m,precipitation,weather_code";
  const res = await fetch(url, { signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS) });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    current?: { temperature_2m?: unknown; precipitation?: unknown; weather_code?: unknown };
  };
  const temp = Number(body.current?.temperature_2m);
  const precip = Number(body.current?.precipitation ?? 0);
  const code = Number(body.current?.weather_code ?? 0);
  if (!Number.isFinite(temp)) return null;

  return {
    temperatureC: temp,
    precipitationMm: Number.isFinite(precip) ? precip : 0,
    weatherCode: Number.isFinite(code) ? code : 0,
    condition: classifyWeather(
      temp,
      Number.isFinite(precip) ? precip : 0,
      Number.isFinite(code) ? code : 0
    ),
    fetchedAtMs: nowMs,
  };
}

async function loadDbCatalogForCity(city: string): Promise<SuggestionCatalogEntry[]> {
  const db = getDb();
  const restRows = await db.select().from(restaurants).where(eq(restaurants.city, city));
  if (restRows.length === 0) return [];
  const restMap = new Map(restRows.map((r) => [r.id, r]));
  const dishRows = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, [...restMap.keys()]));

  const out: SuggestionCatalogEntry[] = [];
  for (const d of dishRows) {
    const r = restMap.get(d.restaurantId);
    if (!r) continue;
    out.push({
      dishId: d.id,
      dishName: d.name,
      vegType: d.vegType as VegType,
      jainFriendly: d.jainFriendly,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      rating: d.rating,
      restaurantId: r.id,
      restaurantName: r.name,
      restaurantCity: r.city,
      cuisine: r.cuisine,
      isOpen: r.isOpen,
      lat: r.lat,
      lng: r.lng,
    });
  }
  return out;
}

function buildSuggestionReason(
  city: string,
  slot: IstTimeSlot,
  weather: CityWeatherSnapshot | null,
  matchedWeather: boolean
): string {
  if (weather && matchedWeather && weather.condition !== "mild") {
    const rounded = Math.round(weather.temperatureC);
    if (weather.condition === "rain") return `It is raining in ${city} (${rounded}°C)`;
    if (weather.condition === "cool") return `Cool weather in ${city} (${rounded}°C)`;
    if (weather.condition === "hot") return `Warm weather in ${city} (${rounded}°C)`;
  }
  return `${TIME_RULES[slot].label} in ${city}`;
}

export async function getSuggestions(
  input: {
    city: string;
    diet?: Diet;
    allergens?: readonly KnownAllergen[];
    defaultBudget?: number | null;
    now?: Date;
    limit?: number;
  },
  deps?: SuggestionsDeps
): Promise<SuggestionsResult> {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const slot = getIstTimeSlot(now);
  const limit = Math.max(1, Math.min(6, input.limit ?? 3));

  const servedCity = normalizeServedCity(input.city);
  if (!servedCity) {
    return {
      city: input.city,
      slot,
      weather: null,
      suggestions: [],
      attribution: "Weather data by Open-Meteo.com",
      hint: "We deliver in Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai.",
    };
  }

  const catalog = deps?.catalogLoader
    ? await deps.catalogLoader(servedCity)
    : await loadDbCatalogForCity(servedCity);

  if (catalog.length === 0) {
    return {
      city: servedCity,
      slot,
      weather: null,
      suggestions: [],
      attribution: "Weather data by Open-Meteo.com",
    };
  }

  // City center coordinates computed cleanly from unique restaurant coordinates.
  const uniqueCoords = new Map<string, { lat: number; lng: number }>();
  for (const row of catalog) {
    if (!uniqueCoords.has(row.restaurantId)) {
      uniqueCoords.set(row.restaurantId, { lat: row.lat, lng: row.lng });
    }
  }
  const coordsList = [...uniqueCoords.values()];
  const centerLat = coordsList.reduce((s, r) => s + r.lat, 0) / coordsList.length;
  const centerLng = coordsList.reduce((s, r) => s + r.lng, 0) / coordsList.length;

  let weather: CityWeatherSnapshot | null = null;
  const cached = !deps?.bypassWeatherCache ? weatherCache.get(servedCity) : undefined;
  if (cached && nowMs - cached.fetchedAtMs < WEATHER_CACHE_TTL_MS) {
    weather = cached;
  } else {
    try {
      weather = deps?.weatherFetcher
        ? await deps.weatherFetcher(centerLat, centerLng)
        : await fetchOpenMeteoWeather(centerLat, centerLng, nowMs);
      if (weather && !deps?.bypassWeatherCache) {
        weatherCache.set(servedCity, weather);
      }
    } catch {
      weather = null;
    }
  }

  const diet: Diet = input.diet ?? "veg";
  const userAllergens = input.allergens ?? [];
  const budget = input.defaultBudget ?? null;
  const timeRule = TIME_RULES[slot];
  const weatherRule =
    weather && weather.condition !== "mild" ? WEATHER_RULES[weather.condition] : null;

  const scored: Array<{
    row: SuggestionCatalogEntry;
    score: number;
    matchedWeather: boolean;
  }> = [];

  for (const row of catalog) {
    if (!checkRestaurantOpen(row.isOpen, row.restaurantName).ok) continue;
    if (!checkCity(servedCity, row.restaurantCity).ok) continue;
    if (!checkDiet(diet, row.vegType, row.jainFriendly, row.dishName).ok) continue;
    if (!checkAllergens(row.allergens, userAllergens, row.dishName).ok) continue;
    if (budget !== null && row.price > budget) continue;

    const dishLower = row.dishName.toLowerCase();
    let score = 0;
    let matchedWeather = false;

    if (weatherRule) {
      if (weatherRule.keywords.some((k) => dishLower.includes(k))) {
        score += 6;
        matchedWeather = true;
      } else if (weatherRule.cuisines.includes(row.cuisine)) {
        score += 3;
        matchedWeather = true;
      }
    }

    if (timeRule.keywords.some((k) => dishLower.includes(k))) {
      score += 4;
    } else if (timeRule.cuisines.includes(row.cuisine)) {
      score += 2;
    }

    score += row.rating * 0.4;
    scored.push({ row, score, matchedWeather });
  }

  scored.sort((a, b) => b.score - a.score || a.row.price - b.row.price);

  const picked: SuggestionItem[] = [];
  const seenBaseDish = new Set<string>();
  const seenRestaurants = new Set<string>();

  for (const cand of scored) {
    const baseName = cand.row.dishName.replace(/\s*\([^)]*\)$/, "").toLowerCase();
    if (seenBaseDish.has(baseName)) continue;
    if (seenRestaurants.has(cand.row.restaurantId) && picked.length < limit) {
      // Prefer variety across restaurants on the first pass.
      continue;
    }
    seenBaseDish.add(baseName);
    seenRestaurants.add(cand.row.restaurantId);
    picked.push({
      dish_id: cand.row.dishId,
      dish_name: cand.row.dishName,
      restaurant_id: cand.row.restaurantId,
      restaurant_name: cand.row.restaurantName,
      cuisine: cand.row.cuisine,
      price: cand.row.price,
      rating: cand.row.rating,
      eta_minutes: calculateEtaMinutes({
        restaurantLat: cand.row.lat,
        restaurantLng: cand.row.lng,
        userLat: centerLat,
        userLng: centerLng,
        prepMinutesList: [cand.row.prepMinutes],
      }),
      reason: buildSuggestionReason(servedCity, slot, weather, cand.matchedWeather),
      prompt: `Order ${cand.row.dishName} from ${cand.row.restaurantName}`,
    });
    if (picked.length >= limit) break;
  }

  // Fallback second pass if fewer than limit unique restaurants matched
  if (picked.length < limit) {
    for (const cand of scored) {
      const baseName = cand.row.dishName.replace(/\s*\([^)]*\)$/, "").toLowerCase();
      if (seenBaseDish.has(baseName)) continue;
      seenBaseDish.add(baseName);
      picked.push({
        dish_id: cand.row.dishId,
        dish_name: cand.row.dishName,
        restaurant_id: cand.row.restaurantId,
        restaurant_name: cand.row.restaurantName,
        cuisine: cand.row.cuisine,
        price: cand.row.price,
        rating: cand.row.rating,
        eta_minutes: calculateEtaMinutes({
          restaurantLat: cand.row.lat,
          restaurantLng: cand.row.lng,
          userLat: centerLat,
          userLng: centerLng,
          prepMinutesList: [cand.row.prepMinutes],
        }),
        reason: buildSuggestionReason(servedCity, slot, weather, cand.matchedWeather),
        prompt: `Order ${cand.row.dishName} from ${cand.row.restaurantName}`,
      });
      if (picked.length >= limit) break;
    }
  }

  return {
    city: servedCity,
    slot,
    weather: weather
      ? {
          condition: weather.condition,
          temperature_c: weather.temperatureC,
          precipitation_mm: weather.precipitationMm,
        }
      : null,
    suggestions: picked,
    attribution: "Weather data by Open-Meteo.com",
  };
}
