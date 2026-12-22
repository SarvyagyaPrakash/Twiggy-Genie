import { z } from "zod";
import { dietSchema } from "@/server/contracts/safety";

export const searchRestaurantsQuerySchema = z.object({
  city: z.string().trim().min(1).optional(),
  cuisine: z.string().trim().min(1).optional(),
  query: z.string().trim().min(1).optional(),
  diet: dietSchema.optional(),
  max_price: z.coerce.number().int().positive().optional(),
  min_rating: z.coerce.number().min(0).max(5).optional(),
  max_eta: z.coerce.number().int().positive().optional(),
  min_spice: z.coerce.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.string()).optional().default([]),
  limit: z.coerce.number().int().min(1).max(25).optional().default(10),
});

export type SearchRestaurantsQuery = z.infer<typeof searchRestaurantsQuerySchema>;
