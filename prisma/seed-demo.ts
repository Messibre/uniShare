/**
 * Seeds the 50 curated demo listings from prisma/demo-items.json and their
 * four demo owners. Safe to run repeatedly: every row is upserted by its
 * fixed id, and an item's status is never reset.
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
  }));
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

  const bcrypt = (await import("bcrypt")).default;
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const generated = await import("../lib/generated/prisma/index.js");
  const Client = (generated.PrismaClient ??
    generated.default.PrismaClient) as typeof PrismaClient;
  const prisma = new Client({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  console.log(`Seeding ${owners.length} owners and ${records.length} items into ${new URL(databaseUrl).host}`);
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    for (const { id, ...owner } of owners) {
      await prisma.endUser.upsert({
        where: { id },
        create: { id, ...owner, passwordHash },
        update: { fullName: owner.fullName, isIdVerified: true },
      });
    }
    for (const { id, ...record } of records) {
      await prisma.item.upsert({
        where: { id },
        create: { id, ...record },
        update: record,
      });
    }
    console.log("Done.");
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
