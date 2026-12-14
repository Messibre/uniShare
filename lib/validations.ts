import { z } from "zod";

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
// Item schemas
export const createItemSchema = z.object({
  name: z.string().min(3, "Name must be at least 3 characters").max(120),
  description: z.string().max(2000).optional(),
  category: z.string().min(1, "Category is required"),
  pricePerDay: z.number().positive("Price must be greater than 0"),
  deposit: z.number().nonnegative("Deposit cannot be negative").optional(),
  imageUrl: optionalImageUrlSchema,
  ownerType: z.enum(["PLATFORM", "USER"]).default("USER"),
});

export const updateItemSchema = z.object({
  name: z.string().min(3).max(120).optional(),
  description: z.string().max(2000).optional(),
  category: z.string().optional(),
  pricePerDay: z.number().positive().optional(),
  deposit: z.number().nonnegative("Deposit cannot be negative").optional(),
  imageUrl: optionalImageUrlSchema,
  status: z.enum(["AVAILABLE", "MAINTENANCE", "REMOVED"]).optional(),
});

// Rental schemas
export const createRentalSchema = z.object({
  itemId: z.string().min(1, "Item ID is required"),
  startDate: z.string().datetime("Invalid start date"),
  endDate: z.string().datetime("Invalid end date"),
});

export const updateRentalStatusSchema = z.object({
  status: z.enum(["CONFIRMED", "ACTIVE", "RETURNED", "CANCELLED"]),
  note: z.string().optional(),
});

export const createChapaSession = z.object({
  amount: z.number().positive("amount must be greater than 0"),
  Currency: z.string(),
  merchant_reference: z.string().min(1, "merchant id is required"),
  customer: z.object({
    first_name: z.string(),
    last_name: z.string(),
    email: z.email(),
    phone_number: z.string(),
  }),
  meta: z.object({
    user_id: z.string(),
    rental_id: z.string(),
  }),
});
// Chapa Payment Schemas
export const initializePaymentSchema = z.object({
  rentalId: z.string().min(1, "Rental ID is required"),
});

export const chapaWebhookSchema = z.object({
  event: z.string(),
  status: z.string(),
  merchant_reference: z.string(), // Our tx_ref
  chapa_reference: z.string(),
  amount: z.string(), // Chapa sends as string
  currency: z.string(),
  payment_method: z.string().optional(),
  created_at: z.string(),
  updated_at: z.string().optional(),
});

// Types inferred from the schemas
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type CreateRentalInput = z.infer<typeof createRentalSchema>;
export type UpdateRentalStatusInput = z.infer<typeof updateRentalStatusSchema>;
export type CreateChapaSession = z.infer<typeof createChapaSession>;

export type InitializePaymentInput = z.infer<typeof initializePaymentSchema>;
export type ChapaWebhookInput = z.infer<typeof chapaWebhookSchema>;
