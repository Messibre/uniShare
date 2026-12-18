import type { NextRequest } from "next/server";
import type {
  AdminAction,
  AdminTarget,
  Prisma,
} from "@/lib/generated/prisma";
import { getClientIp } from "@/lib/rate-limit";

export type AdminChange = {
  action: AdminAction;
  targetType: AdminTarget;
  targetId: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

/**
 * Writes one audit row. Pass the transaction client that makes the change,
 * so the change and its record commit together or not at all.
 */
export function recordAdminChange(
  tx: Prisma.TransactionClient,
  req: NextRequest,
  adminId: string,
  change: AdminChange,
) {
  const ip = getClientIp(req);
  return tx.adminAuditLog.create({
    data: { adminId, ...change, ip: ip === "anonymous" ? null : ip },
  });
}
