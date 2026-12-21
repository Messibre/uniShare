export const ITEM_CATEGORIES = [
  "Electronics",
  "Academic",
  "Sports",
  "Furniture",
  "Event Gear",
  "Clothing",
  "Other",
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

// Relative, with its extension: prisma/seed-demo.ts imports this file under
// plain Node, which does not resolve the "@/" alias.
export { RENTAL_STATUSES, type RentalStatus } from "../rentals/transitions.ts";

export const STATUS_COLORS: Record<string, string> = {
  // Rental Statuses
  REQUESTED: "bg-yellow-500 text-white",
  AWAITING_PAYMENT: "bg-yellow-500 text-white",
  CONFIRMED: "bg-blue-500 text-white",
  ACTIVE: "bg-green-500 text-white",
  RETURN_PENDING: "bg-gray-500 text-white",
  COMPLETED: "bg-gray-500 text-white",
  OVERDUE: "bg-red-500 text-white",
  DISPUTED: "bg-red-500 text-white",
  CANCELLED: "bg-red-500 text-white",
  DECLINED: "bg-gray-500 text-white",
  EXPIRED: "bg-gray-500 text-white",
  WITHDRAWN: "bg-gray-500 text-white",
};

export const ROUTES = {
  HOME: "/",
  LOGIN: "/login",
  REGISTER: "/register",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
  DASHBOARD: "/dashboard",
  ITEMS: "/items",
  ITEM_DETAIL: (id: string) => `/items/${id}`,
  CREATE_ITEM: "/items/create",
  PROFILE: "/profile",
  SETTINGS: "/settings",
  ADMIN: "/admin",
} as const;

export const PAGINATION_DEFAULTS = {
  PAGE: 1,
  LIMIT: 10,
  MAX_LIMIT: 100,
} as const;
