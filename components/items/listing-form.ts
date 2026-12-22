import { z } from "zod";
import type { CreateItemData, Item } from "@/lib/hooks/useItems";
import { parseMoney } from "@/lib/money";

const THOUSANDS = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;

/** An amount as people type it: "250", "250.50" or "4,000". */
export function readAmount(text: string): number | null {
  const trimmed = text.trim();
  return parseMoney(THOUSANDS.test(trimmed) ? trimmed.replaceAll(",", "") : trimmed);
}

// The same limits as createItemSchema in lib/validations.ts.
export const listingSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Use at least 3 characters for the name")
    .max(120, "Keep the name under 120 characters"),
  category: z.string().min(1, "Choose a category"),
  description: z.string().trim().max(2000, "Keep the description under 2,000 characters"),
  imageUrl: z.string(),
  pricePerDay: z
    .string()
    .refine((text) => (readAmount(text) ?? 0) > 0, "Enter a price above 0, like 250 or 250.50"),
  deposit: z
    .string()
    .refine(
      (text) => !text.trim() || (readAmount(text) ?? -1) >= 0,
      "Enter an amount like 1000 or 1000.50, or leave it empty",
    ),
  campusId: z.string().min(1, "Choose the campus where you hand it over"),
  meetingPoint: z
    .string()
    .trim()
    .min(3, "Say where to meet, like “Main library entrance”")
    .max(120, "Keep the meeting point under 120 characters"),
});

export type ListingValues = z.infer<typeof listingSchema>;

export function emptyListing(campusId?: string | null): ListingValues {
  return {
    name: "",
    category: "",
    description: "",
    imageUrl: "",
    pricePerDay: "",
    deposit: "",
    campusId: campusId ?? "",
    meetingPoint: "",
  };
}

export function listingValues(item: Item): ListingValues {
  return {
    name: item.name,
    category: item.category,
    description: item.description ?? "",
    imageUrl: item.imageUrl ?? "",
    pricePerDay: String(item.pricePerDay),
    deposit: item.deposit ? String(item.deposit) : "",
    campusId: item.campusId ?? "",
    meetingPoint: item.meetingPoint ?? "",
  };
}

/** Valid form values as the API takes them. "" means no photo or no deposit. */
export function listingData(values: ListingValues): Omit<CreateItemData, "imageUrl"> & {
  imageUrl: string | null;
} {
  return {
    name: values.name,
    category: values.category,
    description: values.description,
    imageUrl: values.imageUrl || null,
    pricePerDay: readAmount(values.pricePerDay) ?? 0,
    deposit: readAmount(values.deposit) ?? 0,
    campusId: values.campusId,
    meetingPoint: values.meetingPoint,
  };
}
