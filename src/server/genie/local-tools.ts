import { tool, type Tool } from "ai";
import { z } from "zod";
import type { Diet, KnownAllergen } from "@/server/contracts/safety";
import type { GenieProfileContext } from "@/server/genie/agent";
import { recallUsual } from "@/server/services/memory";
import { getSuggestions } from "@/server/services/suggestions";

export function shouldExposeMemoryTool(message: string): boolean {
  return /\b(usual|before|again|last\s+time|past\s+order|reorder|history|favorite|favourite|always)\b/i.test(
    message
  );
}

export function shouldExposeSuggestionsTool(message: string): boolean {
  return /\b(what\s+should\s+i\s+eat|suggest|recommend|mood|hungry|kya\s+kha|khane\s+mein|bhookh)\b/i.test(
    message
  );
}

export function buildLocalMemoryTools(userId: string): Record<string, Tool> {
  return {
    recall_usual: tool({
      description:
        "Look up the signed-in user's past delivered orders, favorite restaurants, and usual basket. Optional restaurant_hint filters by fuzzy restaurant name.",
      inputSchema: z.object({
        restaurant_hint: z
          .string()
          .trim()
          .max(80)
          .optional()
          .describe("Optional partial restaurant name to match"),
      }),
      execute: async (args) => recallUsual(userId, args.restaurant_hint),
    }),
  };
}

export function buildLocalSuggestionTools(profile: GenieProfileContext): Record<string, Tool> {
  return {
    get_suggestions: tool({
      description:
        "Get 3 personalized food suggestions based on current IST time-of-day and live city weather, already filtered for the user's diet, allergens, budget, and open restaurants.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(5).optional(),
      }),
      execute: async (args) =>
        getSuggestions({
          city: profile.city,
          diet: profile.diet as Diet,
          allergens: profile.allergens as KnownAllergen[],
          defaultBudget: profile.defaultBudget,
          limit: args.limit ?? 3,
        }),
    }),
  };
}
