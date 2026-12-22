import { describe, expect, it } from "vitest";
import { createTokenSchema } from "@/server/contracts/tokens";
import { computeTokenExpiry, TOKEN_HARD_CAP } from "@/server/services/tokens";

describe("MCP token expiry and validation", () => {
  it("expires in 90 days when well before 2027-03-31", () => {
    const now = new Date("2026-10-01T12:00:00.000Z");
    const expiry = computeTokenExpiry(now);
    const diffDays = (expiry.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
    expect(diffDays).toBe(90);
    expect(expiry.getTime()).toBeLessThanOrEqual(TOKEN_HARD_CAP.getTime());
  });

  it("caps expiry at 2027-03-31 when now + 90 days is later", () => {
    const now = new Date("2027-02-15T12:00:00.000Z");
    const expiry = computeTokenExpiry(now);
    expect(expiry.toISOString()).toBe(TOKEN_HARD_CAP.toISOString());
  });

  it("rejects empty or whitespace labels", () => {
    expect(createTokenSchema.safeParse({ label: "" }).success).toBe(false);
    expect(createTokenSchema.safeParse({ label: "   " }).success).toBe(false);
    const parsed = createTokenSchema.parse({ label: "  Claude Desktop  " });
    expect(parsed.label).toBe("Claude Desktop");
  });
});
