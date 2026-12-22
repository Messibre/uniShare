import { rentalTurn, isOver, type Turn } from "@/components/rentals/turn";
import type { Rental } from "@/lib/hooks/useRentals";

export type Row = { rental: Rental; turn: Turn };
type Viewer = { id: string; role?: string | null };

/** A return is worth a reminder this long before its day. */
const RETURN_SOON_MS = 2 * 86_400_000;

/**
 * True when the person should act now: it is their turn, or their own item is
 * late. Bringing an item back waits until its day is near.
 */
function needsYou({ turn }: Row, now: number) {
  if (turn.stage === "OVERDUE") return turn.viewer !== "ADMIN";
  if (turn.whose !== "you") return false;
  return turn.stage !== "ON_RENT" || turn.due!.at.getTime() - now < RETURN_SOON_MS;
}

/** One pass over the person's rentals: what needs them, what is open, what is over. */
export function sortRentals(rentals: Rental[], user: Viewer, now: number) {
  const rows = rentals.map((rental) => ({ rental, turn: rentalTurn(rental, user, now) }));
  const time = ({ turn }: Row) => turn.due?.at.getTime() ?? Infinity;
  const start = ({ rental }: Row) => Date.parse(rental.startDate);
  return {
    needs: rows.filter((r) => needsYou(r, now)).sort((a, b) => time(a) - time(b)),
    open: rows.filter((r) => !isOver(r.turn.stage)).sort((a, b) => start(a) - start(b)),
    past: rows
      .filter((r) => isOver(r.turn.stage))
      .sort((a, b) => Date.parse(b.rental.updatedAt) - Date.parse(a.rental.updatedAt)),
  };
}

/** The other person in the rental, as the row names them. */
export function otherName({ rental, turn }: Row) {
  if (turn.viewer !== "RENTER") return rental.renter?.fullName ?? "the renter";
  return rental.item?.ownerType === "PLATFORM"
    ? "UniShare"
    : (rental.owner?.fullName ?? "the owner");
}
