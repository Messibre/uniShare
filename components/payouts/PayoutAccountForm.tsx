"use client";

import { useState } from "react";
import { requestErrorMessage } from "@/components/auth/form-errors";
import { FormFooter } from "@/components/identity/FormFooter";
import { FormField } from "@/components/shared/FormField";
import { ErrorState, Notice } from "@/components/shared/States";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { usePayoutAccount, useSavePayoutAccount } from "@/lib/hooks/usePayouts";
import {
  PAYOUT_METHOD_LABELS,
  PAYOUT_METHODS,
  payoutAccountSchema,
  type PayoutAccountInput,
} from "@/lib/settlement/account";
import { focusFirstError } from "@/lib/utils/focus";

type Errors = Partial<Record<keyof PayoutAccountInput, string>>;

const EMPTY: PayoutAccountInput = {
  method: "TELEBIRR",
  accountName: "",
  accountNumber: "",
  bankName: "",
};

/** Where the user is paid as an owner (F7). Needed before their first payout. */
export function PayoutAccountForm() {
  const { data: account, isPending, isError, refetch, isFetching } = usePayoutAccount();
  const save = useSavePayoutAccount();
  // What was typed since the last save, over the saved account.
  const [edits, setEdits] = useState<Partial<PayoutAccountInput>>({});
  const [errors, setErrors] = useState<Errors>({});
  const form: PayoutAccountInput = {
    ...EMPTY,
    ...account,
    bankName: account?.bankName ?? "",
    ...edits,
  };

  if (isPending) {
    return (
      <div role="status" aria-label="Loading payout account" className="min-h-117 space-y-5">
        <Skeleton className="h-33 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  // An empty form here would look as if no account were saved.
  if (isError) {
    return (
      <ErrorState
        title="Your payout account didn't load"
        onRetry={() => void refetch()}
        retrying={isFetching}
      />
    );
  }

  const set = (field: keyof PayoutAccountInput) => (value: string) => {
    setEdits((e) => ({ ...e, [field]: value }));
    if (save.isSuccess || save.isError) save.reset();
  };
  const bank = form.method === "BANK";

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = { ...form, bankName: bank ? form.bankName : undefined };
    const parsed = payoutAccountSchema.safeParse(data);
    if (!parsed.success) {
      const fields = parsed.error.flatten().fieldErrors;
      setErrors(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v?.[0]])) as Errors);
      focusFirstError(event.currentTarget);
      return;
    }
    setErrors({});
    save.mutate(data, { onSuccess: () => setEdits({}) });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {!account && (
        <Notice>Add an account before your first payout. Without one we can&apos;t pay you.</Notice>
      )}
      <fieldset disabled={save.isPending}>
        <legend className="mb-1.5 text-label-md text-on-surface">How we pay you</legend>
        <div className="divide-y divide-outline rounded-md border border-input bg-surface-container-lowest">
          {PAYOUT_METHODS.map((method) => (
            <label
              key={method}
              className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-body-sm text-on-surface first:rounded-t-md last:rounded-b-md has-checked:bg-surface-container has-checked:font-medium"
            >
              <input
                type="radio"
                name="payout-method"
                value={method}
                checked={form.method === method}
                onChange={() => {
                  setErrors({});
                  set("method")(method);
                }}
              />
              {PAYOUT_METHOD_LABELS[method]}
            </label>
          ))}
        </div>
      </fieldset>
      <FormField label="Name on the account" error={errors.accountName}>
        {(control) => (
          <Input
            {...control}
            value={form.accountName}
            onChange={(e) => set("accountName")(e.target.value)}
          />
        )}
      </FormField>
      {bank && (
        <FormField label="Bank" error={errors.bankName}>
          {(control) => (
            <Input
              {...control}
              value={form.bankName ?? ""}
              onChange={(e) => set("bankName")(e.target.value)}
            />
          )}
        </FormField>
      )}
      <FormField label={bank ? "Account number" : "Phone number"} error={errors.accountNumber}>
        {(control) => (
          <Input
            {...control}
            inputMode={bank ? "numeric" : "tel"}
            value={form.accountNumber}
            onChange={(e) => set("accountNumber")(e.target.value)}
          />
        )}
      </FormField>
      <FormFooter
        label="Save payout account"
        busy="Saving…"
        pending={save.isPending}
        saved={save.isSuccess && "Saved"}
        error={save.error ? requestErrorMessage(save.error) : undefined}
        variant="default"
      />
    </form>
  );
}
