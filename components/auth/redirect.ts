import { useSearchParams } from "next/navigation";
import { ROUTES } from "@/lib/utils/constants";
import { safeRedirectPath } from "@/lib/utils/redirect";

/** The page the person was on their way to, or null. Never another site. */
export function useRedirectParam() {
  return safeRedirectPath(useSearchParams()?.get("redirect"), "") || null;
}

/** Keeps the destination when moving between the auth pages. */
export function withRedirect(path: string, redirect: string | null) {
  return redirect ? `${path}?redirect=${encodeURIComponent(redirect)}` : path;
}

const REASONS: [RegExp, string][] = [
  [/^\/items\/create$/, "list an item"],
  [/^\/items\/[^/]+\/edit$/, "edit this listing"],
  [/^\/items\/[^/]+$/, "ask for this item"],
  [/^\/rentals\//, "see this rental"],
  [/^\/dashboard$/, "see your rentals and listings"],
  [/^\/profile$/, "see your profile"],
  [/^\/settings$/, "change your settings"],
  [/^\/admin(\/|$)/, "open the admin pages"],
];

/** Finishes "You need to sign in to …" for the page the person was on their way to. */
export function redirectReason(redirect: string) {
  const path = redirect.split(/[?#]/)[0];
  if (path === ROUTES.HOME) return null;
  return REASONS.find(([pattern]) => pattern.test(path))?.[1] ?? "see that page";
}
