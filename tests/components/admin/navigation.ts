import { useSyncExternalStore } from "react";

// Stands in for next/navigation: like Next, it follows history.pushState and
// replaceState. Use it with
//   vi.mock("next/navigation", () => import("./navigation"));

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
for (const method of ["pushState", "replaceState"] as const) {
  const original = window.history[method].bind(window.history);
  window.history[method] = (...args: Parameters<History["pushState"]>) => {
    original(...args);
    tell();
  };
}
window.addEventListener("popstate", tell);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useSearchParams() {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  return new URLSearchParams(search);
}

export const usePathname = () => useSyncExternalStore(subscribe, () => window.location.pathname);

export const useRouter = () => ({ push() {}, replace() {}, prefetch() {} });
