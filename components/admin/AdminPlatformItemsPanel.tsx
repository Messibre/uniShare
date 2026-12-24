"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  useAdminDeleteItem,
  useAdminPlatformItems,
  type AdminPlatformItem,
} from "@/lib/hooks/useAdmin";
import { itemImageUrl, ItemProvenanceTag } from "@/components/items/ItemProvenance";
import { SafeImage } from "@/components/shared/SafeImage";
import { Notice } from "@/components/shared/States";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { Button, buttonVariants } from "@/components/ui/button";
import { campusName } from "@/lib/campuses";
import { formatMoney } from "@/lib/money";
import { listingStatus } from "@/lib/rentals/labels";
import { cn } from "@/lib/utils";
import { AdminList, ListToolbar, OptionSelect, SearchBox, useListState } from "./AdminListControls";
import { AdminCell, AdminRow, AdminTable } from "./AdminTable";
import { ConfirmDialog, type Confirmation } from "./ConfirmDialog";
import { listPanel, useAdminParams } from "./params";
import { PlatformItemForm } from "./PlatformItemForm";
import { count } from "./words";

// Only createdAt: the server pages 500k platform items by that index.
const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
];
const COLUMNS = [
  { label: "Item", className: "md:w-[38%]" },
  { label: "Campus", className: "md:max-lg:hidden" },
  { label: "Price" },
  { label: "Listing" },
  { label: "Actions", className: "text-right" },
];

export function AdminPlatformItemsPanel({ readOnly = false }: { readOnly?: boolean }) {
  const { get, set } = useAdminParams();
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null);

  if (get("add")) {
    return (
      <PlatformItemForm
        readOnly={readOnly}
        onCancel={() => set({ add: null })}
        onCreated={(item) => {
          setAdded(item);
          set({ add: null, q: null, sort: null, pages: null });
          listPanel()?.focus();
        }}
      />
    );
  }
  return (
    <>
      {added && (
        <Notice
          tone="success"
          title={`${added.name} is listed`}
          className="mb-5"
          action={
            <Link href={`/items/${added.id}`} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
              Open listing
            </Link>
          }
        >
          Verified users can ask to rent it now. Their requests come to the admins.
        </Notice>
      )}
      <PlatformItems readOnly={readOnly} onAdd={() => set({ add: "1" }, "push")} />
    </>
  );
}

function PlatformItems({ readOnly, onAdd }: { readOnly: boolean; onAdd: () => void }) {
  const list = useListState(SORTS);
  const query = useAdminPlatformItems({ search: list.q || undefined, sort: list.sort });
  const remove = useAdminDeleteItem();
  const [removing, setRemoving] = useState<AdminPlatformItem | null>(null);

  const confirmation = (item: AdminPlatformItem): Confirmation => ({
    title: `Remove ${item.name}?`,
    description: "The listing leaves the site and takes no new requests. It can't be put back.",
    children: item.openRentals ? (
      <Notice tone="warning" title={`${count(item.openRentals, "rental")} of this item still open`}>
        Removing the listing doesn&apos;t cancel it. Handover, return and refund go on as usual.
      </Notice>
    ) : null,
    confirm: "Remove item",
    saving: "Removing…",
    destructive: true,
    onConfirm: async () => {
      await remove.mutateAsync(item.id);
      toast.success(`${item.name} is removed`);
    },
  });

  const addButton = (
    <Button onClick={onAdd} disabled={readOnly}>
      <Plus aria-hidden="true" />
      Add item
    </Button>
  );

  return (
    <>
      <ListToolbar>
        <SearchBox
          value={list.q}
          onChange={list.setQ}
          label="Search UniShare's items"
          placeholder="Item name"
        />
        <OptionSelect label="Sort items" value={list.sort} onChange={list.setSort} options={SORTS} />
        {addButton}
      </ListToolbar>

      <AdminList
        query={query}
        noun={["item", "items"]}
        empty={{
          title: "UniShare lists nothing yet",
          description: "Items you add here belong to the platform. Admins answer their requests.",
        }}
        filtered={!!list.q}
        onClear={list.clear}
      >
        {(items) => (
          <AdminTable caption="Items UniShare lists" columns={COLUMNS}>
            {items.map((item) => (
              <AdminRow key={item.id}>
                <AdminCell header className="min-w-0">
                  <div className="flex items-center gap-3">
                    <span className="size-12 shrink-0 overflow-hidden rounded-md border border-outline">
                      <SafeImage
                        sizes="56px"
                        src={itemImageUrl(item)}
                        alt=""
                        category={item.category}
                        className="size-full object-cover"
                      />
                    </span>
                    <span className="min-w-0">
                      <Link
                        href={`/items/${item.id}`}
                        className="inline-block py-0.5 font-medium break-words text-on-surface underline decoration-outline underline-offset-4 hover:decoration-current"
                      >
                        {item.name}
                      </Link>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-on-surface-variant">
                        {item.category}
                        <ItemProvenanceTag item={item} />
                      </span>
                    </span>
                  </div>
                </AdminCell>
                <AdminCell className="text-on-surface-variant md:max-lg:hidden">
                  {campusName(item.campusId) ?? "No campus"}
                </AdminCell>
                <AdminCell className="text-on-surface-variant">
                  <span className="font-medium tabular text-on-surface">
                    {formatMoney(item.pricePerDay)}
                  </span>{" "}
                  a day
                  <span className="md:block max-md:before:content-[',_']">
                    {item.deposit ? `${formatMoney(item.deposit)} deposit` : "no deposit"}
                  </span>
                </AdminCell>
                <AdminCell>
                  <StatusLabel {...listingStatus(item.listingStatus)} />
                </AdminCell>
                <AdminCell>
                  {item.listingStatus !== "REMOVED" && (
                    <div className="flex gap-2 max-md:pt-1 md:justify-end">
                      {readOnly ? (
                        <Button size="sm" variant="outline" disabled aria-label={`Edit ${item.name}`}>
                          Edit
                        </Button>
                      ) : (
                        <Link
                          href={`/items/${item.id}/edit`}
                          aria-label={`Edit ${item.name}`}
                          className={cn(buttonVariants({ size: "sm", variant: "outline" }))}
                        >
                          Edit
                        </Link>
                      )}
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={readOnly}
                        aria-label={`Remove ${item.name}`}
                        onClick={() => setRemoving(item)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </AdminCell>
              </AdminRow>
            ))}
          </AdminTable>
        )}
      </AdminList>

      <ConfirmDialog subject={removing} onClose={() => setRemoving(null)} focusAfter={listPanel}>
        {confirmation}
      </ConfirmDialog>
    </>
  );
}
