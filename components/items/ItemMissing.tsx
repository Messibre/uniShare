import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { ROUTES } from "@/lib/utils/constants";

/** A listing that never was, or that its owner or an admin took down. */
export function ItemMissing() {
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
      <PageHeader
        title="This item isn't listed"
        description="The owner may have taken it down, or the link may have a mistake in it."
      />
      <Link href={ROUTES.ITEMS} className={buttonVariants()}>
        Browse gear
      </Link>
    </>
  );
}
