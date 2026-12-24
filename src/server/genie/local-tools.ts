import { tool, type Tool } from "ai";
import { z } from "zod";
import { recallUsual } from "@/server/services/memory";

export function shouldExposeMemoryTool(message: string): boolean {
  return /\b(usual|before|again|last\s+time|past\s+order|reorder|history|favorite|favourite|always)\b/i.test(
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
