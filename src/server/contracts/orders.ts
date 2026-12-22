import { z } from "zod";
import { dietSchema } from "@/server/contracts/safety";

export const previewOrderSchema = z
  .object({
    max_total: z.number().int().positive().nullable().optional(),
    max_eta: z.number().int().positive().nullable().optional(),
    acknowledge_over_budget: z.boolean().optional().default(false),
    acknowledge_high_value: z.boolean().optional().default(false),
    diet: dietSchema.optional(),
    exclude_allergens: z.array(z.string()).optional().default([]),
  })
  .optional()
  .default({
    acknowledge_over_budget: false,
    acknowledge_high_value: false,
    exclude_allergens: [],
  });

export const placeOrderSchema = z.object({
  confirmation_id: z.string().trim().min(1, "confirmation_id is required."),
});

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
