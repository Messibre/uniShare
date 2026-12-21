import { createFakeRentalDb } from "@/tests/helpers/fake-rental-db";

/** One fake database per test file, shared with the vi.mock of @/lib/prisma. */
export const fake = createFakeRentalDb();
