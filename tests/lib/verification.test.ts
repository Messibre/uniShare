import { describe, it, expect } from "vitest";
import { verificationRequired, verificationStatus } from "@/lib/verification";

describe("verificationRequired()", () => {
  it("lets a verified account through", () => {
    expect(verificationRequired({ isIdVerified: true, deletedAt: null }, "no")).toBeNull();
  });

  it("refuses an unverified account with 403 and a code the UI can branch on", async () => {
    const res = verificationRequired({ isIdVerified: false }, "Must verify your ID before renting")!;
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "Must verify your ID before renting",
      code: "VERIFICATION_REQUIRED",
    });
  });

  it("refuses a deleted account even if it was verified", () => {
    expect(
      verificationRequired({ isIdVerified: true, deletedAt: new Date() }, "no")?.status,
    ).toBe(403);
  });
});

describe("verificationStatus()", () => {
  const row = {
    isIdVerified: true,
    verificationMethod: "FAYDA" as const,
    verifiedAt: new Date("2026-12-18T10:00:00Z"),
    identityVerification: { environment: "sandbox" },
    verificationRevokedAt: null,
  };

  it.each([
    ["a Fayda sandbox verification", row, "FAYDA", "Verified (Fayda sandbox)"],
    [
      "a Fayda production verification",
      { ...row, identityVerification: { environment: "production" } },
      "FAYDA",
      "Verified with Fayda",
    ],
    [
      "an admin verification",
      { ...row, verificationMethod: "ADMIN_MANUAL" as const, identityVerification: null },
      "ADMIN_MANUAL",
      "Verified by admin",
    ],
    [
      "a verified user seeded before methods existed",
      { ...row, verificationMethod: "NONE" as const, identityVerification: null },
      "ADMIN_MANUAL",
      "Verified by admin",
    ],
    [
      "an unverified user with an old Fayda record",
      { ...row, isIdVerified: false },
      "NONE",
      "Not verified",
    ],
  ])("labels %s", (_name, input, method, label) => {
    expect(verificationStatus(input)).toMatchObject({ method, label, revoked: false });
  });

  it("says when an admin removed the verification (FAY-15)", () => {
    const revoked = { ...row, isIdVerified: false, verificationRevokedAt: new Date() };

    expect(verificationStatus(revoked)).toMatchObject({
      verified: false,
      method: "NONE",
      revoked: true,
      label: "Verification removed by an admin",
    });
  });
});
