import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A link drawn as a button. It stays a link to screen readers, which `Button` with `render` doesn't. */
export function LinkButton({
  href,
  variant,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
} & Parameters<typeof buttonVariants>[0]) {
  const classes = cn(buttonVariants({ variant }), className);
  return href.startsWith("tel:") ? (
    <a href={href} className={classes}>
      {children}
    </a>
  ) : (
    <Link href={href} className={classes}>
      {children}
    </Link>
  );
}
