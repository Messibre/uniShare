/**
 * Seeds the 50 curated demo listings from prisma/demo-items.json, their
 * four demo owners, and four rentals between those owners, one in each
 * state the dashboard shows: requested, approved and awaiting payment, paid
 * (with its ledger entries), and completed. Safe to run repeatedly: every
 * row is upserted by its fixed id, ledger entries by their idempotency key,
 * and a rental's status is never reset.
 *
 *   DEMO_USER_PASSWORD=... npm run seed:demo
 *
 * Needs DATABASE_URL, CLOUDINARY_URL and DEMO_USER_PASSWORD (the demo
 * accounts' password, kept out of the repo). Refuses NODE_ENV=production
 * unless --confirm-production is passed.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { PrismaClient } from "../lib/generated/prisma";
import { ITEM_CATEGORIES } from "../lib/utils/constants.ts";
import { rentalPrice } from "../lib/money.ts";
import { ledgerKey, recordEntries, type LedgerEntryInput } from "../lib/ledger.ts";
import { holdExpiry } from "../lib/rentals/transitions.ts";
import type { CampusId } from "../lib/campuses.ts";

export type DemoItem = {
  id: string;
  name: string;
  category: string;
  description: string;
  pricePerDay: number;
  deposit: number;
  ownerType: string;
  owner: string;
  isFeatured: boolean;
  cloudinaryPublicId: string;
};

const PLATFORM_OWNER = "platform";

/** Where each demo owner's items are handed over. */
const DEMO_PLACES: Record<string, { campusId: CampusId; meetingPoint: string }> = {
  "demo-student-1": { campusId: "aau-sidist-kilo", meetingPoint: "Sidist Kilo main gate" },
  "demo-student-2": { campusId: "aau-amist-kilo", meetingPoint: "AAiT library entrance" },
  "demo-student-3": { campusId: "aastu", meetingPoint: "AASTU main gate" },
  "demo-student-4": { campusId: "aau-arat-kilo", meetingPoint: "Arat Kilo campus cafeteria" },
  [PLATFORM_OWNER]: { campusId: "aau-sidist-kilo", meetingPoint: "UniShare desk, Sidist Kilo library" },
};

function placeOf(owner: string) {
  const place = DEMO_PLACES[owner];
  if (!place) throw new Error(`No campus for demo owner "${owner}"`);
  return place;
}

export function assertSafeToRun(nodeEnv: string | undefined, args: string[]) {
  if (nodeEnv === "production" && !args.includes("--confirm-production")) {
    throw new Error(
      "NODE_ENV is production. Pass --confirm-production to seed demo data anyway.",
    );
  }
}

export function cloudNameFrom(cloudinaryUrl: string | undefined) {
  // Cloud names are letters, digits, "-" and "_". Anything else (an "=" from
  // a fused env line, say) would be baked into every image URL.
  const cloudName = cloudinaryUrl?.match(/^cloudinary:\/\/[^@]+@([A-Za-z0-9_-]+)$/)?.[1];
  if (!cloudName) {
    throw new Error("CLOUDINARY_URL must look like cloudinary://key:secret@cloud_name");
  }
  return cloudName;
}

export function toItemRecord(item: DemoItem, cloudName: string) {
  if (!(ITEM_CATEGORIES as readonly string[]).includes(item.category)) {
    throw new Error(`${item.id}: unknown category "${item.category}"`);
  }
  const isPlatform = item.owner === PLATFORM_OWNER;
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    category: item.category,
    pricePerDay: item.pricePerDay,
    deposit: item.deposit,
    ownerType: isPlatform ? ("PLATFORM" as const) : ("USER" as const),
    ownerId: isPlatform ? null : item.owner,
    imageUrl: `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,w_1200/${item.cloudinaryPublicId}`,
    ...placeOf(item.owner),
    sortRank: item.isFeatured ? 0 : 1,
    isFeatured: item.isFeatured,
    isDemo: true,
    isSynthetic: false,
  };
}

export function demoOwners(items: DemoItem[]) {
  const ids = [...new Set(items.map((i) => i.owner))]
    .filter((id) => id !== PLATFORM_OWNER)
    .sort();
  return ids.map((id) => ({
    id,
    // example.com is reserved (RFC 2606), so no real inbox receives mail.
    email: `${id}@example.com`,
    fullName: id.replace(/^demo-student-/, "Demo Student "),
    isIdVerified: true,
    // Verified before Fayda, so recorded as verified by an admin (V3).
    verificationMethod: "ADMIN_MANUAL" as const,
    campusId: placeOf(id).campusId,
  }));
}

const DAY = 24 * 60 * 60 * 1000;

// Each row: rental state, then days from now to the start and the end. New
// rows go at the end, so a database seeded before keeps its ids and items.
const DEMO_RENTAL_PLAN = [
  { status: "REQUESTED", startIn: 3, endIn: 5 },
  { status: "CONFIRMED", startIn: 1, endIn: 4 },
  { status: "COMPLETED", startIn: -10, endIn: -7 },
  { status: "AWAITING_PAYMENT", startIn: 2, endIn: 4 },
] as const;

const PAID = new Set<string>(["CONFIRMED", "COMPLETED"]);

