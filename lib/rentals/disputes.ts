import type { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import type { DisputeKind, DisputeResolution, Prisma } from "@/lib/generated/prisma";
import { recordAdminChange } from "@/lib/admin-audit";
import { withdrawLostListing } from "@/lib/items";
import { moneyEquals, parseMoney, toMoney, type Money } from "@/lib/money";
import { settleCancellation, settleCompletion } from "@/lib/settlement/settle";
import { fail, type Failure } from "./actions";
import { DISPUTE_TITLES, RESOLUTIONS, RESOLUTION_LABELS } from "./outcomes";
import type { Actor, RentalStatus } from "./transitions";
import { transitionRental, type TransitionInput } from "./write";

/**
 * Moves the rental to DISPUTED and opens the dispute an admin will decide, in
 * the caller's transaction. The move only happens from the state the rental
 * was read in, so a rental never gets two open disputes. Returns false when
 * another request moved it first.
 */
export async function openDispute(
  tx: Prisma.TransactionClient,
  {
    rental,
    kind,
    actor,
    actorId = null,
    notes,
  }: {
    rental: TransitionInput["rental"];
    kind: DisputeKind;
    actor: Actor;
    /** The user who opened it; null when the system did. */
    actorId?: string | null;
    notes: string;
  },
) {
  const moved = await transitionRental(tx, {
    rental,
    to: "DISPUTED",
    actor,
    actorId,
    note: `${DISPUTE_TITLES[kind]}: ${notes}`,
  });
  if (!moved) return false;
  await tx.dispute.create({ data: { rentalId: rental.id, kind, openedById: actorId, notes } });
  return true;
}

type DepositSource = {
  item: { deposit: Money | null };
  payments: readonly { status: string; depositAmount: Money | null }[];
};

/**
 * The deposit the renter paid: the depositAmount of the payment that
 * confirmed the booking (F1), else, for a payment from before the parts were
 * stored, the listing's deposit.
 */
export function depositPaid(rental: DepositSource): number {
  const payment = rental.payments.find((p) => p.status === "SUCCESS");
  return toMoney(payment?.depositAmount ?? rental.item.deposit ?? 0);
}

type DepositOutcome = "FULL_REFUND" | "PARTIAL_REFUND" | "NO_REFUND";

/** What each decision does to the rental. */
const DECISIONS: Record<DisputeResolution, { to: RentalStatus; deposit?: DepositOutcome }> = {
  FULL_REFUND: { to: "RETURN_PENDING", deposit: "FULL_REFUND" },
  PARTIAL_REFUND: { to: "RETURN_PENDING", deposit: "PARTIAL_REFUND" },
  NO_REFUND: { to: "RETURN_PENDING", deposit: "NO_REFUND" },
  HANDED_OVER: { to: "ACTIVE" },
  CANCELLED: { to: "CANCELLED" },
};

/** The lender's share of the deposit, or why the amount is refused. */
function lenderShare(outcome: DepositOutcome, deposit: number, amount: unknown): number | Failure {
  if (outcome === "FULL_REFUND") return 0;
  if (outcome === "NO_REFUND") return deposit;
  const part = parseMoney(amount);
  if (part === null || part <= 0 || part >= deposit || moneyEquals(part, deposit)) {
    return fail(400, `Give the lender more than 0 and less than the deposit (${deposit} ETB).`);
  }
  return part;
}

/**
 * An admin decides an open dispute, with a reason. A deposit decision is
 * recorded on the rental (depositOutcome, depositToLender), and the rental
 * is completed and its money settled in the same transaction. Audited there
 * too.
 */
export async function resolveDispute({
  disputeId,
  admin,
  resolution,
  depositToLender,
  reason,
  req,
  now = new Date(),
}: {
  disputeId: string;
  admin: { id: string };
  resolution: DisputeResolution;
  /** For PARTIAL_REFUND only: the lender's part, in ETB. */
  depositToLender?: unknown;
  reason: string;
  req: NextRequest;
  now?: Date;
}): Promise<{ ok: true } | Failure> {
  const dispute = await prisma.dispute.findUnique({ where: { id: disputeId } });
  if (!dispute) return fail(404, "Dispute not found");
  if (dispute.status !== "OPEN") return fail(409, "This dispute was already decided.");
  if (!RESOLUTIONS[dispute.kind].includes(resolution)) {
    return fail(
      400,
      `"${RESOLUTION_LABELS[resolution]}" does not fit a ${DISPUTE_TITLES[dispute.kind].toLowerCase()}.`,
    );
  }

  const rental = await prisma.rental.findUnique({
    where: { id: dispute.rentalId },
    include: { item: true, payments: true },
  });
  if (!rental) return fail(404, "Rental not found");
  const party =
    rental.renterId === admin.id ||
    (rental.ownerId === admin.id && rental.item.ownerType !== "PLATFORM");
  if (party) return fail(403, "You are a party to this rental. Another admin must decide.");

  const { to, deposit } = DECISIONS[resolution];
  let lender: number | null = null;
  if (deposit) {
    const share = lenderShare(deposit, depositPaid(rental), depositToLender);
    if (typeof share !== "number") return share;
    lender = share;
  }

  const moved = await prisma.$transaction(async (tx) => {
    const ok = await transitionRental(tx, {
      rental,
      to,
      actor: "ADMIN",
      actorId: admin.id,
      note: `${RESOLUTION_LABELS[resolution]}. ${reason}`,
      data: deposit
        ? { depositOutcome: deposit, depositToLender: lender }
        : to === "ACTIVE"
          ? { handoverAt: rental.handoverAt ?? now }
          : undefined,
    });
    // Another admin decided first: the rental is no longer DISPUTED.
    if (!ok) return false;
    if (dispute.kind === "MISSING_ITEM") await withdrawLostListing(tx, rental.itemId);
    await tx.dispute.updateMany({
      where: { id: dispute.id, status: "OPEN" },
      data: {
        status: "RESOLVED",
        resolution,
        depositToLender: lender,
        reason,
        resolvedById: admin.id,
        resolvedAt: now,
      },
    });
    await recordAdminChange(tx, req, admin.id, {
      action: "DISPUTE_RESOLVE",
      targetType: "RENTAL",
      targetId: rental.id,
      before: { status: rental.status, disputeId: dispute.id, kind: dispute.kind },
      after: { status: to, resolution, depositToLender: lender, reason },
    });
    if (deposit) await settleCompletion(tx, rental.id);
    if (to === "CANCELLED") await settleCancellation(tx, rental.id);
    return true;
  });
  return moved ? { ok: true } : fail(409, "This dispute was already decided.");
}
