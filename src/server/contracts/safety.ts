import { z } from "zod";

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];
export const dietSchema = z.enum(DIETS);

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];
export const vegTypeSchema = z.enum(VEG_TYPES);

export const KNOWN_ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;
export type KnownAllergen = (typeof KNOWN_ALLERGENS)[number];
export const knownAllergenSchema = z.enum(KNOWN_ALLERGENS);

export const SERVED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;
export type ServedCity = (typeof SERVED_CITIES)[number];

export interface SafetyCheckResult {
  ok: boolean;
  code: string;
  message: string;
}

export interface PersonRestrictions {
  displayName?: string;
  diet: Diet;
  allergens: KnownAllergen[];
}

export interface DishForSafety {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[];
}
