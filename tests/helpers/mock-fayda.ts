import { createHash, randomBytes } from "node:crypto";
import { vi } from "vitest";
import {
  SignJWT,
  exportJWK,
  generateKeyPair,
  jwtVerify,
  type CryptoKey,
  type JWTPayload,
} from "jose";
import type { FaydaConfig } from "@/lib/fayda/config";

const ISSUER = "https://fayda.test";
const ENDPOINTS = {
  discovery: `${ISSUER}/.well-known/openid-configuration`,
  authorize: `${ISSUER}/authorize`,
  token: `${ISSUER}/oauth/token`,
  jwks: `${ISSUER}/.well-known/jwks.json`,
  userinfo: `${ISSUER}/oidc/userinfo`,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

type Grant = { nonce: string; codeChallenge: string; subject: string };

/**
 * An eSignet-shaped OIDC provider in memory. It checks what a real one would
 * (client assertion signature, PKCE verifier, single-use codes) and signs
 * tokens with its own key, published through its JWKS.
 */
export async function createMockFayda() {
  const providerKeys = await generateKeyPair("RS256", { extractable: true });
  const clientKeys = await generateKeyPair("RS256", { extractable: true });
  const publicJwk = { ...(await exportJWK(providerKeys.publicKey)), kid: "fayda-1", alg: "RS256", use: "sig" };

  const config: FaydaConfig = {
    environment: "sandbox",
    issuer: ISSUER,
    discoveryUrl: ENDPOINTS.discovery,
    clientId: "unishare-client",
    redirectUri: "http://localhost:3000/api/v1/identity/fayda/callback",
    scope: "openid",
    privateJwk: { ...(await exportJWK(clientKeys.privateKey)), kid: "client-1", alg: "RS256" },
    cookieSecret: "s".repeat(32),
  };

  const grants = new Map<string, Grant>();
  // Per-test tampering with what the provider returns.
  const tamper: {
    idTokenClaims?: JWTPayload;
    signingKey?: CryptoKey;
    userinfoSubject?: string;
  } = {};
  const tokenRequests: URLSearchParams[] = [];

  const sign = (claims: JWTPayload) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "fayda-1" })
      .sign(tamper.signingKey ?? providerKeys.privateKey);

  async function token(body: URLSearchParams) {
    tokenRequests.push(body);
    const assertion = body.get("client_assertion") ?? "";
    try {
      await jwtVerify(assertion, clientKeys.publicKey, {
        issuer: config.clientId,
        subject: config.clientId,
        audience: ENDPOINTS.token,
      });
    } catch {
      return json({ error: "invalid_client" }, 401);
    }
    const code = body.get("code") ?? "";
    const grant = grants.get(code);
    grants.delete(code);
    const verifier = body.get("code_verifier") ?? "";
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    if (
      !grant ||
      challenge !== grant.codeChallenge ||
      body.get("redirect_uri") !== config.redirectUri ||
      body.get("grant_type") !== "authorization_code"
    ) {
      return json({ error: "invalid_grant" }, 400);
    }
    const now = Math.floor(Date.now() / 1000);
    const idToken = await sign({
      iss: ISSUER,
      aud: config.clientId,
      sub: grant.subject,
      nonce: grant.nonce,
      iat: now,
      exp: now + 300,
      ...tamper.idTokenClaims,
    });
    return json({ id_token: idToken, access_token: `at-${code}`, token_type: "Bearer" });
  }

  let lastSubject = "";
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    switch (url) {
      case ENDPOINTS.discovery:
        return json({
          issuer: ISSUER,
          authorization_endpoint: ENDPOINTS.authorize,
          token_endpoint: ENDPOINTS.token,
          jwks_uri: ENDPOINTS.jwks,
          userinfo_endpoint: ENDPOINTS.userinfo,
        });
      case ENDPOINTS.jwks:
        return json({ keys: [publicJwk] });
      case ENDPOINTS.token:
        return token(new URLSearchParams(String(init?.body)));
      case ENDPOINTS.userinfo:
        return new Response(
          await sign({ iss: ISSUER, aud: config.clientId, sub: tamper.userinfoSubject ?? lastSubject }),
          { headers: { "content-type": "application/jwt" } },
        );
      default:
        throw new Error(`Unexpected fetch to ${url}`);
    }
  });

  /** The user signs in at Fayda: returns the code and state it redirects back with. */
  function authorize(authorizationUrl: string, subject = "fayda-subject-1") {
    const url = new URL(authorizationUrl);
    const p = url.searchParams;
    if (
      `${url.origin}${url.pathname}` !== ENDPOINTS.authorize ||
      p.get("client_id") !== config.clientId ||
      p.get("redirect_uri") !== config.redirectUri ||
      p.get("response_type") !== "code" ||
      p.get("code_challenge_method") !== "S256" ||
      !p.get("code_challenge") ||
      !p.get("nonce") ||
      !p.get("state")
    ) {
      throw new Error(`Malformed authorization request: ${authorizationUrl}`);
    }
    const code = randomBytes(16).toString("hex");
    lastSubject = subject;
    grants.set(code, { nonce: p.get("nonce")!, codeChallenge: p.get("code_challenge")!, subject });
    return { code, state: p.get("state")! };
  }

  return {
    config,
    fetchMock,
    authorize,
    tamper,
    tokenRequests,
    otherKey: async () => (await generateKeyPair("RS256")).privateKey,
  };
}
