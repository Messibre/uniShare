import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { maskAccountNumber } from "@/lib/settlement/account";
import { unbatchedLenderMoney, weekStart } from "@/lib/settlement/send";
import { toMoney } from "@/lib/money";
import { logger } from "@/lib/logger";

const SHOWN = 100;
const person = { select: { id: true, fullName: true, email: true, phone: true } };

/**
 * Paid bookings each lender cancelled themselves (C5): CONFIRMED to
 * CANCELLED with the rental's owner as the actor. No penalty follows; admins
 * only see the count.
 */
async function cancellationCounts(lenderIds: string[]) {
  if (lenderIds.length === 0) return new Map<string, number>();
  const logs = await prisma.rentalStatusLog.findMany({
    where: {
      oldStatus: "CONFIRMED",
      newStatus: "CANCELLED",
      actorId: { in: lenderIds },
      rental: { ownerId: { in: lenderIds } },
    },
    select: { actorId: true, rental: { select: { ownerId: true } } },
  });
  const counts = new Map<string, number>();
  for (const log of logs) {
    if (log.actorId && log.actorId === log.rental.ownerId) {
      counts.set(log.actorId, (counts.get(log.actorId) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * The admin "money to send" page (F5): refunds and payouts, OWED oldest
 * first or the latest SENT, and lender money not yet in a batch. Full payout
 * account numbers are shown here only, and never to the demo login, which
 * visitors share.
 */
export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const owed = req.nextUrl.searchParams.get("status") !== "SENT";
    const status = owed ? "OWED" : "SENT";
    const order = owed ? { createdAt: "asc" as const } : { sentAt: "desc" as const };

    const [refunds, payouts, unbatched] = await Promise.all([
      prisma.refund.findMany({
        where: { status },
        orderBy: order,
        take: SHOWN,
        include: {
          rental: {
            select: { id: true, ownerId: true, item: { select: { name: true } }, renter: person },
          },
          payment: { select: { txRef: true, metadata: true } },
        },
      }),
      prisma.payout.findMany({
        where: { status },
        orderBy: order,
        take: SHOWN,
        include: {
          lender: { select: { ...person.select, payoutAccount: true } },
          _count: { select: { lines: true } },
        },
      }),
      owed ? unbatchedLenderMoney(prisma) : Promise.resolve([]),
    ]);

    const lenderIds = [
      ...new Set([
        ...payouts.map((p) => p.lenderId),
        ...unbatched.map((l) => l.lenderId),
        ...refunds.map((r) => r.rental.ownerId),
      ]),
    ];
    const senders = [...refunds, ...payouts].flatMap((row) => row.sentById ?? []);
    const [cancellations, people] = await Promise.all([
      cancellationCounts(lenderIds),
      prisma.endUser.findMany({
        where: { id: { in: [...unbatched.map((l) => l.lenderId), ...senders] } },
        select: person.select,
      }),
    ]);
    const personById = new Map(people.map((p) => [p.id, p]));
    const sentBy = (id: string | null) => (id && personById.get(id)?.fullName) || null;
    const reveal = !admin.isDemoAdmin;

    return NextResponse.json(
      {
        refunds: refunds.map(({ rental, payment, ...refund }) => {
          const meta = (payment.metadata ?? {}) as Record<string, unknown>;
          return {
            ...refund,
            sentBy: sentBy(refund.sentById),
            amount: toMoney(refund.amount),
            rental: { id: rental.id, itemName: rental.item.name },
            borrower: rental.renter,
            txRef: payment.txRef,
            lenderCancellations: cancellations.get(rental.ownerId) ?? 0,
            chapaReported:
              refund.reason === "AMOUNT_MISMATCH"
                ? `${String(meta.verified_amount ?? "?")} ${String(meta.verified_currency ?? "")}`.trim()
                : null,
          };
        }),
        payouts: payouts.map(({ lender: { payoutAccount, ...lender }, _count, ...payout }) => ({
          ...payout,
          sentBy: sentBy(payout.sentById),
          amount: toMoney(payout.amount),
          rentals: _count.lines,
          lender: { ...lender, cancellations: cancellations.get(lender.id) ?? 0 },
          account: payoutAccount && {
            method: payoutAccount.method,
            accountName: payoutAccount.accountName,
            accountNumber: reveal
              ? payoutAccount.accountNumber
              : maskAccountNumber(payoutAccount.accountNumber),
            bankName: payoutAccount.bankName,
          },
        })),
        unbatched: unbatched.map((l) => ({
          lenderId: l.lenderId,
          fullName: personById.get(l.lenderId)?.fullName ?? "Unknown user",
          email: personById.get(l.lenderId)?.email ?? null,
          amount: l.amount,
          rentals: l.rentals.length,
          hasAccount: l.hasAccount,
          cancellations: cancellations.get(l.lenderId) ?? 0,
        })),
        /** The Monday a batch built now belongs to (F6). */
        batchWeek: weekStart(new Date()),
      },
      { status: 200 },
    );
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/v1/admin/money error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
