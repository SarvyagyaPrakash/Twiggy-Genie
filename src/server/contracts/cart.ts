import { z } from "zod";

export const addCartItemSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(50).optional().default(1),
  eater_id: z.string().uuid().nullable().optional(),
  replace: z.boolean().optional().default(false),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(1).max(50),
});
