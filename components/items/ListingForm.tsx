"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch, type Control } from "react-hook-form";
import { CampusSelect } from "@/components/items/CampusSelect";
import { ItemFace } from "@/components/items/ItemCard";
import { listingSchema, readAmount, type ListingValues } from "@/components/items/listing-form";
import { COMMISSION_BASIS_POINTS } from "@/lib/commission";
import { FormField } from "@/components/shared/FormField";
import { ImageUpload } from "@/components/shared/ImageUpload";
import { Notice } from "@/components/shared/States";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api-client";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";
import { addMoney, formatMoney, multiplyMoney, percentOf } from "@/lib/money";
import { ITEM_CATEGORIES } from "@/lib/utils/constants";

const LAYOUT = "gap-x-20 lg:grid lg:grid-cols-[minmax(0,36rem)_17rem]";

/** The one form for a new listing and an existing one. */
export function ListingForm({
  values,
  onSave,
  submitLabel,
  savingLabel,
  submitNote,
  cancelHref,
  platform = false,
  aside,
}: {
  /** What the form starts with. Later changes don't replace typed text. */
  values: ListingValues;
  /** Saves, then leaves for another page. A rejection is shown in the form. */
  onSave: (values: ListingValues) => Promise<void>;
  submitLabel: string;
  savingLabel: string;
  submitNote?: string;
  cancelHref: string;
  /** UniShare's own item: it keeps all of the rent, so there is nothing to work out. */
  platform?: boolean;
  aside?: React.ReactNode;
}) {
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty, isSubmitting, isSubmitSuccessful },
  } = useForm<ListingValues>({ resolver: zodResolver(listingSchema), defaultValues: values });

  // Until the next page replaces this one, the button stays busy.
  const saving = isSubmitting || isSubmitSuccessful;
  // Saving now would leave the photo behind.
  const [uploading, setUploading] = useState(false);
  useUnsavedChanges(isDirty && !saving);

  // Next keeps a page alive after leaving it. A saved form starts over from
  // what the page passes in, so coming back doesn't find it stuck on "Saving".
  const latest = useRef({ values, saved: false });
  useEffect(() => {
    latest.current = { values, saved: isSubmitSuccessful };
  });
  useEffect(
    () => () => {
      if (latest.current.saved) reset(latest.current.values);
    },
    [reset],
  );

  const submit = handleSubmit(async (next) => {
    try {
      await onSave(next);
    } catch (error) {
      const fields: Record<string, string[]> =
        (error instanceof ApiError && error.data?.details?.fieldErrors) || {};
      const known = Object.entries(fields).filter(([name]) => name in listingSchema.shape);
      known.forEach(([name, [message]], i) =>
        setError(name as keyof ListingValues, { message }, { shouldFocus: i === 0 }),
      );
      if (known.length > 0) return;
      setError("root", {
        message:
          error instanceof ApiError && error.status < 500
            ? error.message
            : "Check your connection, then try again. What you typed is still here.",
      });
    }
  });

  return (
    <div className={LAYOUT}>
      <form noValidate onSubmit={submit} className="min-w-0">
        <Group title="The item">
          <FormField label="Name" error={errors.name?.message}>
            {(field) => (
              <Input
                {...field}
                {...register("name")}
                autoComplete="off"
                placeholder="Casio fx-991EX calculator"
              />
            )}
          </FormField>
          <FormField label="Category" error={errors.category?.message}>
            {(props) => (
              <Controller
                name="category"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value || null}
                    onValueChange={(v) => field.onChange(v ?? "")}
                  >
                    <SelectTrigger {...props} ref={field.ref} onBlur={field.onBlur}>
                      <SelectValue placeholder="Choose a category" />
                    </SelectTrigger>
                    <SelectContent>
                      {ITEM_CATEGORIES.map((category) => (
                        <SelectItem key={category} value={category}>
                          {category}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </FormField>
          <FormField
            label="Description"
            optional
            hint="Say what is included, its condition and its size."
            error={errors.description?.message}
          >
            {(field) => <Textarea {...field} {...register("description")} className="min-h-32" />}
          </FormField>
          <div role="group" aria-labelledby="photo-label" className="space-y-1.5">
            <p id="photo-label" className="text-label-md text-on-surface">
              Photo <span className="font-normal text-on-surface-variant">(optional)</span>
            </p>
            <Controller
              name="imageUrl"
              control={control}
              render={({ field }) => (
                <ImageUpload
                  value={field.value}
                  onChange={field.onChange}
                  onUploadingChange={setUploading}
                  disabled={saving}
                />
              )}
            />
            {errors.imageUrl && (
              <p role="alert" className="text-body-sm text-error">
                {errors.imageUrl.message}
              </p>
            )}
          </div>
        </Group>

        <Group title="The price">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField label="Price a day, in ETB" error={errors.pricePerDay?.message}>
              {(field) => (
                <Input
                  {...field}
                  {...register("pricePerDay")}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Such as 250"
                  className="tabular"
                />
              )}
            </FormField>
            <FormField label="Deposit, in ETB" optional error={errors.deposit?.message}>
              {(field) => (
                <Input
                  {...field}
                  {...register("deposit")}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Such as 1000"
                  className="tabular"
                />
              )}
            </FormField>
          </div>
          {!platform && <Earnings control={control} />}
        </Group>

        <Group title="Where you meet">
          <FormField label="Campus" error={errors.campusId?.message}>
            {(props) => (
              <Controller
                name="campusId"
                control={control}
                render={({ field }) => (
                  <CampusSelect
                    {...props}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
            )}
          </FormField>
          <FormField
            label="Meeting point"
            hint="Pick a busy place that is easy to find. Only people who are signed in see it."
            error={errors.meetingPoint?.message}
          >
            {(field) => (
              <Input
                {...field}
                {...register("meetingPoint")}
                autoComplete="off"
                placeholder="Main library entrance, by the stairs"
              />
            )}
          </FormField>
        </Group>

        <div className="border-t border-outline pt-6">
          {errors.root && (
            <Notice tone="error" title="This wasn't saved" className="mb-4">
              {errors.root.message}
            </Notice>
          )}
          {submitNote && <p className="mb-4 text-body-sm text-on-surface-variant">{submitNote}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="lg" disabled={saving || uploading}>
              {saving ? savingLabel : uploading ? "Wait for the photo…" : submitLabel}
            </Button>
            <Link href={cancelHref} className={buttonVariants({ size: "lg", variant: "ghost" })}>
              Cancel
            </Link>
          </div>
        </div>
      </form>

      <aside className="max-lg:mt-12">
        <Preview control={control} />
        {aside}
      </aside>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mb-10 border-t border-outline pt-6">
      <legend className="float-left mb-5 w-full text-h2">{title}</legend>
      <div className="clear-both space-y-5">{children}</div>
    </fieldset>
  );
}

const DAYS = 3;

/** What the owner keeps (F2): the rent less UniShare's share. The deposit isn't theirs. */
function Earnings({ control }: { control: Control<ListingValues> }) {
  const price = readAmount(useWatch({ control, name: "pricePerDay" }));
  // A price near the column's limit has no 3-day total to show.
  const rent = price && price > 0 && price < 1_000_000_000 ? multiplyMoney(price, DAYS) : null;
  const share = rent && percentOf(rent, COMMISSION_BASIS_POINTS);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:gap-4">
      <div aria-hidden="true" className="relative mt-1 flex h-7 w-28 shrink-0">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="flex-1 border-l border-outline last:border-r" />
        ))}
        <span
          className="hold absolute inset-y-1 left-[20%] w-[60%]"
          data-state={rent ? "booked" : "asked"}
        />
      </div>
      <p role="status" className="text-body-sm text-pretty text-on-surface-variant">
        {rent && share ? (
          <>
            <span className="font-semibold text-on-surface">
              Rented for {DAYS} days, you earn {formatMoney(addMoney(rent, -share))}.
            </span>{" "}
            That is {formatMoney(rent)} rent, less UniShare&apos;s 10% ({formatMoney(share)}).
          </>
        ) : (
          `Type a price to see what you earn from ${DAYS} days.`
        )}
      </p>
    </div>
  );
}

/** The listing as Browse will show it, while it is being written. */
function Preview({ control }: { control: Control<ListingValues> }) {
  const [name, category, imageUrl, price, campusId] = useWatch({
    control,
    name: ["name", "category", "imageUrl", "pricePerDay", "campusId"],
  });
  const amount = readAmount(price);
  return (
    <div aria-hidden="true" className="border-t border-outline pt-6 max-lg:hidden">
      <p className="mb-5 text-body-sm text-on-surface-variant">In Browse it looks like this</p>
      <ItemFace
        item={{
          name: name.trim() || "Name",
          category,
          imageUrl,
          campusId,
          pricePerDay: amount && amount > 0 ? amount : null,
        }}
      />
    </div>
  );
}

export function ListingFormSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading the form</span>
      <div aria-hidden="true" className={LAYOUT}>
        <div>
          <div className="border-t border-outline pt-6">
            <Skeleton className="mb-6 h-6 w-28" />
            {["h-11", "h-11", "h-32", "h-11 max-w-36"].map((field, i) => (
              <div key={i} className="mb-5">
                <Skeleton className="mb-2.5 h-4 w-24" />
                <Skeleton className={field} />
              </div>
            ))}
          </div>
          <div className="mt-10 border-t border-outline pt-6">
            <Skeleton className="mb-6 h-6 w-28" />
            <Skeleton className="h-11" />
          </div>
        </div>
        <div className="border-t border-outline pt-6 max-lg:hidden">
          <Skeleton className="mb-5 h-5 w-44" />
          <Skeleton className="aspect-square rounded-xl" />
        </div>
      </div>
    </div>
  );
}
