"use client";

import { useRef, useState } from "react";
import { useCreatePlatformItem } from "@/lib/hooks/useAdmin";
import { CampusSelect } from "@/components/items/CampusSelect";
import { FormField } from "@/components/shared/FormField";
import { ImageUpload } from "@/components/shared/ImageUpload";
import { Notice } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { parseMoney } from "@/lib/money";
import { ITEM_CATEGORIES } from "@/lib/utils/constants";
import { failure } from "./words";

const EMPTY = {
  name: "",
  description: "",
  category: "",
  pricePerDay: "",
  deposit: "",
  imageUrl: "",
  campusId: "",
  meetingPoint: "",
};
type Form = typeof EMPTY;
type Errors = Partial<Record<keyof Form, string>>;

const FIELD_ORDER: (keyof Form)[] = [
  "name",
  "category",
  "campusId",
  "meetingPoint",
  "description",
  "pricePerDay",
  "deposit",
];
const AMOUNT = "Use numbers, like 250 or 250.50.";

/** The rules of createItemSchema, in words that say how to fix each field. */
function check(form: Form): Errors {
  const errors: Errors = {};
  const name = form.name.trim().length;
  const place = form.meetingPoint.trim().length;
  const price = parseMoney(form.pricePerDay);
  const deposit = form.deposit ? parseMoney(form.deposit) : 0;
  if (name < 3 || name > 120) errors.name = "Use 3 to 120 letters.";
  if (!form.category) errors.category = "Choose a category.";
  if (!form.campusId) errors.campusId = "Choose the campus where people pick it up.";
  if (place < 3 || place > 120) errors.meetingPoint = "Say where to meet, in 3 to 120 letters.";
  if (form.description.length > 2000) errors.description = "Keep it under 2,000 letters.";
  if (price === null) errors.pricePerDay = AMOUNT;
  else if (price <= 0) errors.pricePerDay = "The price must be more than 0.";
  if (deposit === null) errors.deposit = AMOUNT;
  else if (deposit < 0) errors.deposit = "The deposit can't be less than 0.";
  return errors;
}

/** What the server refused, by field, if it said so. */
function serverErrors(error: unknown): Errors {
  const fields = (error as { data?: { details?: { fieldErrors?: Record<string, string[]> } } })?.data
    ?.details?.fieldErrors;
  if (!fields) return {};
  return Object.fromEntries(
    Object.entries(fields).flatMap(([key, messages]) =>
      key in EMPTY && messages?.[0] ? [[key, messages[0]]] : [],
    ),
  );
}

export function PlatformItemForm({
  readOnly = false,
  onCancel,
  onCreated,
}: {
  readOnly?: boolean;
  onCancel: () => void;
  onCreated: (item: { id: string; name: string }) => void;
}) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState<string | null>(null);
  const create = useCreatePlatformItem();
  const element = useRef<HTMLFormElement>(null);
  const off = readOnly || create.isPending;

  const set = (key: keyof Form) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const show = (next: Errors) => {
    setErrors(next);
    const first = FIELD_ORDER.find((key) => next[key]);
    if (first) element.current?.querySelector<HTMLElement>(`#platform-${first}`)?.focus();
    return first !== undefined || next.imageUrl !== undefined;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFailed(null);
    if (show(check(form))) return;
    try {
      const item = await create.mutateAsync({
        name: form.name.trim(),
        description: form.description,
        category: form.category,
        pricePerDay: parseMoney(form.pricePerDay)!,
        deposit: form.deposit ? parseMoney(form.deposit)! : 0,
        imageUrl: form.imageUrl || undefined,
        campusId: form.campusId,
        meetingPoint: form.meetingPoint,
      });
      onCreated({ id: item.id, name: item.name });
    } catch (error) {
      if (!show(serverErrors(error))) {
        setFailed(failure(error, "The item wasn't saved. Try again."));
      }
    }
  };

  const text = (key: keyof Form) => ({
    value: form[key],
    disabled: off,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(key)(e.target.value),
  });

  return (
    <section aria-labelledby="platform-form-title" className="max-w-xl">
      <h2 id="platform-form-title" className="text-on-surface">
        Add an item for UniShare
      </h2>
      <p className="mt-1 text-body-sm text-on-surface-variant">
        The platform owns it. The admins answer its requests within 24 hours.
      </p>
      <form ref={element} onSubmit={submit} noValidate className="mt-6 space-y-5">
        <FormField id="platform-name" label="Item name" error={errors.name}>
          {(control) => <Input {...control} {...text("name")} required autoComplete="off" />}
        </FormField>

        <FormField id="platform-category" label="Category" error={errors.category}>
          {(control) => (
            <Select
              value={form.category || null}
              onValueChange={(value) => set("category")(value ?? "")}
              disabled={off}
            >
              <SelectTrigger {...control}>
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
        </FormField>

        <FormField id="platform-campusId" label="Pickup campus" error={errors.campusId}>
          {(control) => (
            // CampusSelect takes only an id, so its error is announced, not tied to it.
            <CampusSelect id={control.id} value={form.campusId} onChange={set("campusId")} />
          )}
        </FormField>

        <FormField
          id="platform-meetingPoint"
          label="Meeting point"
          hint="Signed-in users see it, like “Platform desk, main library”."
          error={errors.meetingPoint}
        >
          {(control) => <Input {...control} {...text("meetingPoint")} maxLength={120} required />}
        </FormField>

        <FormField
          id="platform-description"
          label="Description"
          optional
          hint="Its condition, and what comes with it."
          error={errors.description}
        >
          {(control) => <Textarea {...control} {...text("description")} />}
        </FormField>

        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="platform-pricePerDay" label="Price a day, in ETB" error={errors.pricePerDay}>
            {(control) => <Input {...control} {...text("pricePerDay")} inputMode="decimal" required />}
          </FormField>
          <FormField id="platform-deposit" label="Deposit, in ETB" optional error={errors.deposit}>
            {(control) => <Input {...control} {...text("deposit")} inputMode="decimal" />}
          </FormField>
        </div>

        <div role="group" aria-labelledby="platform-photo" className="space-y-1.5">
          <p id="platform-photo" className="text-label-md text-on-surface">
            Photo <span className="font-normal text-on-surface-variant">(optional)</span>
          </p>
          <ImageUpload value={form.imageUrl} onChange={set("imageUrl")} disabled={off} />
          {errors.imageUrl && (
            <p role="alert" className="text-body-sm text-error">
              {errors.imageUrl}
            </p>
          )}
        </div>

        {failed && <Notice tone="error">{failed}</Notice>}
        <div className="flex flex-wrap gap-2 border-t border-outline pt-5">
          <Button type="submit" disabled={off}>
            {create.isPending ? "Saving…" : "List this item"}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={create.isPending}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}
