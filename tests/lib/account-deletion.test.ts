import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "./__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

import { deleteAccount } from "@/lib/account-deletion";
import { LAST_ADMIN } from "@/lib/auth-guard";

beforeEach(() => {
  vi.mocked(prismaMock.$transaction).mockImplementation(((fn: any) =>
    fn(prismaMock)) as any);
  vi.mocked(prismaMock.endUser.findUnique).mockResolvedValue({
    id: "u1",
    email: "jane@example.com",
  } as any);
  vi.mocked(prismaMock.endUser.update).mockResolvedValue({} as any);
});

describe("deleteAccount()", () => {
  it("removes the name, email, phone and password, keeping the row for rental records", async () => {
    await deleteAccount("u1");

    const { where, data } = vi.mocked(prismaMock.endUser.update).mock.calls[0][0] as any;
    expect(where).toEqual({ id: "u1" });
    expect(data).toEqual({
      deletedAt: expect.any(Date),
      fullName: "Deleted user",
      email: "deleted-u1@deleted.invalid",
      phone: null,
      passwordHash: "!",
      isIdVerified: false,
    });
  });

  it("takes every listing of the deleted user off the site", async () => {
    await deleteAccount("u1");

    expect(prismaMock.item.updateMany).toHaveBeenCalledWith({
      where: { ownerId: "u1", listingStatus: { not: "REMOVED" } },
      data: { listingStatus: "REMOVED" },
    });
  });

  it("signs out every device and deletes the ID check and reset links", async () => {
    await deleteAccount("u1");

    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { EndUserId: "u1", revoked: false },
      data: { revoked: true },
    });
    expect(prismaMock.identityVerification.deleteMany).toHaveBeenCalledWith({
      where: { EndUserId: "u1" },
    });
    expect(prismaMock.passwordResetToken.deleteMany).toHaveBeenCalledWith({
      where: { email: "jane@example.com" },
    });
  });

  it("deletes the payout account details", async () => {
    await deleteAccount("u1");

    expect(prismaMock.payoutAccount.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1" },
    });
  });

  it("does nothing for an unknown user", async () => {
    vi.mocked(prismaMock.endUser.findUnique).mockResolvedValue(null);
    expect(await deleteAccount("nope")).toBe(false);
    expect(prismaMock.endUser.update).not.toHaveBeenCalled();
    expect(prismaMock.item.updateMany).not.toHaveBeenCalled();
  });
});

describe("deleteAccount() for admins", () => {
  function asAdmin(overrides: Record<string, unknown> = {}) {
    vi.mocked(prismaMock.endUser.findUnique).mockResolvedValue({
      id: "a1",
      email: "admin@example.com",
      role: "ADMIN",
      isDemoAdmin: false,
      ...overrides,
    } as any);
  }

  it("refuses to delete the last admin and changes nothing", async () => {
    asAdmin();
    vi.mocked(prismaMock.$queryRaw).mockResolvedValue([{ id: "a1" }] as any);

    await expect(deleteAccount("a1")).rejects.toThrow(LAST_ADMIN);
    expect(prismaMock.endUser.update).not.toHaveBeenCalled();
    expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.item.updateMany).not.toHaveBeenCalled();
  });

  it("deletes an admin while another active admin remains", async () => {
    asAdmin();
    vi.mocked(prismaMock.$queryRaw).mockResolvedValue([
      { id: "a1" },
      { id: "a2" },
    ] as any);

    expect(await deleteAccount("a1")).toBe(true);
    expect(prismaMock.endUser.update).toHaveBeenCalled();
  });

  it("counts only active admins other than the read-only demo, and locks their rows", async () => {
    asAdmin();
    vi.mocked(prismaMock.$queryRaw).mockResolvedValue([{ id: "a1" }] as any);

    await expect(deleteAccount("a1")).rejects.toThrow(LAST_ADMIN);
    const sql = (vi.mocked(prismaMock.$queryRaw).mock.calls[0][0] as any).join("?");
    expect(sql).toMatch(/"isDemoAdmin" = false/);
    expect(sql).toMatch(/"deletedAt" IS NULL/);
    expect(sql).toMatch(/FOR UPDATE/);
  });

  it("does not look at other admins when deleting a student", async () => {
    expect(await deleteAccount("u1")).toBe(true);
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });
});
