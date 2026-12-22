"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

export const ADMIN_TABS = ["users", "rentals", "platform", "activity"] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

type Key = "tab" | "q" | "status" | "sort" | "pages" | "add" | "show";
type Patch = Partial<Record<Key, string | null>>;

/** The search string after `patch`. Empty values leave the address. */
export function patched(current: string, patch: Patch) {
  const next = new URLSearchParams(current);
  for (const [key, value] of Object.entries(patch)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next.toString();
}

/** Goes to another search string on this page, without asking the server. */
export function goTo(search: string, mode: "push" | "replace" = "push") {
  const url = window.location.pathname + (search ? `?${search}` : "");
  window.history[mode === "push" ? "pushState" : "replaceState"](null, "", url);
}

/**
 * What an admin page shows lives in its address: the tab, the search, the
 * filter, the order and how many pages are open. A reload, the back button or
 * a link sent to another admin shows the same thing.
 */
export function useAdminParams() {
  const search = useSearchParams();
  const get = (key: Key) => search?.get(key) ?? "";
  const set = useCallback((patch: Patch, mode: "push" | "replace" = "replace") => {
    // Read the address now, not at render: two changes can land in one frame.
    goTo(patched(window.location.search, patch), mode);
  }, []);
  return { search: search?.toString() ?? "", get, set };
}

export const LISTS_ID = "admin-lists";

/** The open list's panel, where focus goes when the thing that had it is gone. */
export function listPanel() {
  return document.querySelector<HTMLElement>(`#${LISTS_ID} [role="tabpanel"]`);
}

/** Takes the reader to the open list. */
export function focusLists() {
  document.getElementById(LISTS_ID)?.scrollIntoView?.({ block: "start" });
  listPanel()?.focus({ preventScroll: true });
}
