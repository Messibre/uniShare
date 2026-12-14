import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "./__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

import { deleteAccount } from "@/lib/account-deletion";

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

  it("does nothing for an unknown user", async () => {
    vi.mocked(prismaMock.endUser.findUnique).mockResolvedValue(null);
    expect(await deleteAccount("nope")).toBe(false);
    expect(prismaMock.endUser.update).not.toHaveBeenCalled();
  });
});
