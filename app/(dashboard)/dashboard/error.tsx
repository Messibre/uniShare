"use client";

import { RouteError } from "@/components/shared/RouteError";
import { ROUTES } from "@/lib/utils/constants";

export default function DashboardError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <RouteError
      {...props}
      title="Your dashboard didn't load"
      homeHref={ROUTES.ITEMS}
      homeLabel="Browse gear"
    />
  );
}
