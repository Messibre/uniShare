import type { JWK } from "jose";

export type FaydaEnvironment = "sandbox" | "production";

/** Fayda (eSignet) client settings. Every provider value comes from the environment. */
export type FaydaConfig = {
  environment: FaydaEnvironment;
  issuer: string;
  discoveryUrl: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  acrValues?: string;
  // The OIDC `claims` request parameter, passed through as given.
  claims?: string;
  // Signs the private_key_jwt client assertion.
  privateJwk: JWK;
  // Seals the PKCE verifier cookie.
  cookieSecret: string;
};

type EnvSource = Record<string, string | undefined>;

const REQUIRED = [
  "FAYDA_ISSUER",
  "FAYDA_CLIENT_ID",
  "FAYDA_PRIVATE_KEY",
  "FAYDA_REDIRECT_URI",
  "FAYDA_COOKIE_SECRET",
] as const;

const MIN_COOKIE_SECRET_LENGTH = 32;

/** A private JWK, given as JSON or as base64 of the JSON. */
function parsePrivateJwk(value: string): JWK {
  const json = value.trim().startsWith("{")
    ? value
    : Buffer.from(value, "base64").toString("utf8");
  let jwk: JWK;
  try {
    jwk = JSON.parse(json);
  } catch {
    throw new Error("FAYDA_PRIVATE_KEY must be a JWK, as JSON or base64 JSON.");
  }
  if (typeof jwk !== "object" || !jwk?.kty || !jwk.d) {
    throw new Error("FAYDA_PRIVATE_KEY must be a private JWK (with a \"d\" member).");
  }
  return jwk;
}

/** Null when FAYDA_ENABLED is not "true". Throws when the flag is on and a setting is missing or invalid. */
export function parseFaydaConfig(source: EnvSource): FaydaConfig | null {
  if (source.FAYDA_ENABLED !== "true") return null;

  const missing = REQUIRED.filter((key) => !source[key]);
  if (missing.length > 0) {
    throw new Error(
      `FAYDA_ENABLED is true but these are missing:\n${missing
        .map((key) => `  - ${key}`)
        .join("\n")}`,
    );
  }

  const environment = source.FAYDA_ENV || "sandbox";
  if (environment !== "sandbox" && environment !== "production") {
    throw new Error('FAYDA_ENV must be "sandbox" or "production".');
  }
  if (source.FAYDA_COOKIE_SECRET!.length < MIN_COOKIE_SECRET_LENGTH) {
    throw new Error(
      `FAYDA_COOKIE_SECRET must be at least ${MIN_COOKIE_SECRET_LENGTH} characters long.`,
    );
  }
  if (source.FAYDA_CLAIMS) {
    try {
      JSON.parse(source.FAYDA_CLAIMS);
    } catch {
      throw new Error("FAYDA_CLAIMS must be JSON.");
    }
  }

  // Kept exactly as given: it must equal the `iss` Fayda puts in its tokens.
  const issuer = source.FAYDA_ISSUER!;
  return {
    environment,
    issuer,
    discoveryUrl:
      source.FAYDA_DISCOVERY_URL ||
      `${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`,
    clientId: source.FAYDA_CLIENT_ID!,
    redirectUri: source.FAYDA_REDIRECT_URI!,
    scope: source.FAYDA_SCOPES || "openid",
    acrValues: source.FAYDA_ACR_VALUES || undefined,
    claims: source.FAYDA_CLAIMS || undefined,
    privateJwk: parsePrivateJwk(source.FAYDA_PRIVATE_KEY!),
    cookieSecret: source.FAYDA_COOKIE_SECRET!,
  };
}
