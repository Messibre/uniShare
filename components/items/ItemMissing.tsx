import { Missing } from "@/components/shared/Missing";
import { ROUTES } from "@/lib/utils/constants";

/** A listing that never was, or that its owner or an admin took down. */
export const ItemMissing = () => (
  <Missing
    title="This item isn't listed"
    description="The owner may have taken it down, or the link may have a mistake in it."
    href={ROUTES.ITEMS}
    action="Browse gear"
  />
);
