import type { Rental } from "@/lib/hooks/useRentals";
import type { Viewer } from "./turn";

export type Names = {
  /** Starting a sentence: "You", "Abel", "UniShare". */
  Renter: string;
  Owner: string;
  /** Inside one: "you", "Abel", "UniShare". */
  renterInline: string;
  ownerInline: string;
};

/**
 * Each side by first name, or by full name when both have the same one.
 * Null when the name isn't known. UniShare's own items are from UniShare.
 */
export function shortNames(rental: Rental): { renter: string | null; owner: string | null } {
  const first = (name?: string) => name?.trim().split(/\s+/)[0] || null;
  const renter = first(rental.renter?.fullName);
  if (rental.item?.ownerType === "PLATFORM") return { renter, owner: "UniShare" };
  const owner = first(rental.owner?.fullName);
  return renter && renter === owner
    ? { renter: rental.renter!.fullName, owner: rental.owner!.fullName }
    : { renter, owner };
}

/** What to call each side of `rental` when talking to `viewer`. */
export function rentalNames(rental: Rental, viewer: Viewer): Names {
  const { renter, owner } = shortNames(rental);
  return {
    Renter: viewer === "RENTER" ? "You" : (renter ?? "The renter"),
    renterInline: viewer === "RENTER" ? "you" : (renter ?? "the renter"),
    Owner: viewer === "OWNER" ? "You" : (owner ?? "The owner"),
    ownerInline: viewer === "OWNER" ? "you" : (owner ?? "the owner"),
  };
}
