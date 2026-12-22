"use client";

import { RouteError } from "@/components/shared/RouteError";
import { ROUTES } from "@/lib/utils/constants";

export default function SettingsError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <RouteError
      {...props}
      title="Your settings didn't load"
      homeHref={ROUTES.DASHBOARD}
      homeLabel="Go to dashboard"
    />
  );
}
