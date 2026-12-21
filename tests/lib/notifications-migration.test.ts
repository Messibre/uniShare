import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

const sql = readFileSync(
  "prisma/migrations/20261221120000_notifications/migration.sql",
  "utf8",
);

describe("notifications migration", () => {
  it("creates the table in the uniShare schema", () => {
    expect(sql).toContain('CREATE TABLE "uniShare"."notifications"');
  });

  it("refuses a second row with the same dedupe key, so a retry notifies once", () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX "[^"]+" ON "uniShare"\."notifications"\("dedupeKey"\)/);
  });

  it("indexes unread lookups by user", () => {
    expect(sql).toMatch(/ON "uniShare"\."notifications"\("userId", "readAt"\)/);
  });
});
