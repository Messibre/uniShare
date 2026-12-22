import type { ListingStatus } from "@/lib/hooks/useItems";

/** What each listing state means for the people who might rent the item. */
export const LISTING_MEANING: Record<ListingStatus, string> = {
  PUBLISHED: "People can find it in Browse and ask for days.",
  PAUSED: "It is hidden from Browse. People with the link see it, but can't ask for days.",
  WITHDRAWN: "Only the owner and admins can open this page.",
  REMOVED: "An admin removed this listing. Only the owner and admins can open this page.",
};
