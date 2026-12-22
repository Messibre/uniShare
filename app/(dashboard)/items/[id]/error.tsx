"use client";

import { RouteError } from "@/components/shared/RouteError";
import { ROUTES } from "@/lib/utils/constants";

export default function ItemError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <RouteError
      {...props}
      title="This item didn't load"
      homeHref={ROUTES.ITEMS}
      homeLabel="Browse gear"
    />
  );
}
