import { tool, type Tool } from "ai";
import { z } from "zod";
import type { Diet, KnownAllergen } from "@/server/contracts/safety";
import type { GenieProfileContext } from "@/server/genie/agent";
import { recallUsual } from "@/server/services/memory";
import { getSuggestions } from "@/server/services/suggestions";
import { getHostTableStatus, startTable } from "@/server/services/tables";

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

export function shouldExposeTableTools(message: string): boolean {
  return /\b(table|group|friends|share\s+link|who\s+hasn't|not\s+chosen|waiting|team|everyone)\b/i.test(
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

export function buildLocalTableTools(userId: string): Record<string, Tool> {
  return {
    start_table: tool({
      description:
        "Start a group table linked to a restaurant and return its share link (/t/<token>). Uses the current cart restaurant if restaurant_id is omitted.",
      inputSchema: z.object({
        restaurant_id: z.string().trim().min(1).optional(),
        replace: z.boolean().optional(),
      }),
      execute: async (args) =>
        startTable({
          hostUserId: userId,
          restaurantId: args.restaurant_id,
          replace: args.replace,
        }),
    }),
    table_status: tool({
      description:
        "Check the current group table's joined members, who has not chosen yet (waiting_members), all added items, and any safety conflicts.",
      inputSchema: z.object({}),
      execute: async () => {
        const status = await getHostTableStatus(userId);
        return (
          status ?? {
            active: false,
            message: "No active group table yet. Call start_table with a restaurant_id first.",
          }
        );
      },
    }),
  };
}
