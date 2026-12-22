import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";

/** An address with nothing behind it: an empty line of days and one way on. */
export function Missing({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description: string;
  href: string;
  action: string;
}) {
  return (
    <>
      <div aria-hidden="true" className="mt-10 mb-8 flex h-10 max-w-md border-b border-outline">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="relative flex-1 border-l border-outline last:border-r">
            {i === 2 && (
              <span className="hold absolute inset-y-1.5 left-0 w-[300%]" data-state="closed" />
            )}
          </span>
        ))}
      </div>
      <PageHeader title={title} description={description} />
      <Link href={href} className={buttonVariants()}>
        {action}
      </Link>
    </>
  );
}
