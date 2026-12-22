"use client";

import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { requestErrorMessage } from "@/components/auth/form-errors";
import { refreshRental, useUpdateRentalStatus, type Rental } from "@/lib/hooks/useRentals";
import type { UserAction } from "@/lib/rentals/transitions";
import { ActionDialog } from "./ActionDialog";
import { MOVES, questionFor } from "./moves";
import type { Turn } from "./turn";

/** The question before a move, and the move itself. */
export function MoveDialog({
  rental,
  turn,
  to,
  onClose,
}: {
  rental: Rental;
  turn: Pick<Turn, "viewer">;
  to: Exclude<UserAction, "AWAITING_PAYMENT">;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const update = useUpdateRentalStatus();
  const { keep, danger, title, body } = questionFor(to, rental, turn);
  const { label, busy, done } = MOVES[to];
  const confirm = async () => {
    try {
      await update.mutateAsync({ id: rental.id, data: { status: to } });
      onClose();
      toast.success(done);
    } catch {
      // The dialog says why.
    }
  };

  return (
    <ActionDialog
      open
      title={title}
      description={body}
      keep={keep}
      action={label}
      busy={busy}
      danger={danger}
      pending={update.isPending}
      error={update.error && requestErrorMessage(update.error)}
      onClose={() => {
        onClose();
        // The usual reason a move is refused: the rental changed meanwhile.
        if (update.isError) void refreshRental(queryClient, rental.id);
      }}
      onConfirm={() => void confirm()}
    />
  );
}
