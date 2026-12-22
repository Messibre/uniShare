import { cn } from "@/lib/utils";

/** The mark on its own, for light and dark. Built from public/logo.png. */
export function LogoMark({ className }: { className?: string }) {
  return (
    // Small, already sized and always above the fold: nothing to optimize.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo-mark.webp"
      alt=""
      width={96}
      height={96}
      className={cn("size-7.5 object-contain", className)}
    />
  );
}
