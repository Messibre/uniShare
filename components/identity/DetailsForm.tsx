"use client";

import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { showRequestError } from "@/components/auth/form-errors";
import { CampusSelect } from "@/components/items/CampusSelect";
import { FormField } from "@/components/shared/FormField";
import { Input } from "@/components/ui/input";
import { useUpdateProfile } from "@/lib/hooks/useAuth";
import { normalizeEthiopianPhone, PHONE_ERROR } from "@/lib/validations";
import { accountErrorMessage } from "./account-errors";
import { FormFooter } from "./FormFooter";

const schema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name"),
  phone: z
    .string()
    .refine((value) => !value.trim() || normalizeEthiopianPhone(value), PHONE_ERROR),
  campusId: z.string(),
});
type Details = z.infer<typeof schema>;

export function DetailsForm({
  user,
}: {
  user: { fullName: string; phone?: string | null; campusId?: string | null };
}) {
  const update = useUpdateProfile();
  const form = useForm<Details>({
    resolver: zodResolver(schema),
    // Follows the account, so it fills when the account loads after the page.
    values: {
      fullName: user.fullName,
      phone: user.phone ?? "",
      campusId: user.campusId ?? "",
    },
  });
  const { errors, isDirty } = form.formState;

  const save = form.handleSubmit(async (data) => {
    try {
      await update.mutateAsync({ ...data, campusId: data.campusId || null });
    } catch (error) {
      showRequestError(form, error, accountErrorMessage(error));
    }
  });

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <FormField label="Full name" error={errors.fullName?.message}>
        {(control) => <Input {...control} {...form.register("fullName")} autoComplete="name" />}
      </FormField>
      <FormField
        label="Phone number"
        optional
        hint="The other person sees it only once a rental is paid."
        error={errors.phone?.message}
      >
        {(control) => (
          <Input
            {...control}
            {...form.register("phone")}
            type="tel"
            autoComplete="tel"
            placeholder="0911223344"
          />
        )}
      </FormField>
      <FormField label="Campus" optional error={errors.campusId?.message}>
        {(control) => (
          <Controller
            control={form.control}
            name="campusId"
            render={({ field }) => (
              <CampusSelect
                {...control}
                value={field.value}
                onChange={field.onChange}
                allLabel="No campus"
                className="w-full"
              />
            )}
          />
        )}
      </FormField>
      <FormFooter
        label="Save details"
        busy="Saving…"
        pending={update.isPending}
        saved={update.isSuccess && !isDirty && "Saved"}
        error={errors.root?.message}
      />
    </form>
  );
}
