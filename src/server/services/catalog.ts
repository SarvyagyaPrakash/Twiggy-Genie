import { and, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import type { SearchRestaurantsQuery } from "@/server/contracts/catalog";
import type { Diet, VegType } from "@/server/contracts/safety";
import { getDb } from "@/server/db/client";
import { dishes, profiles, restaurants } from "@/server/db/schema";
import { checkCity, checkRestaurantOpen } from "@/server/safety/availability";
import { checkDishForPerson } from "@/server/safety/table";
import { calculateTravelMinutes } from "@/server/safety/eta";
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
): Promise<UserCoordinates> {
  if (userLat != null && userLng != null) {
    return { lat: userLat, lng: userLng, estimated: false };
  }

  const db = getDb();
  const [avg] = await db
    .select({
      avgLat: sql<number | null>`avg(${restaurants.lat})`,
      avgLng: sql<number | null>`avg(${restaurants.lng})`,
    })
    .from(restaurants)
    .where(ilike(restaurants.city, city));

  if (avg?.avgLat != null && avg?.avgLng != null) {
    return { lat: avg.avgLat, lng: avg.avgLng, estimated: true };
  }

  // Fallback if city has no restaurants
  return { lat: 12.9716, lng: 77.5946, estimated: true };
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
  const targetCity = params.city ?? profile.city;

  const cityCheck = checkCity(profile.city, targetCity);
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
    return {
      city: targetCity,
      eta_estimated: coords.estimated,
      restaurants: [],
    };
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
  const dishesByRestaurant = new Map<string, typeof candidateDishes>();
  for (const dish of candidateDishes) {
    const list = dishesByRestaurant.get(dish.restaurant_id) ?? [];
    list.push(dish);
    dishesByRestaurant.set(dish.restaurant_id, list);
  }

  const results = [];
  for (const restaurant of candidateRestaurants) {
    const travelMinutes = calculateTravelMinutes(
      restaurant.lat,
      restaurant.lng,
      coords.lat,
      coords.lng
    );
    const restaurantMatchesQuery =
      !queryLower ||
      restaurant.name.toLowerCase().includes(queryLower) ||
      restaurant.cuisine.toLowerCase().includes(queryLower);

    const rawDishes = dishesByRestaurant.get(restaurant.id) ?? [];
    const matchingSafeDishes = rawDishes
      .filter((dish) => {
        if (queryLower && !restaurantMatchesQuery) {
          if (!dish.name.toLowerCase().includes(queryLower)) {
            return false;
          }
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
        eta_estimated: coords.estimated,
      }));

    if (matchingSafeDishes.length === 0) {
      continue;
    }

    const minEta = Math.min(...matchingSafeDishes.map((d) => d.eta_minutes));
    results.push({
      ...restaurant,
      travel_minutes: travelMinutes,
      eta_minutes: minEta,
      eta_estimated: coords.estimated,
      dishes: matchingSafeDishes,
    });
  }

  results.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);

  return {
    city: targetCity,
    eta_estimated: coords.estimated,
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
  const travelMinutes = calculateTravelMinutes(
    restaurant.lat,
    restaurant.lng,
    coords.lat,
    coords.lng
  );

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
      eta_estimated: coords.estimated,
      safe: reasons.length === 0,
      reasons,
    };
  });

  return {
    restaurant: {
      ...restaurant,
      travel_minutes: travelMinutes,
      eta_estimated: coords.estimated,
    },
    dishes: annotatedDishes,
  };
}
