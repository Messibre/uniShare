import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";

/** An address with nothing behind it: what happened and one way on. */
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
      <PageHeader title={title} description={description} />
      <Link href={href} className={buttonVariants()}>
        {action}
      </Link>
    </>
  );
}
