import type { DateRange } from "@/components/ui/date-picker";
import { ApiError } from "@/lib/api-client";
import type { Item } from "@/lib/hooks/useItems";
import { CONFLICT_MESSAGES } from "@/lib/rentals/availability";
import {
  canEndOn,
  canStartOn,
  type DayKey,
  type UnavailableRange,
} from "@/lib/utils/calendar";
import { ROUTES } from "@/lib/utils/constants";

export const NO_DAYS: DateRange = { start: null, end: null };

/** What the person looking at a listing can do with it. */
export type Access = "owner" | "closed" | "signedOut" | "unverified" | "open";

export function accessTo(
  item: Pick<Item, "ownerId" | "listingStatus" | "isSynthetic">,
  user: { id: string; isIdVerified: boolean } | null,
): Access {
  if (user && user.id === item.ownerId) return "owner";
  // The API would take a request for a generated item, but there is nothing to hand over.
  if (item.isSynthetic || item.listingStatus !== "PUBLISHED") return "closed";
  if (!user) return "signedOut";
  return user.isIdVerified ? "open" : "unverified";
}

const isDay = (value: string | null | undefined): value is DayKey =>
  !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** The days carried in the address, so they survive signing in. */
export function readDays(get: (key: string) => string | null | undefined): DateRange {
  const start = get("start");
  const end = get("end");
  if (!isDay(start)) return NO_DAYS;
  return { start, end: isDay(end) ? end : null };
}

/** Where signing in brings the person back to, with the days they picked. */
export function signInHref(itemId: string, { start, end }: DateRange = NO_DAYS) {
  const days = start && end ? `?start=${start}&end=${end}` : "";
  return `${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.ITEM_DETAIL(itemId) + days)}`;
}

/** False once the days are too early or someone else has them. */
export function stillFree(
  { start, end }: DateRange,
  min: DayKey,
  unavailable: readonly UnavailableRange[],
) {
  if (!start) return true;
  return canStartOn(start, min, unavailable) && (!end || canEndOn(start, end, unavailable));
}

export type Problem = {
  title: string;
  text?: string;
  link?: { href: string; label: string };
  /** The listing itself changed, so it must be read again. */
  outdated?: boolean;
};

/** Why a request was refused, and what to do about it. */
export function requestProblem(error: unknown): Problem {
  if (!(error instanceof ApiError)) {
    return {
      title: "Your request wasn't sent",
      text: "Check your connection, then try again.",
    };
  }
  if (error.data?.rental?.id) {
    return {
      title: "You already asked for these days",
      link: { href: `/rentals/${error.data.rental.id}`, label: "See your request" },
    };
  }
  if (Object.values(CONFLICT_MESSAGES).includes(error.message)) {
    return {
      title: "Someone else just took those days",
      text: "The calendar is up to date now. Pick other days.",
      outdated: true,
    };
  }
  if (error.data?.code === "VERIFICATION_REQUIRED") {
    return {
      title: "Verify your account first",
      link: { href: ROUTES.PROFILE, label: "Go to your profile" },
    };
  }
  if (error.status >= 500) {
    return {
      title: "Your request wasn't sent",
      text: "Something went wrong on our side. Try again in a minute.",
    };
  }
  return { title: error.message, outdated: error.status === 400 || error.status === 404 };
}
