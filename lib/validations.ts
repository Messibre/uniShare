import { z } from "zod";
import { parseMoney } from "@/lib/money";
import { campusIdSchema } from "@/lib/campuses";
import { USER_ACTION_TARGETS } from "@/lib/rentals/transitions";

// Only images uploaded to our own Cloudinary account are accepted. The host
// alone is not enough: anyone can serve images from their own account on
// res.cloudinary.com. Matches the next.config.ts image allowlist.
const CLOUDINARY_HOST = "res.cloudinary.com";

const imageUrlSchema = z
  .string()
  .url("Invalid image URL")
  .refine((value) => {
    const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    if (!cloudName) return false;
    try {
      // URL normalizes "..", so a path cannot climb out of our account.
      const url = new URL(value);
      return (
        url.protocol === "https:" &&
        url.hostname === CLOUDINARY_HOST &&
        url.pathname.startsWith(`/${cloudName}/`)
      );
    } catch {
      return false;
    }
  }, "Image URL must be an image uploaded to UniShare");

// Forms submit "" when no photo was chosen; treat that as "no image"
const optionalImageUrlSchema = z
  .union([z.literal("").transform(() => undefined), imageUrlSchema])
  .optional();

// Password regex: at least 8 characters, at least one letter and one number
const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[a-zA-Z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const PHONE_ERROR =
  "Enter an Ethiopian phone number, like 0911223344 or +251911223344";

/**
 * Returns an Ethiopian mobile number (+2519..., +2517..., 09..., 07...) in
 * the one stored form, +251 followed by 9 digits, or null if it is not one.
 * Spaces and dashes are ignored.
 */
export function normalizeEthiopianPhone(value: string): string | null {
  const match = value.replace(/[\s-]/g, "").match(/^(?:\+251|0)([79]\d{8})$/);
  return match ? `+251${match[1]}` : null;
}

// Phone is optional: "" (an empty form field) means "no phone" and is stored
// as null; anything else must be an Ethiopian mobile number.
export const phoneSchema = z
  .string()
  .transform((value, ctx) => {
    if (value.trim() === "") return null;
    const phone = normalizeEthiopianPhone(value);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: PHONE_ERROR });
      return z.NEVER;
    }
    return phone;
  })
  .optional();

// Registration schema
export const registerSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  email: z.email("Invalid email address"),
  phone: phoneSchema,
  password: passwordSchema,
});

// Login schema
export const loginSchema = z.object({
  email: z.email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});
// An ETB amount the money columns hold exactly: whole santim, at most
// 9,999,999,999.99.
const amountSchema = z
  .number()
  .refine((value) => parseMoney(value) !== null, "Use at most two decimals");

// Item schemas
const meetingPointSchema = z
  .string()
  .trim()
  .min(3, "Say where to meet, like \"Main library entrance\"")
  .max(120, "Keep the meeting point under 120 characters");

export const createItemSchema = z.object({
  name: z.string().min(3, "Name must be at least 3 characters").max(120),
  description: z.string().max(2000).optional(),
  category: z.string().min(1, "Category is required"),
  pricePerDay: amountSchema.positive("Price must be greater than 0"),
  deposit: amountSchema.nonnegative("Deposit cannot be negative").optional(),
  imageUrl: optionalImageUrlSchema,
  // Omitted: the owner's campus. A platform item has no owner, so it must name one.
  campusId: campusIdSchema.optional(),
  meetingPoint: meetingPointSchema,
  ownerType: z.enum(["PLATFORM", "USER"]).default("USER"),
});

export const updateItemSchema = z.object({
  name: z.string().min(3).max(120).optional(),
  description: z.string().max(2000).optional(),
  category: z.string().optional(),
  pricePerDay: amountSchema.positive().optional(),
  deposit: amountSchema.nonnegative("Deposit cannot be negative").optional(),
  imageUrl: optionalImageUrlSchema,
  campusId: campusIdSchema.optional(),
  meetingPoint: meetingPointSchema.optional(),
  status: z.enum(["AVAILABLE", "MAINTENANCE"]).optional(),
  // REMOVED is admin-only (DELETE /admin/items/[id]).
  listingStatus: z.enum(["PUBLISHED", "PAUSED", "WITHDRAWN"]).optional(),
});

// Rental schemas
export const createRentalSchema = z.object({
  itemId: z.string().min(1, "Item ID is required"),
  startDate: z.string().datetime("Invalid start date"),
  endDate: z.string().datetime("Invalid end date"),
});

export const updateRentalStatusSchema = z.object({
  status: z.enum(USER_ACTION_TARGETS),
  note: z.string().optional(),
});

// What a side tells us about a paid rental (lib/rentals/reports.ts).
const reportNoteSchema = z
  .string()
  .trim()
  .min(1, "Say what happened")
  .max(1000, "Keep it under 1000 characters");

export const rentalReportSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("HANDOVER_OBJECTION"), note: reportNoteSchema }),
  z.object({
    type: z.literal("NO_SHOW"),
    // Needed for the first no-show only: the one reschedule (C4).
    newStartDate: z.iso.datetime("Invalid start date").optional(),
    note: reportNoteSchema.optional(),
  }),
  z
    .object({
      type: z.literal("CONDITION"),
      verdict: z.enum(["OK", "PROBLEM"]),
      note: reportNoteSchema.optional(),
      photoUrl: optionalImageUrlSchema,
    })
    .refine((r) => r.verdict === "OK" || r.note, {
      message: "Say what is wrong with the item",
      path: ["note"],
    }),
  z.object({ type: z.literal("MISSING_ITEM"), note: reportNoteSchema }),
]);

export type RentalReport = z.infer<typeof rentalReportSchema>;

// An admin's decision on a dispute (lib/rentals/disputes.ts).
export const resolveDisputeSchema = z.object({
  resolution: z.enum(["FULL_REFUND", "PARTIAL_REFUND", "NO_REFUND", "HANDED_OVER", "CANCELLED"]),
  // ETB, for PARTIAL_REFUND only. Checked against the deposit there.
  depositToLender: z.union([z.number(), z.string()]).optional(),
  reason: z.string().trim().min(1, "Give a reason").max(1000, "Keep it under 1000 characters"),
});

// Chapa Payment Schemas
export const initializePaymentSchema = z.object({
  rentalId: z.string().min(1, "Rental ID is required"),
});

// Types inferred from the schemas
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type CreateRentalInput = z.infer<typeof createRentalSchema>;
export type UpdateRentalStatusInput = z.infer<typeof updateRentalStatusSchema>;

export type InitializePaymentInput = z.infer<typeof initializePaymentSchema>;
