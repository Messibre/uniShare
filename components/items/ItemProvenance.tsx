import { Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";

// Generated items fill the catalogue to test database speed. They must
// never pass for real listings.

export const GENERATED_ITEM_IMAGE = "/images/generated-item.svg";

type Provenance = { isSynthetic?: boolean; isDemo?: boolean };

/** Generated items show one light placeholder instead of their random photo. */
export function itemImageUrl(item: Provenance & { imageUrl?: string | null }) {
  return item.isSynthetic ? GENERATED_ITEM_IMAGE : (item.imageUrl ?? undefined);
}

/** "1,000+ items (50 curated)", or a plain count when nothing is generated. */
export function itemTotalLabel({
  total,
  totalCapped,
  curated,
}: {
  total: number;
  totalCapped: boolean;
  curated?: number | null;
}) {
  const count = `${total.toLocaleString("en-US")}${totalCapped ? "+" : ""}`;
  const noun = total === 1 && !totalCapped ? "item" : "items";
  const mixed = curated != null && (totalCapped || curated < total);
  return mixed
    ? `${count} ${noun} (${curated.toLocaleString("en-US")} curated)`
    : `${count} ${noun}`;
}

export function ItemProvenanceTag({ item }: { item: Provenance }) {
  const label = item.isSynthetic ? "Generated" : item.isDemo ? "Demo listing" : null;
  if (!label) return null;
  return (
    <Badge
      variant="outline"
      className="border-outline bg-surface/90 text-label-sm text-on-surface-variant backdrop-blur-sm"
    >
      {label}
    </Badge>
  );
}

export function GeneratedItemNotice({ item }: { item: Provenance }) {
  if (!item.isSynthetic) return null;
  return (
    <div
      role="note"
      className="flex items-start gap-2 rounded-lg border border-outline-variant bg-surface-container-low p-3 text-body-sm text-on-surface-variant"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>This item was generated to test database speed.</p>
    </div>
  );
}
