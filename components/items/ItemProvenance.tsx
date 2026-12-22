import { Badge } from "@/components/ui/badge";

// Generated items fill the catalogue to test database speed. They must
// never pass for real listings.

export const GENERATED_ITEM_IMAGE = "/images/generated-item.svg";

type Provenance = { isSynthetic?: boolean; isDemo?: boolean };

/** Generated items show one light placeholder instead of their random photo. */
export function itemImageUrl(item: Provenance & { imageUrl?: string | null }) {
  return item.isSynthetic ? GENERATED_ITEM_IMAGE : (item.imageUrl ?? undefined);
}

const counted = (n: number, capped: boolean) => `${n.toLocaleString("en-US")}${capped ? "+" : ""}`;

/** "12 items", or "50 items and 950+ generated test items" when both are listed. */
export function itemTotalLabel({
  total,
  totalCapped,
  curated,
}: {
  total: number;
  totalCapped: boolean;
  curated?: number | null;
}) {
  const items = (n: number, capped = false) =>
    `${counted(n, capped)} ${n === 1 && !capped ? "item" : "items"}`;
  if (curated == null || (!totalCapped && curated >= total)) return items(total, totalCapped);
  return `${items(curated)} and ${counted(Math.max(0, total - curated), totalCapped)} generated test items`;
}

export function ItemProvenanceTag({ item }: { item: Provenance }) {
  const label = item.isSynthetic ? "Generated" : item.isDemo ? "Demo listing" : null;
  if (!label) return null;
  return (
    <Badge variant="outline" className="border-outline bg-surface text-on-surface-variant">
      {label}
    </Badge>
  );
}

export function GeneratedItemNotice({ item }: { item: Provenance }) {
  if (!item.isSynthetic) return null;
  return (
    <p
      role="note"
      className="mb-6 rounded-lg border border-outline bg-surface-container-low px-4 py-3 text-body-sm text-on-surface"
    >
      This item was generated to test database speed. There is no real one to rent.
    </p>
  );
}
