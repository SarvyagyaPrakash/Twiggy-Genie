import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { dietSchema, vegTypeSchema } from "@/server/contracts/safety";
import { withAliases } from "@/server/mcp/aliases";
import { wrapMcpTool } from "@/server/mcp/wrap";
import { getCart } from "@/server/services/cart";
import { getRestaurantMenu, searchRestaurants } from "@/server/services/catalog";
import { getProfile } from "@/server/services/profile";

const READ_ANNOTATIONS = {
  readOnlyHint: true,
  openWorldHint: false,
} as const;

const emptyInputSchema = withAliases(z.object({}), {});

const getProfileOutputSchema = z.object({
  user_id: z.string(),
  name: z.string(),
  city: z.string(),
  address_line: z.string(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: dietSchema,
  allergens: z.array(z.string()),
  default_budget: z.number().int().optional(),
  updated_at: z.string(),
});

const searchInputSchema = withAliases(
  z.object({
    city: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Delivery city filter (defaults to profile city)"),
    cuisine: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Cuisine filter, for example South Indian"),
    query: z.string().trim().min(1).optional().describe("Dish, cuisine, or restaurant search text"),
    diet: dietSchema
      .optional()
      .describe("Optional stricter diet filter; never relaxes profile diet"),
    max_price: z.number().int().positive().optional().describe("Maximum dish price in rupees"),
    min_rating: z
      .number()
      .min(0)
      .max(5)
      .optional()
      .describe("Minimum restaurant rating from 0 to 5"),
    max_eta: z.number().int().positive().optional().describe("Maximum delivery ETA in minutes"),
    min_spice: z
      .number()
      .int()
      .min(1)
      .max(5)
      .optional()
      .describe("Minimum spice level from 1 to 5"),
    exclude_allergens: z
      .array(z.string())
      .optional()
      .describe("Additional allergens to exclude; never removes profile allergens"),
    limit: z
      .number()
      .int()
      .min(1)
      .max(15)
      .optional()
      .default(8)
      .describe("Max restaurants to return (default 8, max 15)"),
  }),
  {}
);

const searchDishSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  price: z.number().int(),
  veg_type: vegTypeSchema,
  spice_level: z.number().int(),
  allergens: z.array(z.string()),
  prep_minutes: z.number().int(),
});

const searchOutputSchema = z.object({
  city: z.string(),
  eta_estimated: z.boolean(),
  hint: z.string().optional(),
  restaurants: z.array(
    z.object({
      restaurant_id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      is_open: z.boolean(),
      eta_minutes: z.number().int(),
      dishes: z.array(searchDishSchema),
    })
  ),
});

const getMenuInputSchema = withAliases(
  z.object({
    restaurant_id: z
      .string()
      .trim()
      .min(1)
      .describe("Restaurant ID (for example R001) or exact restaurant name"),
  }),
  {
    restaurantId: "restaurant_id",
    id: "restaurant_id",
  }
);

const getMenuOutputSchema = z.object({
  restaurant: z.object({
    restaurant_id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    rating: z.number(),
    open_hours: z.string(),
    is_open: z.boolean(),
    price_band: z.number().int(),
    travel_minutes: z.number().int(),
    eta_estimated: z.boolean(),
  }),
  dishes: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      veg_type: vegTypeSchema,
      jain_friendly: z.boolean(),
      spice_level: z.number().int(),
      allergens: z.array(z.string()),
      price: z.number().int(),
      prep_minutes: z.number().int(),
      rating: z.number(),
      eta_minutes: z.number().int(),
      safe: z.boolean(),
      reasons: z.array(z.string()),
    })
  ),
});

export const viewCartOutputSchema = z.object({
  cart_id: z.string(),
  restaurant: z
    .object({
      restaurant_id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      open_hours: z.string(),
      is_open: z.boolean(),
      price_band: z.number().int(),
    })
    .optional(),
  items: z.array(
    z.object({
      id: z.string(),
      dish_id: z.string(),
      name: z.string(),
      veg_type: vegTypeSchema,
      jain_friendly: z.boolean(),
      allergens: z.array(z.string()),
      price: z.number().int(),
      prep_minutes: z.number().int(),
      quantity: z.number().int(),
      eater_id: z.string().optional(),
      line_total: z.number().int(),
      safe: z.boolean(),
    })
  ),
  total: z.number().int(),
  eta_minutes: z.number().int().optional(),
  eta_estimated: z.boolean(),
});

