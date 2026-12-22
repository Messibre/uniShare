import Link from "next/link";
import { ROUTES } from "@/lib/utils/constants";
import { SUPPORT_EMAIL } from "@/lib/site";
import { LogoMark } from "./Logo";

const LINKS = [
  { href: ROUTES.ITEMS, label: "Browse" },
  { href: "/about", label: "About" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: `mailto:${SUPPORT_EMAIL}`, label: "Contact" },
];

export function Footer() {
  return (
    <footer className="mt-auto w-full border-t border-outline bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-x-8 gap-y-3 px-4 py-6 text-body-sm sm:flex-row sm:items-center sm:justify-between lg:px-6">
        <p className="flex items-center gap-2.5 text-body-sm text-on-surface-variant">
          <LogoMark className="size-5 rounded-sm" />
          <span>UniShare. Campus gear in Addis Ababa.</span>
        </p>
        <nav aria-label="Footer" className="-mx-2 flex flex-wrap">
          {LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex h-11 items-center px-2 text-on-surface-variant hover:text-on-surface sm:px-3"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
