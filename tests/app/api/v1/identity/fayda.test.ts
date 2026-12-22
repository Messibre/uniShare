import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

type User = {
  id: string;
  isDemoAdmin: boolean;
  isIdVerified: boolean;
  verificationMethod: "NONE" | "FAYDA" | "ADMIN_MANUAL";
  verifiedAt: Date | null;
  verificationRevokedAt: Date | null;
};
type Attempt = {
  id: string;
  userId: string;
  stateHash: string;
  nonceHash: string;
  expiresAt: Date;
  usedAt: Date | null;
};
type Verification = Record<string, unknown> & { EndUserId: string; provider: string; externalId: string };

// An in-memory stand-in for the three tables the flow touches, with the
// unique indexes that matter (stateHash, EndUserId, provider + externalId).
const { db, prismaFake } = vi.hoisted(() => {
  const db = {
    users: new Map<string, User>(),
    attempts: [] as Attempt[],
    verifications: [] as Verification[],
  };
  const unique = () => Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
  const prismaFake: any = {
    faydaAuthAttempt: {
      create: async ({ data }: any) => {
        if (db.attempts.some((a) => a.stateHash === data.stateHash)) throw unique();
        const row = { id: `att_${db.attempts.length + 1}`, usedAt: null, ...data };
        db.attempts.push(row);
        return { id: row.id };
      },
      findUnique: async ({ where }: any) =>
        db.attempts.find((a) => a.stateHash === where.stateHash) ?? null,
      updateMany: async ({ where, data }: any) => {
        const row = db.attempts.find(
          (a) => a.id === where.id && a.usedAt === null && a.expiresAt > where.expiresAt.gt,
        );
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    identityVerification: {
      findUnique: async ({ where }: any) =>
        db.verifications.find((v) => v.EndUserId === where.EndUserId) ?? null,
      upsert: async ({ where, create, update }: any) => {
        const existing = db.verifications.find((v) => v.EndUserId === where.EndUserId);
        if (existing) return Object.assign(existing, update);
        if (db.verifications.some((v) => v.provider === create.provider && v.externalId === create.externalId)) {
          throw unique();
        }
        db.verifications.push({ ...create });
        return create;
      },
    },
    endUser: {
      update: async ({ where, data }: any) => Object.assign(db.users.get(where.id)!, data),
      updateMany: async ({ where, data }: any) => {
        const user = db.users.get(where.id);
        if (!user || ("verificationRevokedAt" in where && user.verificationRevokedAt !== where.verificationRevokedAt)) {
          return { count: 0 };
        }
        Object.assign(user, data);
        return { count: 1 };
      },
      findUnique: async ({ where }: any) => {
        const user = db.users.get(where.id);
        if (!user) return null;
        const iv = db.verifications.find((v) => v.EndUserId === user.id);
        return { ...user, identityVerification: iv ? { environment: iv.environment } : null };
      },
    },
  };
  // Like the database, a transaction that throws leaves no writes behind.
  prismaFake.$transaction = async (fn: any) => {
    const users = [...db.users].map(([id, u]) => [id, { ...u }] as const);
    const verifications = db.verifications.map((v) => ({ ...v }));
    try {
      return await fn(prismaFake);
    } catch (error) {
      for (const [id, u] of users) Object.assign(db.users.get(id)!, u);
      db.verifications.splice(0, db.verifications.length, ...verifications);
      throw error;
    }
  };
  return { db, prismaFake };
});

vi.mock("@/lib/prisma", () => ({ default: prismaFake }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  getCurrentUser: vi.fn(),
  requireAuth: vi.fn(),
}));

import { env } from "@/lib/env";
import { getCurrentUser, requireAuth } from "@/lib/auth-guard";
import { GET as start } from "@/app/api/v1/identity/fayda/start/route";
import { GET as callback } from "@/app/api/v1/identity/fayda/callback/route";
import { GET as status } from "@/app/api/v1/identity/status/route";
import { makeRequest } from "@/tests/test/helpers";
import { createMockFayda } from "@/tests/helpers/mock-fayda";

let fayda: Awaited<ReturnType<typeof createMockFayda>>;
let signedIn: User | null = null;
let userCount = 0;

function newUser(overrides: Partial<User> = {}): User {
  userCount += 1;
  const user: User = {
    id: `user_${userCount}`,
    isDemoAdmin: false,
    isIdVerified: false,
    verificationMethod: "NONE",
    verifiedAt: null,
    verificationRevokedAt: null,
    ...overrides,
  };
  db.users.set(user.id, user);
  return user;
}

function signIn(user: User | null) {
  signedIn = user;
}

/** Presses "Verify with Fayda": returns the URL the browser is sent to and the cookie it keeps. */
async function pressVerify() {
  const res = await start(makeRequest("/api/v1/identity/fayda/start"));
  return { res, location: res.headers.get("location")!, cookie: res.cookies.get("fayda_pkce")?.value };
}

async function returnFromFayda(query: Record<string, string>, cookie?: string) {
  const res = await callback(
    makeRequest("/api/v1/identity/fayda/callback", {
      searchParams: query,
      cookies: cookie ? { fayda_pkce: cookie } : {},
    }),
  );
  return res.headers.get("location");
}

/** The whole round trip for the signed-in user, signing in at Fayda as `subject`. */
async function verifyAs(subject: string) {
  const { location, cookie } = await pressVerify();
  const { code, state } = fayda.authorize(location, subject);
  return returnFromFayda({ code, state }, cookie);
}

async function readStatus() {
  return (await status(makeRequest("/api/v1/identity/status"))).json();
}

beforeEach(async () => {
  db.users.clear();
  db.attempts.length = 0;
  db.verifications.length = 0;
  fayda = await createMockFayda();
  vi.stubGlobal("fetch", fayda.fetchMock);
  env.fayda = fayda.config;
  vi.mocked(getCurrentUser).mockImplementation(async () => signedIn as any);
  vi.mocked(requireAuth).mockImplementation(async () => {
    if (!signedIn) throw new Error("Unauthorized");
    return signedIn as any;
  });
  signIn(newUser());
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.fayda = null;
});

describe("Fayda verification flow", () => {
  it("verifies the user after a good code, recorded as a Fayda sandbox verification", async () => {
    const user = signedIn!;

    expect(await verifyAs("subject-A")).toBe("/profile?fayda=success");

    expect(db.users.get(user.id)).toMatchObject({ isIdVerified: true, verificationMethod: "FAYDA" });
    expect(await readStatus()).toMatchObject({
      enabled: true,
      verified: true,
      method: "FAYDA",
      label: "Verified (Fayda sandbox)",
    });
  });

  it("stores only the subject id, environment and time (FAY-09)", async () => {
    await verifyAs("subject-A");

    expect(db.verifications).toHaveLength(1);
    const [row] = db.verifications;
    expect(Object.keys(row).sort()).toEqual(
      ["EndUserId", "environment", "externalId", "provider", "verifiedAt"].sort(),
    );
    expect(row).toMatchObject({ provider: "FAYDA", externalId: "subject-A", environment: "sandbox" });
  });

  it("sends PKCE S256, state and nonce, and keeps the verifier out of the database", async () => {
    const { location, cookie } = await pressVerify();
    const params = new URL(location).searchParams;

    expect(params.get("code_challenge_method")).toBe("S256");
    expect(cookie).toBeTruthy();
    const stored = JSON.stringify(db.attempts);
    expect(stored).not.toContain(params.get("state")!);
    expect(stored).not.toContain(params.get("nonce")!);
  });

  it("authenticates to the token endpoint with a signed client assertion", async () => {
    await verifyAs("subject-A");

    const [body] = fayda.tokenRequests;
    expect(body.get("client_assertion_type")).toBe(
      "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
    );
    expect(body.has("client_secret")).toBe(false);
  });

  it("fails on a state it never issued", async () => {
    const { location, cookie } = await pressVerify();
    const { code } = fayda.authorize(location);

    expect(await returnFromFayda({ code, state: "forged-state" }, cookie)).toBe("/profile?fayda=failed");
    expect(signedIn!.isIdVerified).toBe(false);
  });

  it("fails when the ID token carries another nonce", async () => {
    fayda.tamper.idTokenClaims = { nonce: "someone-elses-nonce" };

    expect(await verifyAs("subject-A")).toBe("/profile?fayda=failed");
    expect(signedIn!.isIdVerified).toBe(false);
  });

  it("fails when the ID token has expired", async () => {
    fayda.tamper.idTokenClaims = { exp: Math.floor(Date.now() / 1000) - 60 };

    expect(await verifyAs("subject-A")).toBe("/profile?fayda=failed");
    expect(signedIn!.isIdVerified).toBe(false);
  });

  it("fails when the ID token is for another client", async () => {
    fayda.tamper.idTokenClaims = { aud: "another-client" };

    expect(await verifyAs("subject-A")).toBe("/profile?fayda=failed");
  });

  it("fails when the ID token is signed with a key outside the provider's JWKS", async () => {
    fayda.tamper.signingKey = await fayda.otherKey();

    expect(await verifyAs("subject-A")).toBe("/profile?fayda=failed");
    expect(signedIn!.isIdVerified).toBe(false);
  });

  it("fails when signed userinfo names another subject", async () => {
    fayda.tamper.userinfoSubject = "subject-B";

    expect(await verifyAs("subject-A")).toBe("/profile?fayda=failed");
    expect(signedIn!.isIdVerified).toBe(false);
  });

  it("reports a cancel at Fayda as cancelled and changes nothing", async () => {
    const { location, cookie } = await pressVerify();
    const state = new URL(location).searchParams.get("state")!;

    expect(await returnFromFayda({ error: "access_denied", state }, cookie)).toBe(
      "/profile?fayda=cancelled",
    );
    expect(signedIn!.isIdVerified).toBe(false);
    expect(fayda.tokenRequests).toHaveLength(0);
  });

  it("refuses a replayed callback without asking Fayda again", async () => {
    const { location, cookie } = await pressVerify();
    const { code, state } = fayda.authorize(location, "subject-A");
    await returnFromFayda({ code, state }, cookie);
    db.users.get(signedIn!.id)!.isIdVerified = false;

    expect(await returnFromFayda({ code, state }, cookie)).toBe("/profile?fayda=failed");
    expect(fayda.tokenRequests).toHaveLength(1);
    expect(signedIn!.isIdVerified).toBe(false);
  });

  it("refuses a callback that arrives for a different signed-in user", async () => {
    const { location, cookie } = await pressVerify();
    const { code, state } = fayda.authorize(location, "subject-A");
    const other = newUser();
    signIn(other);

    expect(await returnFromFayda({ code, state }, cookie)).toBe("/profile?fayda=failed");
    expect(other.isIdVerified).toBe(false);
    expect(fayda.tokenRequests).toHaveLength(0);
  });

  it("refuses a callback without the cookie from the browser that started it", async () => {
    const { location } = await pressVerify();
    const { code, state } = fayda.authorize(location, "subject-A");

    expect(await returnFromFayda({ code, state })).toBe("/profile?fayda=failed");
    expect(signedIn!.isIdVerified).toBe(false);
  });

  it("refuses a cookie left by another attempt without asking Fayda", async () => {
    const first = await pressVerify();
    const second = await pressVerify();
    const { code, state } = fayda.authorize(second.location, "subject-A");

    expect(await returnFromFayda({ code, state }, first.cookie)).toBe("/profile?fayda=failed");
    expect(fayda.tokenRequests).toHaveLength(0);
  });

  it("refuses an attempt older than ten minutes", async () => {
    const { location, cookie } = await pressVerify();
    const { code, state } = fayda.authorize(location, "subject-A");
    db.attempts[0].expiresAt = new Date(Date.now() - 1000);

    expect(await returnFromFayda({ code, state }, cookie)).toBe("/profile?fayda=failed");
  });

  it("lets one national ID verify only one account (FAY-08)", async () => {
    await verifyAs("subject-A");
    const second = newUser();
    signIn(second);

    expect(await verifyAs("subject-A")).toBe("/profile?fayda=duplicate");
    expect(second.isIdVerified).toBe(false);
    expect(db.verifications).toHaveLength(1);
  });

  it("keeps an account on the national ID it first verified with", async () => {
    await verifyAs("subject-A");

    expect(await verifyAs("subject-B")).toBe("/profile?fayda=failed");
    expect(db.verifications[0].externalId).toBe("subject-A");
  });

  it("lets an admin-verified user verify with Fayda", async () => {
    signIn(newUser({ isIdVerified: true, verificationMethod: "ADMIN_MANUAL" }));
    expect((await readStatus()).label).toBe("Verified by admin");

    expect(await verifyAs("subject-A")).toBe("/profile?fayda=success");
    expect((await readStatus()).method).toBe("FAYDA");
  });

  it("refuses to start for a user whose verification an admin removed (FAY-15)", async () => {
    signIn(newUser({ verificationRevokedAt: new Date() }));

    const { location } = await pressVerify();

    expect(location).toBe("/profile?fayda=revoked");
    expect(db.attempts).toHaveLength(0);
    expect(await readStatus()).toMatchObject({
      verified: false,
      revoked: true,
      label: "Verification removed by an admin",
    });
  });

  it("does not verify a user whose verification is removed while they are at Fayda (FAY-15)", async () => {
    const user = signedIn!;
    const { location, cookie } = await pressVerify();
    const { code, state } = fayda.authorize(location, "subject-A");
    user.verificationRevokedAt = new Date();

    expect(await returnFromFayda({ code, state }, cookie)).toBe("/profile?fayda=revoked");
    expect(user.isIdVerified).toBe(false);
    expect(db.verifications).toHaveLength(0);
  });

  it("sends a signed-out user to log in instead", async () => {
    const { location, cookie } = await pressVerify();
    const { code, state } = fayda.authorize(location);
    signIn(null);

    expect(await returnFromFayda({ code, state }, cookie)).toMatch(/^\/login\?/);
  });

  it("reports failure without saving anything when Fayda is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));

    const { location } = await pressVerify();

    expect(location).toBe("/profile?fayda=failed");
    expect(db.attempts).toHaveLength(0);
  });
});

describe("with FAYDA_ENABLED off", () => {
  beforeEach(() => {
    env.fayda = null;
  });

  it("has no start or callback endpoint and reports the flag in status", async () => {
    expect((await start(makeRequest("/api/v1/identity/fayda/start"))).status).toBe(404);
    expect((await callback(makeRequest("/api/v1/identity/fayda/callback"))).status).toBe(404);
    expect(await readStatus()).toMatchObject({ enabled: false, verified: false, label: "Not verified" });
    expect(fayda.fetchMock).not.toHaveBeenCalled();
  });
});
