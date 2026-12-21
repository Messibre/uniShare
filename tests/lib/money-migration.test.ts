import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

const sql = readFileSync("prisma/migrations/20261221130000_money_to_send/migration.sql", "utf8");

describe("money to send migration", () => {
  it("allows one refund per payment", () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX "[^"]+" ON "uniShare"\."refunds"\("paymentId"\)/);
  });

  it("keys payout lines by rental, so no rental is paid out twice", () => {
    expect(sql).toContain('CONSTRAINT "payout_lines_pkey" PRIMARY KEY ("rentalId")');
  });

  it("refuses a sent refund or payout without a reference", () => {
    expect(sql).toMatch(/"refunds_sent_complete" CHECK \(\s*"status" = 'OWED' OR \("reference" IS NOT NULL/);
    expect(sql).toMatch(/"payouts_sent_complete" CHECK \(\s*"status" = 'OWED' OR \("reference" IS NOT NULL/);
  });

  it("queues the payments already flagged for a refund", () => {
    expect(sql).toMatch(/INSERT INTO "uniShare"\."refunds"[\s\S]+WHERE p\."status" = 'NEEDS_REFUND'/);
  });
});
