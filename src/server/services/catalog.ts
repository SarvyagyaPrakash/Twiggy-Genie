import { and, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import type { SearchRestaurantsQuery } from "@/server/contracts/catalog";
import { SERVED_CITIES, type Diet, type VegType } from "@/server/contracts/safety";
import { getDb } from "@/server/db/client";
import { dishes, profiles, restaurants } from "@/server/db/schema";
import {
  checkCity,
  checkRestaurantOpen,
  isServedCity,
  normalizeCity,
} from "@/server/safety/availability";
import { checkDishForPerson } from "@/server/safety/table";
import { calculateTravelMinutes, UNSERVED_CITY_FALLBACK_TRAVEL_MINUTES } from "@/server/safety/eta";
import { mergeAllergens, mergeDiet } from "@/server/safety/stricter";

export interface UserCoordinates {
  lat: number;
  lng: number;
  estimated: boolean;
}

export async function resolveUserCoordinates(
  city: string,
  userLat: number | null,
  userLng: number | null
): Promise<UserCoordinates | null> {
  if (userLat != null && userLng != null) {
    return { lat: userLat, lng: userLng, estimated: false };
  }

  const normalizedCity = normalizeCity(city);
  if (!normalizedCity) {
    return null;
  }

  const db = getDb();
  const [avg] = await db
    .select({
      avgLat: sql<number | null>`avg(${restaurants.lat})`,
      avgLng: sql<number | null>`avg(${restaurants.lng})`,
    })
    .from(restaurants)
    .where(ilike(restaurants.city, normalizedCity));

  if (avg?.avgLat != null && avg?.avgLng != null) {
    return { lat: avg.avgLat, lng: avg.avgLng, estimated: true };
  }

  return null;
}

export function resolveTravelForRestaurant(
  coords: UserCoordinates | null,
  restaurantLat: number,
  restaurantLng: number
): { travelMinutes: number; estimated: boolean } {
  if (!coords) {
    // Unserved city without user coordinates: restaurant coords + flat 15m travel
    return {
      travelMinutes: UNSERVED_CITY_FALLBACK_TRAVEL_MINUTES,
      estimated: true,
    };
  }
  return {
    travelMinutes: calculateTravelMinutes(restaurantLat, restaurantLng, coords.lat, coords.lng),
    estimated: coords.estimated,
  };
}

async function getUserProfileOrThrow(userId: string) {
  const db = getDb();
  const [profile] = await db
    .select({
      city: profiles.city,
      lat: profiles.lat,
      lng: profiles.lng,
      diet: profiles.diet,
      allergens: profiles.allergens,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  if (!profile) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "User profile not found.");
  }

  return profile;
}

export async function searchRestaurants(userId: string, params: SearchRestaurantsQuery) {
  const profile = await getUserProfileOrThrow(userId);
  const effectiveDiet = mergeDiet(profile.diet as Diet, params.diet);
  const effectiveAllergens = mergeAllergens(profile.allergens, params.exclude_allergens);
  const profileCity = normalizeCity(profile.city);
  const targetCity = params.city ? normalizeCity(params.city) : profileCity;

  const cityCheck = checkCity(profileCity, targetCity);
  if (!cityCheck.ok) {
    throw new AppError(422, cityCheck.code, cityCheck.message);
  }

  const coords = await resolveUserCoordinates(targetCity, profile.lat, profile.lng);
  const db = getDb();

  const restaurantConditions = [eq(restaurants.isOpen, true), ilike(restaurants.city, targetCity)];

  if (params.cuisine) {
    restaurantConditions.push(ilike(restaurants.cuisine, `%${params.cuisine}%`));
  }
  if (params.min_rating !== undefined) {
    restaurantConditions.push(gte(restaurants.rating, params.min_rating));
  }

  // Explicit column selection — NEVER select description
  const candidateRestaurants = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      lat: restaurants.lat,
      lng: restaurants.lng,
      rating: restaurants.rating,
      open_hours: restaurants.openHours,
      is_open: restaurants.isOpen,
      price_band: restaurants.priceBand,
    })
    .from(restaurants)
    .where(and(...restaurantConditions));

  if (candidateRestaurants.length === 0) {
    const baseResponse: {
      city: string;
      eta_estimated: boolean;
      restaurants: [];
      hint?: string;
    } = {
      city: targetCity,
      eta_estimated: coords?.estimated ?? true,
      restaurants: [],
    };
    if (!isServedCity(targetCity)) {
      baseResponse.hint = `We deliver in ${SERVED_CITIES.join(", ")}. Pass city=... to search one of them.`;
    }
    return baseResponse;
  }

  const restaurantIds = candidateRestaurants.map((r) => r.id);
  const dishConditions = [inArray(dishes.restaurantId, restaurantIds)];

  if (params.max_price !== undefined) {
    dishConditions.push(lte(dishes.price, params.max_price));
  }
  if (params.min_spice !== undefined) {
    dishConditions.push(gte(dishes.spiceLevel, params.min_spice));
  }

  const candidateDishes = await db
    .select({
      id: dishes.id,
      restaurant_id: dishes.restaurantId,
      name: dishes.name,
      veg_type: dishes.vegType,
      jain_friendly: dishes.jainFriendly,
      spice_level: dishes.spiceLevel,
      allergens: dishes.allergens,
      price: dishes.price,
      prep_minutes: dishes.prepMinutes,
      rating: dishes.rating,
    })
    .from(dishes)
    .where(and(...dishConditions));

  const queryLower = params.query?.toLowerCase();
  const queryWords = queryLower ? queryLower.split(/\s+/).filter((w) => w.length >= 3) : [];
  const dishesByRestaurant = new Map<string, typeof candidateDishes>();
  for (const dish of candidateDishes) {
    const list = dishesByRestaurant.get(dish.restaurant_id) ?? [];
    list.push(dish);
    dishesByRestaurant.set(dish.restaurant_id, list);
  }

  const collectMatches = (tokens: string[] | null) => {
    const matched = [];
    for (const restaurant of candidateRestaurants) {
      const travel = resolveTravelForRestaurant(coords, restaurant.lat, restaurant.lng);
      const travelMinutes = travel.travelMinutes;
      const restText = `${restaurant.name} ${restaurant.cuisine}`.toLowerCase();
      const restaurantMatchesQuery =
        !queryLower ||
        (tokens ? tokens.some((w) => restText.includes(w)) : restText.includes(queryLower));

      const rawDishes = dishesByRestaurant.get(restaurant.id) ?? [];
      const matchingSafeDishes = rawDishes
        .filter((dish) => {
          if (queryLower && !restaurantMatchesQuery) {
            const dishLower = dish.name.toLowerCase();
            const dishHit = tokens
              ? tokens.some((w) => dishLower.includes(w))
              : dishLower.includes(queryLower);
            if (!dishHit) return false;
          }
          const etaMinutes = dish.prep_minutes + travelMinutes;
          if (params.max_eta !== undefined && etaMinutes > params.max_eta) {
            return false;
          }
          const safety = checkDishForPerson(
            {
              id: dish.id,
              name: dish.name,
              vegType: dish.veg_type as VegType,
              jainFriendly: dish.jain_friendly,
              allergens: dish.allergens,
            },
            { diet: effectiveDiet, allergens: effectiveAllergens }
          );
          return safety.ok;
        })
        .sort((a, b) => b.rating - a.rating || a.price - b.price)
        .slice(0, 5)
        .map((dish) => ({
          ...dish,
          eta_minutes: dish.prep_minutes + travelMinutes,
          eta_estimated: travel.estimated,
        }));

      if (matchingSafeDishes.length === 0) {
        continue;
      }

      const minEta = Math.min(...matchingSafeDishes.map((d) => d.eta_minutes));
      matched.push({
        ...restaurant,
        travel_minutes: travelMinutes,
        eta_minutes: minEta,
        eta_estimated: travel.estimated,
        dishes: matchingSafeDishes,
      });
    }
    return matched;
  };

  let results = collectMatches(null);
  if (results.length === 0 && queryWords.length > 1) {
    results = collectMatches(queryWords);
  }

  results.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);

  return {
    city: targetCity,
    eta_estimated: coords?.estimated ?? true,
    restaurants: results.slice(0, params.limit),
  };
}

