import { cn } from "@/lib/utils";

/** The mark from public/logo.png, redrawn so it stays sharp at any size. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" aria-hidden="true" className={cn("size-7 rounded-md", className)}>
      <rect width="256" height="256" fill="#ff7300" />
      <path
        d="M73 58h32v82a23 23 0 0 0 46 0V58h32v84a55 55 0 0 1-110 0z"
        fill="#fff"
      />
      <circle cx="128" cy="144" r="17" fill="#1f1f1f" />
    </svg>
  );
}
