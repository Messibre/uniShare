import { requestErrorMessage } from "@/components/auth/form-errors";
import { ApiError } from "@/lib/api-client";

/**
 * Account requests don't renew a session that ran out while the page was
 * open; loading the page again does.
 */
export function accountErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    return "Your session ran out. Reload the page, then try again.";
  }
  return requestErrorMessage(error);
}
