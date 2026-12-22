import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** The top of every app page: where you came from, what this is, the main action. */
export function PageHeader({
  title,
  description,
  back,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-8">
      {back && (
        <Link
          href={back.href}
          className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-sm px-1 text-body-sm text-on-surface-variant hover:text-on-surface hover:no-underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-balance break-words text-on-surface">{title}</h1>
          {description && (
            <p className="mt-1.5 max-w-[60ch] text-pretty text-on-surface-variant">
              {description}
            </p>
          )}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}
