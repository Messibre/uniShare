"use client";

import { useState } from "react";
import { toast } from "sonner";
import { LISTING_MEANING } from "@/components/items/listing-copy";
import { Notice } from "@/components/shared/States";
import { StatusLabel } from "@/components/shared/StatusLabel";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api-client";
import { useUpdateItem, type Item } from "@/lib/hooks/useItems";
import { listingStatus } from "@/lib/rentals/labels";

type Settable = "PUBLISHED" | "PAUSED" | "WITHDRAWN";

const DONE: Record<Settable, string> = {
  PUBLISHED: "Your listing is live again",
  PAUSED: "Listing paused",
  WITHDRAWN: "Listing withdrawn",
};

/**
 * Who can see the listing. Each button acts at once and leaves the form
 * beside it alone, typed text included.
 */
export function ListingVisibility({ item }: { item: Item }) {
  const update = useUpdateItem();
  const [withdrawing, setWithdrawing] = useState(false);
  const status = item.listingStatus;

  const change = async (next: Settable) => {
    try {
      await update.mutateAsync({ id: item.id, data: { listingStatus: next } });
      setWithdrawing(false);
      toast.success(DONE[next]);
    } catch {
      // Shown below, or in the dialog when that is open.
    }
  };
  const target = update.isPending ? update.variables.data.listingStatus : null;
  const problem = update.error && (
    <Notice tone="error" title="Nothing was changed">
      {update.error instanceof ApiError
        ? update.error.message
        : "Check your connection, then try again."}
    </Notice>
  );

  return (
    <section aria-labelledby="visibility" className="mt-10 border-t border-outline pt-6">
      <h2 id="visibility">Who can see it</h2>
      <StatusLabel {...listingStatus(status)} className="mt-3" />
      <p className="mt-1 text-body-sm text-on-surface-variant">{LISTING_MEANING[status]}</p>

      {status !== "REMOVED" && (
        <div className="mt-5 flex flex-col items-start gap-5">
          {status === "PUBLISHED" ? (
            <div>
              <Button variant="outline" disabled={update.isPending} onClick={() => change("PAUSED")}>
                {target === "PAUSED" ? "Pausing…" : "Pause listing"}
              </Button>
              <p className="mt-2 text-body-sm text-on-surface-variant">
                Stops new requests. Until you publish it again you can&apos;t approve a request,
                and nobody can pay for one. Paid rentals go on.
              </p>
            </div>
          ) : (
            <Button
              variant="outline"
              disabled={update.isPending}
              onClick={() => change("PUBLISHED")}
            >
              {target === "PUBLISHED" ? "Publishing…" : "Publish again"}
            </Button>
          )}

          {status !== "WITHDRAWN" && (
            <div>
              <AlertDialog
                open={withdrawing}
                onOpenChange={(open) => {
                  update.reset();
                  setWithdrawing(open);
                }}
              >
                <AlertDialogTrigger
                  render={
                    <Button variant="destructive" disabled={update.isPending}>
                      Withdraw listing
                    </Button>
                  }
                />
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Withdraw “{item.name}”?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Its page closes for everyone but you and the admins. You can publish it again
                      later.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  {problem}
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={update.isPending}>Keep it</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      disabled={update.isPending}
                      onClick={() => change("WITHDRAWN")}
                    >
                      {target === "WITHDRAWN" ? "Withdrawing…" : "Withdraw listing"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <p className="mt-2 text-body-sm text-on-surface-variant">
                Takes the page down. You can&apos;t while a rental is paid or on rent.
              </p>
            </div>
          )}
          {!withdrawing && problem}
        </div>
      )}
    </section>
  );
}
