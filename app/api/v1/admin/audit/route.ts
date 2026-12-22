import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { pageQuery, parseListParams, toPage } from "@/lib/admin-pagination";
import type { AdminTarget } from "@/lib/generated/prisma";

type Target = { label: string; detail?: string; href?: string };
type Change = { targetType: AdminTarget; targetId: string };

/** Names for the people and things a page of changes is about, by target id. */
async function namesOf(changes: Change[]): Promise<Map<string, Target>> {
  const ids = (type: AdminTarget) => [
    ...new Set(changes.filter((c) => c.targetType === type).map((c) => c.targetId)),
  ];
  const find = <T>(type: AdminTarget, query: (where: { id: { in: string[] } }) => Promise<T[]>) => {
    const wanted = ids(type);
    return wanted.length ? query({ id: { in: wanted } }) : Promise.resolve([] as T[]);
  };
  const rentalNames = {
    select: { id: true, item: { select: { name: true } }, renter: { select: { fullName: true } } },
  };

  const [users, items, rentals, refunds, payouts] = await Promise.all([
    find("USER", (where) =>
      prisma.endUser.findMany({ where, select: { id: true, fullName: true } }),
    ),
    find("ITEM", (where) => prisma.item.findMany({ where, select: { id: true, name: true } })),
    find("RENTAL", (where) =>
      prisma.rental.findMany({
        where,
        select: { id: true, deletedAt: true, item: { select: { name: true } } },
      }),
    ),
    find("REFUND", (where) =>
      prisma.refund.findMany({ where, select: { id: true, rental: rentalNames } }),
    ),
    find("PAYOUT", (where) =>
      prisma.payout.findMany({
        where,
        select: { id: true, lender: { select: { fullName: true } } },
      }),
    ),
  ]);

  return new Map<string, Target>([
    // A deleted account is already named "Deleted user" in its own row.
    ...users.map((u) => [u.id, { label: u.fullName }] as const),
    ...items.map((i) => [i.id, { label: i.name, href: `/items/${i.id}` }] as const),
    ...rentals.map(
      (r) =>
        [r.id, { label: r.item.name, href: r.deletedAt ? undefined : `/rentals/${r.id}` }] as const,
    ),
    ...refunds.map(
      ({ id, rental }) =>
        [
          id,
          {
            label: rental.renter.fullName,
            detail: rental.item.name,
            href: `/rentals/${rental.id}`,
          },
        ] as const,
    ),
    ...payouts.map((p) => [p.id, { label: p.lender.fullName }] as const),
  ]);
}

/** Admin changes, newest first, a page at a time, for the "Activity" tab. */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const params = parseListParams(new URL(req.url), ["createdAt"], "createdAt");
    const rows = await prisma.adminAuditLog.findMany({
      ...pageQuery({ ...params, sortDir: "desc" }),
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        before: true,
        after: true,
        createdAt: true,
        admin: { select: { fullName: true, email: true } },
      },
    });
    const { page, nextCursor } = toPage(rows, params.limit);
    const names = await namesOf(page);
    const entries = page.map((entry) => ({ ...entry, target: names.get(entry.targetId) ?? null }));

    return NextResponse.json({ entries, nextCursor }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/admin/audit error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
