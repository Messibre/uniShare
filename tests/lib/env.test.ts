import { describe, it, expect } from "vitest";
import { validateEnv } from "@/lib/env";

const base = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  JWT_ACCESS_SECRET: "a".repeat(32),
  JWT_REFRESH_SECRET: "r".repeat(32),
  APP_BASE_URL: "http://localhost:3000",
  CHAPA_SECRET_KEY: "CHASECK_TEST_x",
};

describe("validateEnv()", () => {
  it("accepts a complete configuration", () => {
    expect(validateEnv(base).JWT_ACCESS_SECRET).toBe(base.JWT_ACCESS_SECRET);
  });

  it("lists every missing required variable", () => {
    expect(() =>
      validateEnv({ ...base, DATABASE_URL: "", CHAPA_SECRET_KEY: undefined }),
    ).toThrow(/DATABASE_URL[\s\S]*CHAPA_SECRET_KEY/);
  });

  it.each(["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"])(
    "rejects a %s shorter than 32 characters",
    (key) => {
      expect(() => validateEnv({ ...base, [key]: "x".repeat(31) })).toThrow(
        new RegExp(`${key}.*32`),
      );
    },
  );

  it("rejects the same value for the access and refresh secrets", () => {
    const shared = "s".repeat(40);
    expect(() =>
      validateEnv({
        ...base,
        JWT_ACCESS_SECRET: shared,
        JWT_REFRESH_SECRET: shared,
      }),
    ).toThrow(/different/);
  });
});
