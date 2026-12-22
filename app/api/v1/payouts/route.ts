import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAuth } from "@/lib/auth-guard";
import { balancesOf } from "@/lib/ledger";
import { addMoney } from "@/lib/money";
import { logger } from "@/lib/logger";

/**
 * What the signed-in user earned as a lender: owed (earnings and deposit
 * shares not yet paid out) and paid, from the ledger. hasAccount says
 * whether they can be paid yet (F7). payouts are their latest weekly payouts,
 * newest first: ready to send, or sent.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const [entries, account, payouts] = await Promise.all([
      prisma.ledgerEntry.findMany({
        where: { party: "LENDER", partyUserId: user.id },
        select: { type: true, amount: true },
      }),
      prisma.payoutAccount.findUnique({ where: { userId: user.id }, select: { userId: true } }),
      prisma.payout.findMany({
        where: { lenderId: user.id },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, amount: true, status: true, reference: true, sentAt: true },
      }),
    ]);
    const paid = addMoney(...entries.filter((e) => e.type === "PAYOUT_SENT").map((e) => e.amount));
    return NextResponse.json(
      { earnings: { owed: balancesOf(entries).owedToLender, paid }, hasAccount: !!account, payouts },
      { status: 200 },
    );
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/v1/payouts error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
