import { Prisma, PrismaClient } from "@/lib/generated/prisma";
import { PrismaPg } from "@prisma/adapter-pg";

// Money columns are numeric(12,2), which Prisma reads as Decimal. Decimal
// serializes to a string by default; API responses send amounts as plain
// ETB numbers, the shape the UI reads. A numeric(12,2) value always fits a
// number exactly enough to print back the same two decimals. Arithmetic on
// amounts goes through lib/money, never through these numbers.
const decimalPrototype: { toJSON(): unknown } = Prisma.Decimal.prototype;
decimalPrototype.toJSON = function toJSON(this: Prisma.Decimal) {
  return this.toNumber();
};

// PrismaClient is attached to the `global` object in development to prevent
// exhausting your database connection limit.

const globalForPrisma = global as unknown as { prisma: PrismaClient };

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});
export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    adapter,
    log: ["query", "info", "warn", "error"], // logs all queries in dev (helps debugging)
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export default prisma;