/**
 * Rentals of the first student-owned items, each booked by the next demo
 * student, priced as POST /rentals prices them. The approved one holds its
 * dates as approval does. The paid ones carry their successful payment,
 * split into rent and deposit; the confirmed one also its ledger entries,
 * as payment confirmation writes them. Ids and keys are fixed; only the
 * dates move with `now`.
 */
export function demoRentals(items: DemoItem[], now: Date) {
  const students = demoOwners(items).map((o) => o.id);
  const studentItems = items.filter((i) => i.owner !== PLATFORM_OWNER);
  const startOfDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  return DEMO_RENTAL_PLAN.map((plan, n) => {
    const item = studentItems[n];
    const renterId = students[(students.indexOf(item.owner) + 1) % students.length];
    const startDate = new Date(startOfDay + plan.startIn * DAY);
    const endDate = new Date(startOfDay + plan.endIn * DAY);
    const days = Math.ceil((endDate.getTime() - startDate.getTime()) / DAY);
    const price = rentalPrice(item, days);
    const id = `demo-rental-${n + 1}`;
    const completed = plan.status === "COMPLETED";
    const payment = PAID.has(plan.status)
      ? {
          id: `demo-payment-${n + 1}`,
          txRef: `demo_${id}`,
          EndUserId: renterId,
          amount: price.total,
          rentAmount: price.subtotal,
          depositAmount: price.deposit,
          type: "RENTAL_FEE" as const,
          status: "SUCCESS" as const,
        }
      : null;
    const received = (type: "RENT_RECEIVED" | "DEPOSIT_RECEIVED", amount: number): LedgerEntryInput => ({
      rentalId: id,
      paymentId: payment!.id,
      type,
      amount,
      party: { role: "BORROWER", userId: renterId },
      idempotencyKey: ledgerKey(payment!.id, type),
    });
    const ledger =
      plan.status === "CONFIRMED"
        ? [
            received("RENT_RECEIVED", price.subtotal),
            ...(price.deposit > 0 ? [received("DEPOSIT_RECEIVED", price.deposit)] : []),
          ]
        : [];
    return {
      id,
      itemId: item.id,
      ownerId: item.owner,
      renterId,
      startDate,
      endDate,
      totalPrice: price.total,
      status: plan.status,
      holdExpiresAt: plan.status === "AWAITING_PAYMENT" ? holdExpiry(now, startDate) : null,
      handoverAt: completed ? startDate : null,
      returnedAt: completed ? endDate : null,
      renterCondition: completed ? ("OK" as const) : null,
      ownerCondition: completed ? ("OK" as const) : null,
      depositOutcome: completed ? ("FULL_REFUND" as const) : null,
      payment,
      ledger,
    };
  });
}

async function main() {
  await import("dotenv/config");
  assertSafeToRun(process.env.NODE_ENV, process.argv.slice(2));

  const cloudName = cloudNameFrom(process.env.CLOUDINARY_URL);
  const password = process.env.DEMO_USER_PASSWORD;
  if (!password) throw new Error("Set DEMO_USER_PASSWORD for the demo accounts.");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("Set DATABASE_URL.");

  const { items } = JSON.parse(
    readFileSync(new URL("./demo-items.json", import.meta.url), "utf8"),
  ) as { items: DemoItem[] };
  const records = items.map((item) => toItemRecord(item, cloudName));
  const owners = demoOwners(items);
  const rentals = demoRentals(items, new Date());

  const bcrypt = (await import("bcrypt")).default;
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const generated = await import("../lib/generated/prisma/index.js");
  const Client = (generated.PrismaClient ??
    generated.default.PrismaClient) as typeof PrismaClient;
  const prisma = new Client({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  console.log(`Seeding ${owners.length} owners, ${records.length} items and ${rentals.length} rentals into ${new URL(databaseUrl).host}`);
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    for (const { id, ...owner } of owners) {
      await prisma.endUser.upsert({
        where: { id },
        create: { id, ...owner, passwordHash, verifiedAt: new Date() },
        update: {
          fullName: owner.fullName,
          isIdVerified: true,
          verificationMethod: owner.verificationMethod,
          campusId: owner.campusId,
        },
      });
    }
    for (const { id, ...record } of records) {
      await prisma.item.upsert({
        where: { id },
        create: { id, ...record },
        update: record,
      });
    }
    for (const { id, payment, ledger, status, ...rental } of rentals) {
      // An existing rental keeps its status and dates: the app may have moved it on.
      await prisma.rental.upsert({ where: { id }, create: { id, status, ...rental }, update: {} });
      if (payment) {
        const { id: paymentId, rentAmount, depositAmount, ...paymentRecord } = payment;
        await prisma.payment.upsert({
          where: { id: paymentId },
          create: { id: paymentId, rentalId: id, rentAmount, depositAmount, ...paymentRecord },
          update: {},
        });
        // A payment seeded before the split was stored gets it, if its
        // amount still matches (payments_parts_sum).
        await prisma.payment.updateMany({
          where: { id: paymentId, rentAmount: null, amount: payment.amount },
          data: { rentAmount, depositAmount },
        });
      }
      await recordEntries(prisma, ledger);
    }
    console.log(`Seeded ${rentals.length} rentals. Done.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
