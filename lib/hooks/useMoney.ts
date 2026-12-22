import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { adminKeys } from "@/lib/hooks/useAdmin";
import type { PayoutMethod, RefundReason } from "@/lib/generated/prisma";

type SendStatus = "OWED" | "SENT";
type Person = { id: string; fullName: string; email: string; phone: string | null };

export interface AdminRefund {
  id: string;
  amount: number;
  reason: RefundReason;
  status: SendStatus;
  reference: string | null;
  sentAt: string | null;
  sentBy?: string | null;
  createdAt: string;
  rental: { id: string; itemName: string };
  borrower: Person;
  txRef: string;
  /** Paid bookings this rental's lender cancelled (C5). */
  lenderCancellations: number;
  /** What Chapa said it took, for an amount mismatch. */
  chapaReported: string | null;
}

export interface AdminPayout {
  id: string;
  amount: number;
  periodStart: string;
  status: SendStatus;
  reference: string | null;
  sentAt: string | null;
  sentBy?: string | null;
  rentals: number;
  lender: Person & { cancellations: number };
  account: {
    method: PayoutMethod;
    accountName: string;
    accountNumber: string;
    bankName: string | null;
  } | null;
}

export interface UnbatchedLender {
  lenderId: string;
  fullName: string;
  email: string | null;
  amount: number;
  rentals: number;
  hasAccount: boolean;
  cancellations: number;
}

export interface MoneyToSend {
  refunds: AdminRefund[];
  payouts: AdminPayout[];
  unbatched: UnbatchedLender[];
  /** The Monday a batch built now belongs to (F6). */
  batchWeek?: string;
}

const moneyKeys = {
  list: (status: SendStatus) => [...adminKeys.all, "money", status] as const,
};

export function useAdminMoney(status: SendStatus) {
  return useQuery({
    queryKey: moneyKeys.list(status),
    queryFn: () => apiClient<MoneyToSend>("/admin/money", { params: { status } }),
    staleTime: 30 * 1000,
    // Another admin may have sent one since.
    refetchOnWindowFocus: true,
  });
}

function useAdminMutation<T, R>(mutationFn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // The money lists, the attention queue and the audit log all change.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export function useMarkSent(kind: "refunds" | "payouts") {
  return useAdminMutation(({ id, reference }: { id: string; reference: string }) =>
    apiClient(`/admin/money/${kind}/${id}`, { method: "PATCH", body: { reference } }),
  );
}

export function useBuildPayoutBatch() {
  return useAdminMutation((_: void) =>
    apiClient<{ created: number; blocked: number }>("/admin/money/payouts", { method: "POST" }),
  );
}
