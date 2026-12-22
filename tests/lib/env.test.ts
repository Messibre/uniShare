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

  // prisma.config.ts imports this file, and the Prisma CLI reads only .env,
  // so pointing at .env.local alone sends Prisma users to the wrong file.
  it("points at .env, the file both Next.js and the Prisma CLI read", () => {
    let message = "";
    try {
      validateEnv({ ...base, DATABASE_URL: "" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/add them to \.env\b(?!\.local)/i);
    expect(message).toMatch(/Prisma CLI/);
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

describe("validateEnv() Fayda settings", () => {
  const jwk = { kty: "RSA", n: "n", e: "AQAB", d: "d", kid: "k1" };
  const fayda = {
    FAYDA_ENABLED: "true",
    FAYDA_ISSUER: "https://fayda.example",
    FAYDA_CLIENT_ID: "client-1",
    FAYDA_PRIVATE_KEY: Buffer.from(JSON.stringify(jwk)).toString("base64"),
    FAYDA_REDIRECT_URI: "http://localhost:3000/api/v1/identity/fayda/callback",
    FAYDA_COOKIE_SECRET: "c".repeat(32),
  };

  it("is off by default and needs no Fayda variables", () => {
    expect(validateEnv(base).fayda).toBeNull();
  });

  it("stays off unless FAYDA_ENABLED is exactly true", () => {
    expect(validateEnv({ ...base, FAYDA_ENABLED: "1" }).fayda).toBeNull();
  });

  it("parses the provider settings when the flag is on", () => {
    const config = validateEnv({ ...base, ...fayda }).fayda!;
    expect(config).toMatchObject({
      environment: "sandbox",
      issuer: "https://fayda.example",
      discoveryUrl: "https://fayda.example/.well-known/openid-configuration",
      clientId: "client-1",
      scope: "openid",
      privateJwk: jwk,
    });
  });

  it("accepts the private key as raw JSON and an explicit discovery URL", () => {
    const config = validateEnv({
      ...base,
      ...fayda,
      FAYDA_PRIVATE_KEY: JSON.stringify(jwk),
      FAYDA_DISCOVERY_URL: "https://fayda.example/v1/.well-known/openid-configuration",
      FAYDA_ENV: "production",
    }).fayda!;
    expect(config.privateJwk).toEqual(jwk);
    expect(config.discoveryUrl).toBe(
      "https://fayda.example/v1/.well-known/openid-configuration",
    );
    expect(config.environment).toBe("production");
  });

  it("lists every missing Fayda variable when the flag is on", () => {
    expect(() =>
      validateEnv({ ...base, FAYDA_ENABLED: "true", FAYDA_ISSUER: "https://f" }),
    ).toThrow(
      /FAYDA_CLIENT_ID[\s\S]*FAYDA_PRIVATE_KEY[\s\S]*FAYDA_REDIRECT_URI[\s\S]*FAYDA_COOKIE_SECRET/,
    );
  });

  it("rejects a public key where the private key belongs", () => {
    const { d: _d, ...publicJwk } = jwk;
    expect(() =>
      validateEnv({ ...base, ...fayda, FAYDA_PRIVATE_KEY: JSON.stringify(publicJwk) }),
    ).toThrow(/FAYDA_PRIVATE_KEY/);
  });

  it("rejects an unknown FAYDA_ENV and a short cookie secret", () => {
    expect(() => validateEnv({ ...base, ...fayda, FAYDA_ENV: "staging" })).toThrow(
      /FAYDA_ENV/,
    );
    expect(() =>
      validateEnv({ ...base, ...fayda, FAYDA_COOKIE_SECRET: "short" }),
    ).toThrow(/FAYDA_COOKIE_SECRET/);
  });

  it("rejects FAYDA_CLAIMS that is not JSON", () => {
    expect(() => validateEnv({ ...base, ...fayda, FAYDA_CLAIMS: "{nope" })).toThrow(
      /FAYDA_CLAIMS/,
    );
  });
});
