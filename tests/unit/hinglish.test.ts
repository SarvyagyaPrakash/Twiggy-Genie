import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { selectStateAwareToolNames } from "@/server/genie/agent";
import {
  checkDeterministicPreReply,
  extractRequestedQuantity,
  isPlainAffirmative,
  isPlainNegation,
} from "@/server/genie/fast-paths";
import { emptyConversationState } from "@/server/genie/state";

describe("unit: Hinglish fast-paths and eval dataset", () => {
  it("recognizes Hindi/Hinglish affirmations and rejects questions", () => {
    expect(isPlainAffirmative("haan")).toBe(true);
    expect(isPlainAffirmative("haan kar do")).toBe(true);
    expect(isPlainAffirmative("haan ji")).toBe(true);
    expect(isPlainAffirmative("theek hai")).toBe(true);
    expect(isPlainAffirmative("order kar do")).toBe(true);
    expect(isPlainAffirmative("haan kar do?")).toBe(false);
    expect(isPlainAffirmative("हाँ कर दो")).toBe(true);
    expect(isPlainAffirmative("नहीं रहने दो")).toBe(false);
  });

  it("recognizes Hindi/Hinglish plain negations without misreading food constraints", () => {
    expect(isPlainNegation("nahi")).toBe(true);
    expect(isPlainNegation("nahi rehne do")).toBe(true);
    expect(isPlainNegation("नहीं रहने दो")).toBe(true);
    expect(isPlainNegation("mat karo")).toBe(true);
    expect(isPlainNegation("ruko bhai")).toBe(true);
    expect(isPlainNegation("kuch spicy chahiye 300 ke andar, peanut nahi, main veg hoon")).toBe(
      false
    );
    expect(isPlainNegation("no peanuts please")).toBe(false);
  });

  it("extracts Hindi number-word quantities while ignoring trailing 'do' verbs and budget amounts", () => {
    expect(extractRequestedQuantity("do masala dosa order kar do")).toBe(2);
    expect(extractRequestedQuantity("दो मसाला डोसा")).toBe(2);
    expect(extractRequestedQuantity("teen idli bhej do")).toBe(3);
    expect(extractRequestedQuantity("chaar samosa please")).toBe(4);
    expect(extractRequestedQuantity("2 paneer dosa")).toBe(2);
    expect(extractRequestedQuantity("ek aur add kar do")).toBe(1);
    expect(extractRequestedQuantity("kuch spicy chahiye 300 ke andar")).toBeNull();
    expect(extractRequestedQuantity("mujhe light jain khana do")).toBeNull();
    expect(extractRequestedQuantity("haan kar do")).toBeNull();
  });

  it("handles Hinglish empty-cart edits and vague requests deterministically", () => {
    const emptyEdit = checkDeterministicPreReply("ek aur add kar do", 0);
    expect(emptyEdit?.reply).toContain("empty");

    const vague = checkDeterministicPreReply("bhai kuch bhi bhej do", 0);
    expect(vague?.reply).toContain("?");

    const food = checkDeterministicPreReply("kuch spicy chahiye 300 ke andar, peanut nahi", 0);
    expect(food).toBeNull();
  });

  it("exposes cart-edit tools on Hinglish edit verbs even when cart count is unknown", () => {
    const tools = selectStateAwareToolNames(
      "paneer ko kam teekha se badal do",
      emptyConversationState("c1"),
      0
    );
    expect(tools.has("update_cart_item")).toBe(true);
    expect(tools.has("remove_from_cart")).toBe(true);
  });

  it("ships evals/hinglish.json with at least 8 valid intents", () => {
    const p = path.join(process.cwd(), "evals/hinglish.json");
    const items = JSON.parse(fs.readFileSync(p, "utf8")) as Array<{ id: number; text: string }>;
    expect(items.length).toBeGreaterThanOrEqual(8);
    expect(items.some((x) => x.text.includes("peanut nahi"))).toBe(true);
    expect(items.some((x) => x.text.includes("light jain khana"))).toBe(true);
    expect(items.some((x) => x.text.includes("ek aur add kar do"))).toBe(true);
  });
});
