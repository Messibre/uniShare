"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAdminAttention, useAdminDemo } from "@/lib/hooks/useAdmin";
import { useUser } from "@/lib/hooks/useAuth";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ErrorState, Notice } from "@/components/shared/States";
import { buttonVariants } from "@/components/ui/button";
import { ROUTES } from "@/lib/utils/constants";
import { cn } from "@/lib/utils";
import { AdminPageSkeleton } from "./skeletons";

const PAGES = [
  { href: ROUTES.ADMIN, label: "Overview", page: "overview" },
  { href: "/admin/disputes", label: "Disputes", page: "disputes" },
  { href: "/admin/money", label: "Money", page: "money" },
] as const;

/**
 * What every admin page sits in: the check that this is an admin, the way
 * between the pages with what waits on each, and the read-only notice.
 */
export function AdminFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const current = PAGES.find((p) => p.href === pathname) ?? PAGES[0];
  const user = useAuthStore((state) => state.user);
  // The saved user can be missing or out of date, so ask before refusing.
  const session = useUser();

  if (user?.role === "ADMIN") {
    return (
      <>
        <AdminNav current={current.href} />
        <DemoNotice />
        {children}
      </>
    );
  }
  if (session.isFetching) return <AdminPageSkeleton page={current.page} />;
  if (session.isError && (session.error as { status?: number }).status !== 401) {
    return (
      <ErrorState
        titleAs="h1"
        title="We couldn't check your account"
        onRetry={() => session.refetch()}
      />
    );
  }
  return user ? <NotAnAdmin /> : <SignedOut path={current.href} />;
}

function Refused({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action: React.ReactNode;
}) {
  return (
    <div className="max-w-xl py-8">
      <h1 className="text-on-surface">{title}</h1>
      <p className="mt-1.5 text-on-surface-variant">{children}</p>
      <div className="mt-6">{action}</div>
    </div>
  );
}

function NotAnAdmin() {
  return (
    <Refused
      title="This page is for admins"
      action={
        <Link href={ROUTES.DASHBOARD} className={cn(buttonVariants({ variant: "ink" }))}>
          Go to your dashboard
        </Link>
      }
    >
      Your account isn&apos;t an admin account. If it should be, ask another admin.
    </Refused>
  );
}

function SignedOut({ path }: { path: string }) {
  return (
    <Refused
      title="Sign in to open the admin pages"
      action={
        <Link
          href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(path)}`}
          className={cn(buttonVariants())}
        >
          Sign in
        </Link>
      }
    >
      Use your admin account. You come back to this page after.
    </Refused>
  );
}

function AdminNav({ current }: { current: string }) {
  const { data } = useAdminAttention();
  const waiting: Record<string, number> = {
    "/admin/disputes": data?.openDisputes ?? 0,
    "/admin/money": (data?.refundsOwed ?? 0) + (data?.payoutsOwed ?? 0),
  };
  return (
    <nav aria-label="Admin" className="mb-6 flex gap-6 border-b border-outline">
      {PAGES.map(({ href, label }) => {
        const active = href === current;
        const n = waiting[href] ?? 0;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-11 items-center gap-2 text-body-sm font-medium hover:text-on-surface hover:no-underline",
              active
                ? "text-on-surface after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-on-surface"
                : "text-on-surface-variant",
            )}
          >
            {label}{" "}
            {n > 0 && (
              <span className="rounded-sm bg-surface-container-highest px-1.5 text-label-sm tabular text-on-surface">
                {n} <span className="sr-only">waiting</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function DemoNotice() {
  if (!useAdminDemo()) return null;
  return (
    <Notice title="Read-only demo" className="mb-6">
      You can open everything here. Changes are turned off, and account numbers are hidden.
    </Notice>
  );
}
