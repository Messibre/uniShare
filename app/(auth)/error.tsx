"use client";

import { RouteError } from "@/components/shared/RouteError";
import { ROUTES } from "@/lib/utils/constants";

export default function AuthError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <RouteError
      {...props}
      title="This form didn't load"
      homeHref={ROUTES.HOME}
      homeLabel="Go to the home page"
    />
  );
}
