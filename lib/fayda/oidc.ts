import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  SignJWT,
  createRemoteJWKSet,
  importJWK,
  jwtVerify,
  type JWTPayload,
} from "jose";
import type { FaydaConfig } from "./config";

type Discovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
};

const TIMEOUT_MS = 10_000;

export class FaydaProtocolError extends Error {
  name = "FaydaProtocolError";
}

export function randomToken() {
  return randomBytes(32).toString("base64url");
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("base64url");
}

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new FaydaProtocolError(`HTTP ${res.status} from ${new URL(url).pathname}`);
  return res.json();
}

export async function discover(config: FaydaConfig): Promise<Discovery> {
  const doc = (await getJson(config.discoveryUrl)) as Partial<Discovery>;
  if (
    doc.issuer !== config.issuer ||
    !doc.authorization_endpoint ||
    !doc.token_endpoint ||
    !doc.jwks_uri
  ) {
    throw new FaydaProtocolError("Discovery document does not match FAYDA_ISSUER");
  }
  return doc as Discovery;
}

/** The URL that sends the user to Fayda. PKCE S256, state and nonce are always set. */
export function authorizationUrl(
  config: FaydaConfig,
  discovery: Discovery,
  { state, nonce, codeVerifier }: { state: string; nonce: string; codeVerifier: string },
) {
  const url = new URL(discovery.authorization_endpoint);
  const params: Record<string, string | undefined> = {
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scope,
    state,
    nonce,
    code_challenge: sha256(codeVerifier),
    code_challenge_method: "S256",
    acr_values: config.acrValues,
    claims: config.claims,
  };
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

async function clientAssertion(config: FaydaConfig, audience: string) {
  const alg = config.privateJwk.alg ?? "RS256";
  const key = await importJWK(config.privateJwk, alg);
  return new SignJWT({})
    .setProtectedHeader({ alg, kid: config.privateJwk.kid })
    .setIssuer(config.clientId)
    .setSubject(config.clientId)
    .setAudience(audience)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

/**
 * Exchanges the code, verifies the ID token against the provider's JWKS
 * (signature, iss, aud, exp, nonce) and, when an access token comes back,
 * checks that userinfo names the same subject. Returns that subject.
 */
export async function redeemCode(
  config: FaydaConfig,
  { code, codeVerifier, nonceHash }: { code: string; codeVerifier: string; nonceHash: string },
): Promise<string> {
  const discovery = await discover(config);
  const tokens = (await getJson(discovery.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      client_assertion: await clientAssertion(config, discovery.token_endpoint),
      code_verifier: codeVerifier,
    }),
  })) as { id_token?: unknown; access_token?: unknown };
  if (typeof tokens.id_token !== "string") {
    throw new FaydaProtocolError("Token response has no id_token");
  }

  const jwks = createRemoteJWKSet(new URL(discovery.jwks_uri), {
    timeoutDuration: TIMEOUT_MS,
  });
  const { payload } = await jwtVerify(tokens.id_token, jwks, {
    issuer: config.issuer,
    audience: config.clientId,
    requiredClaims: ["sub", "exp", "nonce"],
  });
  if (typeof payload.nonce !== "string" || sha256(payload.nonce) !== nonceHash) {
    throw new FaydaProtocolError("ID token nonce does not match");
  }
  const sub = payload.sub!;

  if (typeof tokens.access_token === "string" && discovery.userinfo_endpoint) {
    const userinfo = await fetchUserinfo(discovery, jwks, tokens.access_token);
    if (userinfo.sub !== sub) {
      throw new FaydaProtocolError("Userinfo subject does not match the ID token");
    }
  }
  return sub;
}

/** Userinfo, as plain JSON or as a JWT signed with the provider's keys. */
async function fetchUserinfo(
  discovery: Discovery,
  jwks: ReturnType<typeof createRemoteJWKSet>,
  accessToken: string,
): Promise<JWTPayload> {
  const res = await fetch(discovery.userinfo_endpoint!, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new FaydaProtocolError(`HTTP ${res.status} from userinfo`);
  if (!res.headers.get("content-type")?.startsWith("application/jwt")) {
    return (await res.json()) as JWTPayload;
  }
  // Signature only: whether Fayda puts iss and aud in userinfo is unconfirmed.
  // The caller still requires the subject to match the verified ID token.
  const { payload } = await jwtVerify(await res.text(), jwks);
  return payload;
}