export function formatCartForMcp(cart: Awaited<ReturnType<typeof getCart>>) {
  return {
    cart_id: cart.cart_id,
    ...(cart.restaurant
      ? {
          restaurant: {
            restaurant_id: cart.restaurant.id,
            name: cart.restaurant.name,
            city: cart.restaurant.city,
            cuisine: cart.restaurant.cuisine,
            rating: cart.restaurant.rating,
            open_hours: cart.restaurant.open_hours,
            is_open: cart.restaurant.is_open,
            price_band: cart.restaurant.price_band,
          },
        }
      : {}),
    items: cart.items.map((item) => ({
      id: item.id,
      dish_id: item.dish_id,
      name: item.name,
      veg_type: item.veg_type as z.infer<typeof vegTypeSchema>,
      jain_friendly: item.jain_friendly,
      allergens: item.allergens,
      price: item.price,
      prep_minutes: item.prep_minutes,
      quantity: item.quantity,
      ...(item.eater_id !== null ? { eater_id: item.eater_id } : {}),
      line_total: item.line_total,
      safe: item.safe,
    })),
    total: cart.total,
    ...(cart.eta_minutes !== null ? { eta_minutes: cart.eta_minutes } : {}),
    eta_estimated: cart.eta_estimated,
  };
}

export function registerReadTools(server: McpServer): void {
  server.registerTool(
    "get_profile",
    {
      title: "Get User Profile",
      description:
        "Read the signed-in user's city, address, diet, allergens, and default budget. Call this before searching or adding dishes.",
      inputSchema: emptyInputSchema,
      outputSchema: getProfileOutputSchema,
      annotations: READ_ANNOTATIONS,
    },
    wrapMcpTool("get_profile", async (_args, userId) => {
      const profile = await getProfile(userId);
      return {
        user_id: profile.user_id,
        name: profile.name,
        city: profile.city,
        address_line: profile.address_line,
        ...(profile.lat !== null ? { lat: profile.lat } : {}),
        ...(profile.lng !== null ? { lng: profile.lng } : {}),
        diet: profile.diet as z.infer<typeof dietSchema>,
        allergens: profile.allergens,
        ...(profile.default_budget !== null ? { default_budget: profile.default_budget } : {}),
        updated_at: profile.updated_at.toISOString(),
      };
    })
  );

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search open restaurants in the user's city (or a given city) and return up to 3 safe matching dishes per restaurant.",
      inputSchema: searchInputSchema,
      outputSchema: searchOutputSchema,
      annotations: READ_ANNOTATIONS,
    },
    wrapMcpTool("search_restaurants", async (args, userId) => {
      const res = await searchRestaurants(userId, {
        city: args.city,
        cuisine: args.cuisine,
        query: args.query,
        diet: args.diet,
        max_price: args.max_price,
        min_rating: args.min_rating,
        max_eta: args.max_eta,
        min_spice: args.min_spice,
        exclude_allergens: args.exclude_allergens ?? [],
        limit: args.limit ?? 8,
      });

      return {
        city: res.city,
        eta_estimated: res.eta_estimated,
        ...("hint" in res && res.hint ? { hint: res.hint } : {}),
        restaurants: res.restaurants.map((r) => ({
          restaurant_id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          rating: r.rating,
          is_open: r.is_open,
          eta_minutes: r.eta_minutes,
          dishes: r.dishes.slice(0, 3).map((d) => ({
            dish_id: d.id,
            name: d.name,
            price: d.price,
            veg_type: d.veg_type as z.infer<typeof vegTypeSchema>,
            spice_level: d.spice_level,
            allergens: d.allergens,
            prep_minutes: d.prep_minutes,
          })),
        })),
      };
    })
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Return all 25 dishes for one restaurant with per-dish safety flags and rejection reasons for the user.",
      inputSchema: getMenuInputSchema,
      outputSchema: getMenuOutputSchema,
      annotations: READ_ANNOTATIONS,
    },
    wrapMcpTool("get_menu", async (args, userId) => {
      const menu = await getRestaurantMenu(userId, args.restaurant_id);
      return {
        restaurant: {
          restaurant_id: menu.restaurant.id,
          name: menu.restaurant.name,
          city: menu.restaurant.city,
          cuisine: menu.restaurant.cuisine,
          rating: menu.restaurant.rating,
          open_hours: menu.restaurant.open_hours,
          is_open: menu.restaurant.is_open,
          price_band: menu.restaurant.price_band,
          travel_minutes: menu.restaurant.travel_minutes,
          eta_estimated: menu.restaurant.eta_estimated,
        },
        dishes: menu.dishes.map((d) => ({
          dish_id: d.id,
          name: d.name,
          veg_type: d.veg_type as z.infer<typeof vegTypeSchema>,
          jain_friendly: d.jain_friendly,
          spice_level: d.spice_level,
          allergens: d.allergens,
          price: d.price,
          prep_minutes: d.prep_minutes,
          rating: d.rating,
          eta_minutes: d.eta_minutes,
          safe: d.safe,
          reasons: d.reasons,
        })),
      };
    })
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "View the current user's cart with restaurant, lines, quantities, line totals, total, estimated ETA, and live safety flags.",
      inputSchema: emptyInputSchema,
      outputSchema: viewCartOutputSchema,
      annotations: READ_ANNOTATIONS,
    },
    wrapMcpTool("view_cart", async (_args, userId) => {
      const cart = await getCart(userId);
      return formatCartForMcp(cart);
    })
  );
}
