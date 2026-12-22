// The weekly lender payout (F5, F6): what each lender is owed and not yet
// batched, building the batch, and marking a payout sent. Admins send the
// money by hand; these functions record it.

import type { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma";
import { recordAdminChange } from "@/lib/admin-audit";
import { sendRefundSentEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { ledgerKey, recordEntries } from "@/lib/ledger";
import { addMoney, toMoney } from "@/lib/money";
import { fail, type Failure } from "@/lib/rentals/actions";
import { startOfUtcDay } from "@/lib/rentals/transitions";

type Db = Pick<Prisma.TransactionClient, "ledgerEntry" | "payoutAccount">;
type Admin = { id: string };

/** Monday 00:00 UTC of the week `now` falls in: a batch's period. */
export function weekStart(now: Date) {
  const day = startOfUtcDay(now);
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - sinceMonday * 86_400_000);
}

export type UnbatchedLender = {
  lenderId: string;
  amount: number;
  rentals: { rentalId: string; amount: number }[];
  hasAccount: boolean;
};

/**
 * Each lender's money that is in no payout yet: LENDER_EARNING and
 * DEPOSIT_TO_LENDER on rentals without a payout line, summed per rental.
 */
export async function unbatchedLenderMoney(db: Db): Promise<UnbatchedLender[]> {
  const entries = await db.ledgerEntry.findMany({
    where: {
      type: { in: ["LENDER_EARNING", "DEPOSIT_TO_LENDER"] },
      party: "LENDER",
      rental: { payoutLine: { is: null } },
    },
    select: { rentalId: true, partyUserId: true, amount: true },
    orderBy: { createdAt: "asc" },
  });
  const byLender = new Map<string, Map<string, number>>();
  for (const e of entries) {
    if (!e.partyUserId) continue;
    const rentals = byLender.get(e.partyUserId) ?? new Map<string, number>();
    rentals.set(e.rentalId, addMoney(rentals.get(e.rentalId) ?? 0, e.amount));
    byLender.set(e.partyUserId, rentals);
  }
  const accounts = await db.payoutAccount.findMany({
    where: { userId: { in: [...byLender.keys()] } },
    select: { userId: true },
  });
  const withAccount = new Set(accounts.map((a) => a.userId));
  return [...byLender].flatMap(([lenderId, perRental]) => {
    const rentals = [...perRental]
      .map(([rentalId, amount]) => ({ rentalId, amount }))
      .filter((r) => r.amount > 0);
    const amount = addMoney(...rentals.map((r) => r.amount));
    return amount > 0 ? [{ lenderId, amount, rentals, hasAccount: withAccount.has(lenderId) }] : [];
  });
}

function isUniqueViolation(error: unknown) {
  const err = error as { code?: unknown; message?: unknown } | null;
  return err?.code === "P2002" || String(err?.message ?? "").includes("Unique constraint");
}

/**
 * Builds this week's batch: one OWED payout per lender with a payout
 * account, covering all their unbatched rentals. Lenders without an account
 * are returned as blocked and wait for a later batch. A rental joins one
 * payout only (payout_lines is keyed by rental), so building again, or two
 * admins building at once, never pays a lender twice.
 */
export async function buildPayoutBatch({
  admin,
  req,
  now = new Date(),
}: {
  admin: Admin;
  req: NextRequest;
  now?: Date;
}): Promise<{ ok: true; created: number; blocked: UnbatchedLender[] } | Failure> {
  try {
    return await prisma.$transaction(async (tx) => {
      const lenders = await unbatchedLenderMoney(tx);
      const ready = lenders.filter((l) => l.hasAccount);
      for (const lender of ready) {
        const payout = await tx.payout.create({
          data: {
            lenderId: lender.lenderId,
            amount: lender.amount,
            periodStart: weekStart(now),
            lines: { create: lender.rentals },
          },
        });
        await recordAdminChange(tx, req, admin.id, {
          action: "PAYOUT_BATCH",
          targetType: "PAYOUT",
          targetId: payout.id,
          after: { lenderId: lender.lenderId, amount: lender.amount, rentals: lender.rentals.length },
        });
      }
      return { ok: true as const, created: ready.length, blocked: lenders.filter((l) => !l.hasAccount) };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return fail(409, "Another admin just built this batch. Reload.");
    throw error;
  }
}

/** The body of a "mark sent" request. */
export const markSentSchema = z.object({ reference: z.string().max(100) });

/** A reference is required to mark money sent. */
function cleanReference(reference: string): string | Failure {
  const ref = reference.trim();
  return ref ? ref : fail(400, "Enter the reference of the transfer.");
}

/**
 * An admin sent a payout by hand: records who, when and the reference, and a
 * PAYOUT_SENT entry for each rental in it. Only an OWED payout can be marked,
 * once. Audited in the same transaction.
 */
export async function markPayoutSent({
  payoutId,
  admin,
  reference,
  req,
  now = new Date(),
}: {
  payoutId: string;
  admin: Admin;
  reference: string;
  req: NextRequest;
  now?: Date;
}): Promise<{ ok: true } | Failure> {
  const ref = cleanReference(reference);
  if (typeof ref !== "string") return ref;
  const payout = await prisma.payout.findUnique({ where: { id: payoutId }, include: { lines: true } });
  if (!payout) return fail(404, "Payout not found");

  const marked = await prisma.$transaction(async (tx) => {
    const { count } = await tx.payout.updateMany({
      where: { id: payout.id, status: "OWED" },
      data: { status: "SENT", reference: ref, sentById: admin.id, sentAt: now },
    });
    if (count === 0) return false;
    await recordEntries(
      tx,
      payout.lines.map((line) => ({
        rentalId: line.rentalId,
        type: "PAYOUT_SENT" as const,
        amount: toMoney(line.amount),
        party: { role: "LENDER" as const, userId: payout.lenderId },
        idempotencyKey: ledgerKey(line.rentalId, "PAYOUT_SENT"),
        createdBy: admin.id,
        note: `Payout ${payout.id}, reference ${ref}`,
      })),
    );
    await recordAdminChange(tx, req, admin.id, {
      action: "PAYOUT_SEND",
      targetType: "PAYOUT",
      targetId: payout.id,
      before: { status: "OWED" },
      after: { status: "SENT", reference: ref, amount: toMoney(payout.amount), lenderId: payout.lenderId },
    });
    return true;
  });
  return marked ? { ok: true } : fail(409, "This payout was already marked sent.");
}

/**
 * An admin sent a refund by hand: records who, when and the reference, and
 * REFUND_SENT for its payment. A refund of a payment that never confirmed a
 * booking (late, or for the wrong amount) is booked as REFUND_OWED first if
 * it is not yet, so the ledger shows what was owed before it was sent. Only
 * an OWED refund can be marked, once. Audited in the same transaction.
 */
export async function markRefundSent({
  refundId,
  admin,
  reference,
  req,
  now = new Date(),
}: {
  refundId: string;
  admin: Admin;
  reference: string;
  req: NextRequest;
  now?: Date;
}): Promise<{ ok: true } | Failure> {
  const ref = cleanReference(reference);
  if (typeof ref !== "string") return ref;
  const refund = await prisma.refund.findUnique({ where: { id: refundId } });
  if (!refund) return fail(404, "Refund not found");
  const rental = await prisma.rental.findUnique({
    where: { id: refund.rentalId },
    include: { item: true, renter: true },
  });
  if (!rental) return fail(404, "Rental not found");

  const marked = await prisma.$transaction(async (tx) => {
    const { count } = await tx.refund.updateMany({
      where: { id: refund.id, status: "OWED" },
      data: { status: "SENT", reference: ref, sentById: admin.id, sentAt: now },
    });
    if (count === 0) return false;
    const amount = toMoney(refund.amount);
    const entry = (type: "REFUND_OWED" | "REFUND_SENT") => ({
      rentalId: refund.rentalId,
      paymentId: refund.paymentId,
      type,
      amount,
      party: { role: "BORROWER" as const, userId: rental.renterId },
      idempotencyKey: ledgerKey(refund.paymentId, type),
      createdBy: admin.id,
      note: `Refund ${refund.id}, reference ${ref}`,
    });
    const unbooked = refund.reason === "LATE_PAYMENT" || refund.reason === "AMOUNT_MISMATCH";
    await recordEntries(tx, unbooked ? [entry("REFUND_OWED"), entry("REFUND_SENT")] : [entry("REFUND_SENT")]);
    await recordAdminChange(tx, req, admin.id, {
      action: "REFUND_SEND",
      targetType: "REFUND",
      targetId: refund.id,
      before: { status: "OWED" },
      after: { status: "SENT", reference: ref, amount, rentalId: refund.rentalId },
    });
    return true;
  });
  if (!marked) return fail(409, "This refund was already marked sent.");

  // N1: refund sent. After the commit, so a failed email changes nothing.
  try {
    await sendRefundSentEmail({
      email: rental.renter.email,
      fullName: rental.renter.fullName,
      rentalId: rental.id,
      itemName: rental.item.name,
      amount: toMoney(refund.amount),
      reference: ref,
    });
  } catch (error) {
    logger.error({ err: error, refundId: refund.id }, "Refund email failed; the refund is recorded as sent");
  }
  return { ok: true };
}
