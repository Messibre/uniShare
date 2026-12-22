"use client";

import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { ItemMissing } from "@/components/items/ItemMissing";
import { listingData, listingValues } from "@/components/items/listing-form";
import { ListingForm, ListingFormSkeleton } from "@/components/items/ListingForm";
import { ListingVisibility } from "@/components/items/ListingVisibility";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { buttonVariants } from "@/components/ui/button";
import { ApiError } from "@/lib/api-client";
import { useItem, useUpdateItem } from "@/lib/hooks/useItems";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ROUTES } from "@/lib/utils/constants";

export function EditListing() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const checking = useAuthStore((state) => state.isLoading);
  const { data: item, error, isFetching, refetch } = useItem(id);
  const updateItem = useUpdateItem();

  if (error instanceof ApiError && error.status === 404) return <ItemMissing />;

  const back = { href: ROUTES.ITEM_DETAIL(id), label: "Back to the listing" };
  const header = <PageHeader title="Edit listing" description={item?.name} back={back} />;

  if (!item && error) {
    return (
      <>
        {header}
        <ErrorState
          titleAs="h2"
          title="This listing didn't load"
          onRetry={() => refetch()}
          retrying={isFetching}
        />
      </>
    );
  }
  if (!item || (!user && checking)) {
    return (
      <>
        {header}
        <ListingFormSkeleton />
      </>
    );
  }

  const isOwner = !!user && user.id === item.ownerId;
  if (!isOwner && user?.role !== "ADMIN") {
    return (
      <>
        {header}
        <EmptyState
          className="max-w-2xl"
          title="Only the owner can edit this listing"
          description="If it is yours, sign in with the account that listed it."
          action={
            <Link href={back.href} className={buttonVariants({ variant: "outline" })}>
              See the listing
            </Link>
          }
        />
      </>
    );
  }

  return (
    <>
      {header}
      <ListingForm
        key={item.id}
        values={listingValues(item)}
        submitLabel="Save changes"
        savingLabel="Saving…"
        cancelHref={back.href}
        platform={item.ownerType === "PLATFORM"}
        onSave={async (values) => {
          await updateItem.mutateAsync({ id, data: listingData(values) });
          toast.success("Changes saved");
          router.push(back.href);
        }}
        aside={<ListingVisibility item={item} />}
      />
    </>
  );
}
