"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { parseMoney } from "@/lib/money";
import { Loader2 } from "lucide-react";
import { useItem, useUpdateItem } from "@/lib/hooks/useItems";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";
import { CampusSelect } from "@/components/items/CampusSelect";
import { ITEM_CATEGORIES } from "@/lib/utils/constants";
import { ROUTES } from "@/lib/utils/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ImageUpload } from "@/components/shared/ImageUpload";
import { toast } from "sonner";

const AMOUNT_ERROR = "Enter an amount like 15 or 15.50";

const editItemSchema = z.object({
  name: z.string().min(3, "Name must be at least 3 characters"),
  description: z.string().optional(),
  category: z.string().min(1, "Please select a category"),
  campusId: z.string(),
  meetingPoint: z
    .string()
    .trim()
    .min(3, "Say where to meet, like \"Main library entrance\"")
    .max(120, "Keep the meeting point under 120 characters"),
  pricePerDay: z
    .string()
    .min(1, "Price is required")
    .refine((v) => parseMoney(v) !== null, AMOUNT_ERROR),
  deposit: z
    .string()
    .optional()
    .refine((v) => !v || parseMoney(v) !== null, AMOUNT_ERROR),
  imageUrl: z.string().optional(),
  status: z.string(),
  listingStatus: z.string(),
});

// What an owner can set. REMOVED is an admin's call; RENTED is the rentals'.
const LISTING_OPTIONS = [
  { value: "PUBLISHED", label: "Published" },
  { value: "PAUSED", label: "Paused (hidden, no new requests)" },
  { value: "WITHDRAWN", label: "Withdrawn" },
];
const AVAILABILITY_OPTIONS = [
  { value: "AVAILABLE", label: "Available" },
  { value: "MAINTENANCE", label: "Maintenance" },
];

type EditItemFormData = z.infer<typeof editItemSchema>;

