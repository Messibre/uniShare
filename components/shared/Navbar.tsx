"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, Settings, User } from "lucide-react";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useLogout } from "@/lib/hooks/useAuth";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ROUTES } from "@/lib/utils/constants";
import { getInitials } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import { LogoMark } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { ThemePicker, ThemeToggle } from "./ThemeToggle";

type NavLink = { href: string; label: string };

export function Navbar() {
  const pathname = usePathname() ?? "";
  const { user, isAuthenticated } = useAuthStore();
  // useLogout leaves the page once the server has cleared the cookies.
  // Navigating here as well would abort that request.
  const { mutate: logout, isPending, isSuccess } = useLogout();
  const signingOut = isPending || isSuccess;
  const [menuOpen, setMenuOpen] = useState(false);
  const signedIn = isAuthenticated && user;

  const links: NavLink[] = [
    { href: ROUTES.ITEMS, label: "Browse" },
    ...(signedIn ? [{ href: ROUTES.DASHBOARD, label: "Dashboard" }] : []),
    ...(signedIn && user.role === "ADMIN" ? [{ href: ROUTES.ADMIN, label: "Admin" }] : []),
  ];
  // Listing or editing an item is not browsing.
  const isCurrent = (href: string) =>
    (pathname === href || pathname.startsWith(`${href}/`)) &&
    !/^\/items\/(create|[^/]+\/edit)$/.test(pathname);
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="w-full border-b border-outline bg-surface">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 lg:px-6">
        <Link
          href={ROUTES.HOME}
          translate="no"
          className="mr-4 flex h-11 items-center gap-2 rounded-md text-[17px] font-semibold tracking-[-0.02em] text-on-surface hover:no-underline"
        >
          <LogoMark />
          UniShare
        </Link>

        <nav aria-label="Main" className="hidden items-center md:flex">
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={isCurrent(href) ? "page" : undefined}
              className={cn(
                "relative flex h-16 items-center px-3 text-body-sm font-medium transition-colors hover:text-on-surface hover:no-underline",
                isCurrent(href)
                  ? "text-on-surface after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:bg-on-surface"
                  : "text-on-surface-variant",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle className="hidden md:inline-flex" />
          {signedIn ? (
            <>
              <NotificationBell />
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Account menu"
                      className="hidden md:inline-flex"
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-8 items-center justify-center rounded-full bg-on-surface text-label-sm font-semibold text-surface"
                      >
                        {getInitials(user.fullName)}
                      </span>
                    </Button>
                  }
                />
                <DropdownMenuContent align="end" className="w-60">
                  <div className="px-2.5 py-2">
                    <p className="truncate text-body-sm font-medium text-on-surface">
                      {user.fullName}
                    </p>
                    <p className="truncate text-label-sm font-normal text-on-surface-variant">
                      {user.email}
                    </p>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    render={
                      <Link href={ROUTES.PROFILE} className="text-on-surface hover:no-underline">
                        <User aria-hidden="true" /> Profile
                      </Link>
                    }
                  />
                  <DropdownMenuItem
                    render={
                      <Link href={ROUTES.SETTINGS} className="text-on-surface hover:no-underline">
                        <Settings aria-hidden="true" /> Settings
                      </Link>
                    }
                  />
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    closeOnClick={false}
                    disabled={signingOut}
                    onClick={() => logout()}
                  >
                    <LogOut aria-hidden="true" />
                    {signingOut ? "Signing out…" : "Sign out"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Button variant="ghost" className="px-3" render={<Link href={ROUTES.LOGIN}>Sign in</Link>} />
              <Button
                variant="ink"
                className="hidden md:inline-flex"
                render={<Link href={ROUTES.REGISTER}>Create account</Link>}
              />
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            className="md:hidden"
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="gap-0 border-l border-outline bg-surface">
          <SheetHeader className="h-16 justify-center border-b border-outline px-5">
            <SheetTitle>{signedIn ? user.fullName : "Menu"}</SheetTitle>
          </SheetHeader>
          <nav aria-label="Menu" className="flex flex-col px-5 py-2">
            {[
              ...links,
              ...(signedIn
                ? [
                    { href: ROUTES.PROFILE, label: "Profile" },
                    { href: ROUTES.SETTINGS, label: "Settings" },
                  ]
                : []),
              { href: "/about", label: "About" },
            ].map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                onClick={closeMenu}
                aria-current={isCurrent(href) ? "page" : undefined}
                className={cn(
                  "flex h-12 items-center border-b border-outline-variant text-body-lg text-on-surface hover:no-underline",
                  isCurrent(href) && "font-semibold",
                )}
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto space-y-3 px-5 pb-6">
            <ThemePicker />
            {signedIn ? (
              <Button
                variant="outline"
                className="w-full"
                disabled={signingOut}
                onClick={() => logout()}
              >
                <LogOut aria-hidden="true" />
                {signingOut ? "Signing out…" : "Sign out"}
              </Button>
            ) : (
              <Button
                className="w-full"
                render={
                  <Link href={ROUTES.REGISTER} onClick={closeMenu}>
                    Create account
                  </Link>
                }
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
