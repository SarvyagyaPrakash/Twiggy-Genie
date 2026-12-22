import { z } from "zod";
import { dietSchema } from "@/server/contracts/safety";

export const signupSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  name: z.string().trim().min(1).max(100).optional(),
  city: z.string().trim().min(1).max(60).optional(),
  address_line: z.string().trim().max(300).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  diet: dietSchema.optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().int().positive().nullable().optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const evalTokenSchema = z.object({
  diet: dietSchema,
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().trim().min(1).max(60),
  budget: z.number().int().positive().nullable().optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().max(100).optional(),
  city: z.string().trim().min(1).max(60).optional(),
  address_line: z.string().trim().max(300).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  diet: dietSchema.optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().int().positive().nullable().optional(),
});
