"use client";

import { useState } from "react";
import Link from "next/link";
import { SafeImage } from "@/components/shared/SafeImage";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { LinkButton } from "@/components/rentals/LinkButton";
import { Button } from "@/components/ui/button";
import type { ItemsPage } from "@/lib/hooks/useItems";
import { formatMoney } from "@/lib/money";
import { listingStatus } from "@/lib/rentals/labels";
import { ROUTES } from "@/lib/utils/constants";

const SHOWN = 6;
const ORDER = ["PUBLISHED", "PAUSED", "WITHDRAWN"];

export function Listings({ items }: { items: ItemsPage["items"] }) {
  const [all, setAll] = useState(false);
  const sorted = items.toSorted(
    (a, b) => ORDER.indexOf(a.listingStatus) - ORDER.indexOf(b.listingStatus),
  );
  const shown = all ? sorted : sorted.slice(0, SHOWN);
  return (
    <>
      <ul className="divide-y divide-outline border-y border-outline">
        {shown.map((item) => {
          const { label, tone } = listingStatus(item.listingStatus);
          return (
            <li key={item.id} className="group relative flex items-center gap-3 py-3">
              <span className="size-13 shrink-0 overflow-hidden rounded-md">
                <SafeImage
                  sizes="56px"
                  src={item.imageUrl}
                  alt=""
                  category={item.category}
                  className="size-full object-cover"
                />
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  href={ROUTES.ITEM_DETAIL(item.id)}
                  className="block truncate text-label-md text-on-surface after:absolute after:inset-0 group-hover:underline"
                >
                  {item.name}
                </Link>
                <p className="flex flex-wrap items-center gap-x-3 text-body-sm text-on-surface-variant">
                  <span className="tabular">{formatMoney(item.pricePerDay)} a day</span>
                  {item.listingStatus !== "PUBLISHED" && (
                    <StatusLabel label={label} tone={tone} className="text-label-sm" />
                  )}
                </p>
              </div>
              <LinkButton href={`${ROUTES.ITEM_DETAIL(item.id)}/edit`} variant="ghost" className="relative z-10">
                    Edit<span className="sr-only"> {item.name}</span>
                  </LinkButton>
            </li>
          );
        })}
      </ul>
      {items.length > SHOWN && !all && (
        <Button variant="outline" className="mt-4" onClick={() => setAll(true)}>
          Show all {items.length}
        </Button>
      )}
    </>
  );
}
