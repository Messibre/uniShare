import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/lib/api-client";

interface InitializePaymentResponse {
  checkout_url: string;
  payment_id: string;
  tx_ref: string;
}

/** Why a checkout could not start, in the terms the UI explains it. */
export type PayFailure =
  | { kind: "not_verified" }
  | { kind: "contact_invalid"; message: string }
  | { kind: "offline" }
  | { kind: "other"; message: string };

function toPayFailure(error: Error): PayFailure {
  // fetch rejects with a TypeError only when the request never got a response.
  if (!(error instanceof ApiError)) return { kind: "offline" };
  const code = error.data?.code;
  if (code === "ID_NOT_VERIFIED") return { kind: "not_verified" };
  if (code === "CONTACT_INVALID") {
    return { kind: "contact_invalid", message: error.message };
  }
  return { kind: "other", message: error.message };
}

/**
 * Starts a Chapa checkout for a rental and sends the browser to the hosted
 * payment page in the same tab. Chapa redirects back through
 * /api/v1/payments/callback.
 */
export function usePayNow() {
  const initialize = useInitializePayment();
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  // A second click can land before React re-renders the disabled button.
  const started = useRef(false);

  // Back from Chapa restores this page from the back-forward cache with the
  // button still disabled.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      started.current = false;
      setCheckoutUrl(null);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const payNow = async (rentalId: string) => {
    if (started.current) return;
    started.current = true;
    try {
      const { checkout_url } = await initialize.mutateAsync(rentalId);
      setCheckoutUrl(checkout_url);
      // A same-tab navigation is never popup-blocked, in an iframe or not.
      window.location.assign(checkout_url);
    } catch {
      started.current = false;
    }
  };

  return {
    payNow,
    isPaying: initialize.isPending || checkoutUrl !== null,
    checkoutUrl,
    failure: initialize.error ? toPayFailure(initialize.error) : null,
  };
}

export function useInitializePayment() {
  return useMutation({
    mutationFn: async (rentalId: string) => {
      const response = await apiClient<InitializePaymentResponse>(
        "/payments/initialize",
        {
          method: "POST",
          body: { rentalId },
        },
      );
      return response;
    },
  });
}
