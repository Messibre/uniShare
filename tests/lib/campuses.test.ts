import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CAMPUSES } from "@/lib/campuses";

const MIGRATIONS = join(process.cwd(), "prisma", "migrations");

// items.campusId and EndUsers.campusId reference the campuses table, so a
// campus offered by the app must have its row inserted by a migration.
describe("campus list", () => {
  const inserted = readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => readFileSync(join(MIGRATIONS, entry.name, "migration.sql"), "utf8"))
    .filter((sql) => /INSERT INTO "uniShare"\."campuses"/.test(sql))
    .join("\n");

  it.each(CAMPUSES.map((campus) => [campus.id, campus.name]))(
    "%s has a row in the campuses table",
    (id, name) => {
      expect(inserted).toContain(`('${id}', '${name.replace(/'/g, "''")}'`);
    },
  );
});
