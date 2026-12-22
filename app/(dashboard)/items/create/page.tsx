"use client";

import { useRouter } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { parseMoney } from "@/lib/money";
import { Loader2 } from "lucide-react";
import { useCreateItem } from "@/lib/hooks/useItems";
import { useAuthStore } from "@/lib/stores/auth-store";
import { CampusSelect } from "@/components/items/CampusSelect";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";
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
import { ImageUpload } from "@/components/shared/ImageUpload";
import { toast } from "sonner";

const AMOUNT_ERROR = "Enter an amount like 15 or 15.50";

const createItemSchema = z.object({
  name: z.string().min(3, "Name must be at least 3 characters"),
  description: z.string().optional(),
  category: z.string().min(1, "Please select a category"),
  campusId: z.string().min(1, "Please select the pickup campus"),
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
});

type CreateItemFormData = z.infer<typeof createItemSchema>;

export default function CreateItemPage() {
  const router = useRouter();
  const createItem = useCreateItem();
  const { user } = useAuthStore();

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting, isDirty, isSubmitSuccessful },
  } = useForm<CreateItemFormData>({
    resolver: zodResolver(createItemSchema),
    defaultValues: {
      name: "",
      description: "",
      category: "",
      campusId: user?.campusId ?? "",
      meetingPoint: "",
      pricePerDay: "",
      deposit: "",
      imageUrl: "",
    },
  });

  useUnsavedChanges(isDirty && !isSubmitSuccessful);

  const onSubmit = async (data: CreateItemFormData) => {
    try {
      await createItem.mutateAsync({
        name: data.name,
        description: data.description,
        category: data.category,
        campusId: data.campusId,
        meetingPoint: data.meetingPoint,
        pricePerDay: parseMoney(data.pricePerDay) as number,
        deposit: data.deposit ? (parseMoney(data.deposit) as number) : 0,
        imageUrl: data.imageUrl || undefined,
      });
      toast.success("Item listed successfully!");
      router.push(ROUTES.DASHBOARD);
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Failed to list item. Please try again.",
      );
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="space-y-2">
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-outline-variant bg-surface-container-low px-3 py-1 text-label-sm font-medium text-on-surface-variant">
          New listing
        </span>
        <h1 className="text-h2 font-semibold text-on-surface">
          List a New Item
        </h1>
        <p className="text-body-md text-on-surface-variant">
          Share your gear with the campus community and start earning.
        </p>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[var(--shadow-level-1)]"
      >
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

        <div className="space-y-1.5">
          <Label htmlFor="category">Category</Label>
          <Controller
            name="category"
            control={control}
            render={({ field }) => (
              <Select onValueChange={field.onChange} value={field.value ?? ""}>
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
          {errors.campusId && (
            <p className="text-label-sm text-error">
              {errors.campusId.message}
            </p>
          )}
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

        <div className="space-y-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            placeholder="Describe the item's condition, included accessories..."
            className="resize-y min-h-[100px]"
            {...register("description")}
          />
        </div>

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

        <Button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-primary-container text-on-primary-container hover:bg-primary-container/90"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Listing...
            </>
          ) : (
            "List Item"
          )}
        </Button>
      </form>
    </div>
  );
}
