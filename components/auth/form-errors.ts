import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form";
import { ApiError } from "@/lib/api-client";

/** What went wrong with a request, in words that say what to do next. */
export function requestErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return "We couldn't reach UniShare. Check your connection and try again.";
  }
  if (error.status >= 500) {
    return "Something went wrong on our side. Try again in a minute.";
  }
  return error.message;
}

/**
 * Puts a failed request on the form: on the fields the server named, or
 * above the button when it named none that this form shows.
 */
export function showRequestError<T extends FieldValues>(
  { setError, getValues }: Pick<UseFormReturn<T>, "setError" | "getValues">,
  error: unknown,
  message = requestErrorMessage(error),
) {
  const named: Record<string, string[]> =
    (error instanceof ApiError && error.data?.details?.fieldErrors) || {};
  const fields = Object.keys(named).filter((name) => name in getValues());
  if (!fields.length) return setError("root", { message });
  fields.forEach((name, i) =>
    setError(name as FieldPath<T>, { message: named[name][0] }, { shouldFocus: i === 0 }),
  );
}
