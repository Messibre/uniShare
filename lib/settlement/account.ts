// A lender's payout account (F7): the choices, the form's checks, and how a
// number is shown to anyone but its owner. Shared by the server and the UI,
// so it imports no server code.

import { z } from "zod";
import type { PayoutMethod } from "@/lib/generated/prisma";
import { normalizeEthiopianPhone } from "@/lib/validations";

export const PAYOUT_METHOD_LABELS: Record<PayoutMethod, string> = {
  TELEBIRR: "telebirr",
  CBE_BIRR: "CBE Birr",
  BANK: "Bank account",
};

export const PAYOUT_METHODS = Object.keys(PAYOUT_METHOD_LABELS) as [PayoutMethod, ...PayoutMethod[]];

/**
 * The account a lender saves. telebirr and CBE Birr pay to an Ethiopian
 * mobile number, stored as +251...; a bank account needs the bank's name and
 * an account number of 6 to 20 digits.
 */
export const payoutAccountSchema = z
  .object({
    method: z.enum(PAYOUT_METHODS),
    accountName: z.string().trim().min(2, "Enter the name on the account").max(100),
    accountNumber: z.string().trim().min(1, "Enter the account or phone number"),
    bankName: z.string().trim().max(100).optional(),
  })
  .transform((input, ctx) => {
    if (input.method === "BANK") {
      const digits = input.accountNumber.replace(/[\s-]/g, "");
      if (!/^\d{6,20}$/.test(digits)) {
        ctx.addIssue({ code: "custom", path: ["accountNumber"], message: "Enter the account number: 6 to 20 digits" });
      }
      if (!input.bankName) {
        ctx.addIssue({ code: "custom", path: ["bankName"], message: "Enter the bank's name" });
      }
      return { ...input, accountNumber: digits, bankName: input.bankName ?? null };
    }
    const phone = normalizeEthiopianPhone(input.accountNumber);
    if (!phone) {
      ctx.addIssue({ code: "custom", path: ["accountNumber"], message: "Enter the phone number the account uses, like 0911234567" });
    }
    return { ...input, accountNumber: phone ?? input.accountNumber, bankName: null };
  });

export type PayoutAccountInput = z.input<typeof payoutAccountSchema>;

/** "••••4567": what anyone but the owner and the money page sees. */
export function maskAccountNumber(accountNumber: string) {
  return `••••${accountNumber.slice(-4)}`;
}
