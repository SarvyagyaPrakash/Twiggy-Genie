import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("scripts/db-counts.ts read-only guard", () => {
  const scriptPath = path.resolve(process.cwd(), "scripts/db-counts.ts");
  const source = fs.readFileSync(scriptPath, "utf8");

  it("uses the project's database client", () => {
    expect(source).toContain("src/server/db/client");
    expect(source).toContain("getDb()");
  });

  it("contains no SQL write or DDL statements", () => {
    const forbidden = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE)\b/i;
    expect(source.match(forbidden)).toBeNull();
  });
});
