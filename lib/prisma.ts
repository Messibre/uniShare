import { Prisma, PrismaClient } from "@/lib/generated/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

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

/**
 * How many connections one server may open. The production database refuses a
 * second one from the same server, so queries that start together have to share
 * one and take turns. Raise it with DATABASE_POOL_MAX when the database, or a
 * pooler in front of it, allows more.
 */
export function poolMax(value = process.env.DATABASE_POOL_MAX) {
  const max = Number(value);
  return Number.isInteger(max) && max > 0 ? max : 1;
}

function createClient() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL!,
    max: poolMax(),
    idleTimeoutMillis: 5_000,
    // Also how long a query waits for its turn.
    connectionTimeoutMillis: 10_000,
  });
  // Vercel pauses a server between requests. Without this, a paused one keeps
  // its idle connection open and the next server finds none left.
  attachDatabasePool(pool);
  return new PrismaClient({
    adapter: new PrismaPg(pool),
    // A transaction waits for the shared connection like any other query.
    transactionOptions: { maxWait: 10_000 },
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "info", "warn", "error"]
        : ["warn", "error"],
  });
}

export const prisma = globalForPrisma.prisma || createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export default prisma;
