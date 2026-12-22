"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { usePayoutAccount, useSavePayoutAccount } from "@/lib/hooks/usePayouts";
import {
  PAYOUT_METHOD_LABELS,
  PAYOUT_METHODS,
  payoutAccountSchema,
  type PayoutAccountInput,
} from "@/lib/settlement/account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

type Errors = Partial<Record<keyof PayoutAccountInput, string>>;

const EMPTY: PayoutAccountInput = { method: "TELEBIRR", accountName: "", accountNumber: "", bankName: "" };

/** Where the user is paid as a lender (F7). Needed before their first payout. */
export function PayoutAccountForm() {
  const { data: account, isLoading } = usePayoutAccount();
  const save = useSavePayoutAccount();
  const [form, setForm] = useState<PayoutAccountInput>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => {
    if (account) setForm({ ...account, bankName: account.bankName ?? "" });
  }, [account]);

  if (isLoading) return <Skeleton className="h-40 w-full rounded-xl" />;

  const set = (field: keyof PayoutAccountInput) => (value: string) =>
    setForm((f) => ({ ...f, [field]: value }));
  const bank = form.method === "BANK";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const data = { ...form, bankName: bank ? form.bankName : undefined };
    const parsed = payoutAccountSchema.safeParse(data);
    if (!parsed.success) {
      const fields = parsed.error.flatten().fieldErrors;
      setErrors(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v?.[0]])) as Errors);
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync(data);
      toast.success("Payout account saved");
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Could not save the payout account");
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {!account && (
        <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-body-sm text-on-surface-variant">
          Add an account before your first payout. Lenders without one are skipped in the weekly
          batch.
        </p>
      )}
      <fieldset className="space-y-1.5" disabled={save.isPending}>
        <legend className="text-label-sm text-on-surface-variant">Paid by</legend>
        <div className="flex flex-wrap gap-4">
          {PAYOUT_METHODS.map((method) => (
            <label key={method} className="flex items-center gap-2 text-body-sm text-on-surface">
              <input
                type="radio"
                name="payout-method"
                value={method}
                checked={form.method === method}
                onChange={() => set("method")(method)}
              />
              {PAYOUT_METHOD_LABELS[method]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="payout-name">Name on the account</Label>
          <Input id="payout-name" value={form.accountName} onChange={(e) => set("accountName")(e.target.value)} />
          {errors.accountName && <p className="text-label-sm text-error">{errors.accountName}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="payout-number">{bank ? "Account number" : "Phone number"}</Label>
          <Input
            id="payout-number"
            inputMode={bank ? "numeric" : "tel"}
            value={form.accountNumber}
            onChange={(e) => set("accountNumber")(e.target.value)}
          />
          {errors.accountNumber && <p className="text-label-sm text-error">{errors.accountNumber}</p>}
        </div>
        {bank && (
          <div className="space-y-1.5">
            <Label htmlFor="payout-bank">Bank</Label>
            <Input id="payout-bank" value={form.bankName ?? ""} onChange={(e) => set("bankName")(e.target.value)} />
            {errors.bankName && <p className="text-label-sm text-error">{errors.bankName}</p>}
          </div>
        )}
      </div>
      <Button
        type="submit"
        disabled={save.isPending}
        className="bg-primary-container text-on-primary-container hover:bg-primary-container/90"
      >
        {save.isPending ? "Saving..." : "Save payout account"}
      </Button>
    </form>
  );
}
