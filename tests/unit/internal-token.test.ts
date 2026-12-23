import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signInternalToken, verifyInternalToken } from "@/server/services/crypto";

describe("unit: signInternalToken and verifyInternalToken", () => {
  const prevSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    process.env.AUTH_SECRET = "test-secret-at-least-32-characters-long";
  });

  afterEach(() => {
    process.env.AUTH_SECRET = prevSecret;
  });

  it("signs and verifies a valid gi_ token", () => {
    const token = signInternalToken("user-123", 300);
    expect(token.startsWith("gi_")).toBe(true);
    const verified = verifyInternalToken(token);
    expect(verified?.userId).toBe("user-123");
  });

  it("rejects expired tokens", () => {
    const token = signInternalToken("user-123", 60);
    const future = Math.floor(Date.now() / 1000) + 120;
    expect(verifyInternalToken(token, future)).toBeNull();
  });

  it("rejects tampered tokens and non-internal prefixes", () => {
    const token = signInternalToken("user-123", 300);
    const tampered = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    expect(verifyInternalToken(tampered)).toBeNull();
    expect(verifyInternalToken("bearer_123.456")).toBeNull();
  });
});
