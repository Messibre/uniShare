"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { emptyListing, listingData } from "@/components/items/listing-form";
import { ListingForm, ListingFormSkeleton } from "@/components/items/ListingForm";
import { EmptyState } from "@/components/shared/States";
import { buttonVariants } from "@/components/ui/button";
import { useCreateItem } from "@/lib/hooks/useItems";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ROUTES } from "@/lib/utils/constants";

export function CreateListing() {
  const router = useRouter();
  const createItem = useCreateItem();
  const { user, isLoading } = useAuthStore();

  if (!user && isLoading) return <ListingFormSkeleton />;

  if (!user) {
    return (
      <EmptyState
        className="max-w-2xl"
        title="Sign in to list an item"
        description="Your session ended. Sign in and you come back here."
        action={
          <Link
            href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.CREATE_ITEM)}`}
            className={buttonVariants()}
          >
            Sign in
          </Link>
        }
      />
    );
  }

  // V1: the server refuses a listing from an unverified account, so say that
  // before someone fills in the form.
  if (!user.isIdVerified) {
    return (
      <EmptyState
        className="max-w-2xl"
        title="Verify your account first"
        description="Only verified accounts can list items. Your profile shows how to get verified. You do it once, then come back here."
        action={
          <Link href={ROUTES.PROFILE} className={buttonVariants()}>
            Get verified
          </Link>
        }
      />
    );
  }

  return (
    <ListingForm
      values={emptyListing(user.campusId)}
      submitLabel="Publish listing"
      savingLabel="Publishing…"
      submitNote="It goes live at once. You say yes or no to each request."
      cancelHref={ROUTES.DASHBOARD}
      onSave={async (values) => {
        const { imageUrl, ...data } = listingData(values);
        const item = await createItem.mutateAsync({ ...data, imageUrl: imageUrl ?? undefined });
        toast.success("Your listing is live", { description: "People can find it in Browse now." });
        router.push(ROUTES.ITEM_DETAIL(item.id));
      }}
    />
  );
}