export default function EditItemPage() {
  const router = useRouter();
  const id = useParams<{ id: string }>()?.id ?? "";
  const { data: item, isLoading } = useItem(id);
  const updateItem = useUpdateItem();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isDirty },
  } = useForm<EditItemFormData>({
    resolver: zodResolver(editItemSchema),
    defaultValues: {
      name: "",
      description: "",
      category: "",
      campusId: "",
      meetingPoint: "",
      pricePerDay: "",
      deposit: "",
      imageUrl: "",
      status: "AVAILABLE",
      listingStatus: "PUBLISHED",
    },
  });

  useUnsavedChanges(isDirty && !isSubmitting);

  // Populate form when item loads
  useEffect(() => {
    if (item) {
      setValue("name", item.name);
      setValue("description", item.description || "");
      setValue("category", item.category);
      setValue("campusId", item.campusId ?? "");
      setValue("meetingPoint", item.meetingPoint ?? "");
      setValue("pricePerDay", String(item.pricePerDay));
      setValue("deposit", item.deposit ? String(item.deposit) : "");
      setValue("imageUrl", item.imageUrl || "");
      setValue("status", item.status);
      setValue("listingStatus", item.listingStatus);
    }
  }, [item, setValue]);

  const onSubmit = async (data: EditItemFormData) => {
    setIsSubmitting(true);
    try {
      await updateItem.mutateAsync({
        id,
        data: {
          name: data.name,
          description: data.description,
          category: data.category,
          campusId: data.campusId || undefined,
          meetingPoint: data.meetingPoint,
          pricePerDay: parseMoney(data.pricePerDay) as number,
          deposit: data.deposit ? (parseMoney(data.deposit) as number) : 0,
          imageUrl: data.imageUrl || undefined,
          // Sent only when changed: a status change is refused while a
          // rental is confirmed or active.
          status:
            data.status !== item?.status
              ? (data.status as "AVAILABLE" | "MAINTENANCE")
              : undefined,
          listingStatus:
            data.listingStatus !== item?.listingStatus
              ? (data.listingStatus as "PUBLISHED" | "PAUSED" | "WITHDRAWN")
              : undefined,
        },
      });
      toast.success("Item updated successfully!");
      router.push(`/items/${id}`);
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Failed to update item. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="space-y-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="text-center py-12">
        <h2 className="text-h2 font-h2 text-on-surface">Item not found</h2>
        <p className="text-body-md text-on-surface-variant">
          The item you're trying to edit doesn't exist.
        </p>
        <Link
          href={ROUTES.ITEMS}
          className="text-primary hover:underline mt-4 inline-block"
        >
          ← Back to Browse
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="space-y-2">
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-outline-variant bg-surface-container-low px-3 py-1 text-label-sm font-medium text-on-surface-variant">
          Edit listing
        </span>
        <h1 className="text-h2 font-semibold text-on-surface">Edit Item</h1>
        <p className="text-body-md text-on-surface-variant">
          Update your listing details.
        </p>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[var(--shadow-level-1)]"
      >
        {/* Name */}
        <div className="space-y-1.5">
          <Label htmlFor="name">Item Name</Label>
          <Input
            id="name"
            placeholder="e.g., Sony A7III Camera"
            {...register("name")}
          />
          {errors.name && (
            <p className="text-label-sm text-error">{errors.name.message}</p>
          )}
        </div>

        {/* Category */}
        <div className="space-y-1.5">
          <Label htmlFor="category">Category</Label>
          <Controller
            name="category"
            control={control}
            render={({ field }) => (
              <Select onValueChange={field.onChange} value={field.value || ""}>
                <SelectTrigger id="category">
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  {ITEM_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {errors.category && (
            <p className="text-label-sm text-error">
              {errors.category.message}
            </p>
          )}
        </div>

        {/* Listing */}
        <div className="space-y-1.5">
          <Label htmlFor="listingStatus">Listing</Label>
          {item.listingStatus === "REMOVED" ? (
            <p className="text-body-sm text-on-surface-variant">
              An admin removed this listing.
            </p>
          ) : (
            <Controller
              name="listingStatus"
              control={control}
              render={({ field }) => (
                <Select
                  items={LISTING_OPTIONS}
                  onValueChange={field.onChange}
                  value={field.value || null}
                >
                  <SelectTrigger id="listingStatus">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LISTING_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          )}
        </div>

        {/* Availability: RENTED is set by rentals, so it is shown, not chosen */}
        {(item.status === "AVAILABLE" || item.status === "MAINTENANCE") && (
          <div className="space-y-1.5">
            <Label htmlFor="status">Availability</Label>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <Select
                  items={AVAILABILITY_OPTIONS}
                  onValueChange={field.onChange}
                  value={field.value || null}
                >
                  <SelectTrigger id="status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AVAILABILITY_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
        )}

        {/* Campus */}
        <div className="space-y-1.5">
          <Label htmlFor="campusId">Pickup campus</Label>
          <Controller
            name="campusId"
            control={control}
            render={({ field }) => (
              <CampusSelect
                id="campusId"
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="meetingPoint">Meeting point</Label>
          <Input
            id="meetingPoint"
            placeholder="e.g., Main library entrance"
            maxLength={120}
            {...register("meetingPoint")}
          />
          {errors.meetingPoint && (
            <p className="text-label-sm text-error">
              {errors.meetingPoint.message}
            </p>
          )}
        </div>

        {/* Description */}
        <div className="space-y-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            placeholder="Describe the item's condition, included accessories..."
            className="resize-y min-h-[100px]"
            {...register("description")}
          />
        </div>

        {/* Price & Deposit */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="pricePerDay">Price per Day (ETB)</Label>
            <Input
              id="pricePerDay"
              type="number"
              step="0.50"
              placeholder="15.00"
              {...register("pricePerDay")}
            />
            {errors.pricePerDay && (
              <p className="text-label-sm text-error">
                {errors.pricePerDay.message}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deposit">Deposit (ETB)</Label>
            <Input
              id="deposit"
              type="number"
              step="5"
              placeholder="50.00"
              {...register("deposit")}
            />
            {errors.deposit && (
              <p className="text-label-sm text-error">
                {errors.deposit.message}
              </p>
            )}
          </div>
        </div>

        {/* Photo */}
        <div className="space-y-1.5">
          <Label>Photo</Label>
          <Controller
            name="imageUrl"
            control={control}
            render={({ field }) => (
              <ImageUpload
                value={field.value}
                onChange={field.onChange}
                disabled={isSubmitting}
              />
            )}
          />
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <Button
            type="submit"
            disabled={isSubmitting}
            className="flex-1 bg-primary-container text-on-primary-container hover:bg-primary-container/90"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              "Save Changes"
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => router.back()}
            className="border-outline text-on-surface hover:bg-surface-container"
          >
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
