"use client";

import { RouteError } from "@/components/shared/RouteError";
import { ROUTES } from "@/lib/utils/constants";

export default function CreateItemError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <RouteError
      {...props}
      title="The listing form didn't load"
      homeHref={ROUTES.DASHBOARD}
      homeLabel="Go to dashboard"
    />
  );
}
