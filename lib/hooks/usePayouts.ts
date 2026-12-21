import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type { PayoutAccountInput } from "@/lib/settlement/account";
import type { PayoutMethod } from "@/lib/generated/prisma";

export interface PayoutAccount {
  method: PayoutMethod;
  accountName: string;
  accountNumber: string;
  bankName: string | null;
}

export const payoutKeys = {
  all: ["payouts"] as const,
  account: ["payouts", "account"] as const,
};

export interface Earnings {
  earnings: { owed: number; paid: number };
  hasAccount: boolean;
}

/** What the user earned as a lender: owed and paid out. */
export function useEarnings() {
  return useQuery({
    queryKey: payoutKeys.all,
    queryFn: () => apiClient<Earnings>("/payouts"),
  });
}

export function usePayoutAccount() {
  return useQuery({
    queryKey: payoutKeys.account,
    queryFn: async () =>
      (await apiClient<{ account: PayoutAccount | null }>("/payouts/account")).account,
  });
}

export function useSavePayoutAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: PayoutAccountInput) =>
      (await apiClient<{ account: PayoutAccount }>("/payouts/account", { method: "PUT", body: data }))
        .account,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: payoutKeys.all }),
  });
}