export async function getRestaurantMenu(userId: string, restaurantId: string) {
  const profile = await getUserProfileOrThrow(userId);
  const effectiveDiet = profile.diet as Diet;
  const effectiveAllergens = mergeAllergens(profile.allergens, []);

  const db = getDb();
  // Explicit column selection — NEVER select description
  const [restaurant] = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      lat: restaurants.lat,
      lng: restaurants.lng,
      rating: restaurants.rating,
      open_hours: restaurants.openHours,
      is_open: restaurants.isOpen,
      price_band: restaurants.priceBand,
    })
    .from(restaurants)
    .where(or(eq(restaurants.id, restaurantId), ilike(restaurants.name, restaurantId)))
    .limit(1);

  if (!restaurant) {
    throw new AppError(404, "RESTAURANT_NOT_FOUND", `Restaurant "${restaurantId}" was not found.`);
  }

  const coords = await resolveUserCoordinates(profile.city, profile.lat, profile.lng);
  const travel = resolveTravelForRestaurant(coords, restaurant.lat, restaurant.lng);
  const travelMinutes = travel.travelMinutes;

  const openCheck = checkRestaurantOpen(restaurant.is_open, restaurant.name);
  const cityCheck = checkCity(profile.city, restaurant.city);

  const menuDishes = await db
    .select({
      id: dishes.id,
      restaurant_id: dishes.restaurantId,
      name: dishes.name,
      veg_type: dishes.vegType,
      jain_friendly: dishes.jainFriendly,
      spice_level: dishes.spiceLevel,
      allergens: dishes.allergens,
      price: dishes.price,
      prep_minutes: dishes.prepMinutes,
      rating: dishes.rating,
    })
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id));

  const annotatedDishes = menuDishes.map((dish) => {
    const reasons: string[] = [];
    if (!openCheck.ok) reasons.push(openCheck.message);
    if (!cityCheck.ok) reasons.push(cityCheck.message);

    const personCheck = checkDishForPerson(
      {
        id: dish.id,
        name: dish.name,
        vegType: dish.veg_type as VegType,
        jainFriendly: dish.jain_friendly,
        allergens: dish.allergens,
      },
      { diet: effectiveDiet, allergens: effectiveAllergens }
    );
    if (!personCheck.ok) reasons.push(personCheck.message);

    return {
      ...dish,
      eta_minutes: dish.prep_minutes + travelMinutes,
      eta_estimated: travel.estimated,
      safe: reasons.length === 0,
      reasons,
    };
  });

  return {
    restaurant: {
      ...restaurant,
      travel_minutes: travelMinutes,
      eta_estimated: travel.estimated,
    },
    dishes: annotatedDishes,
  };
}
