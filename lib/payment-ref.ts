import { randomBytes } from "node:crypto";

const TX_REF = /^ush_[0-9a-f]{32}$/;
// Format used before random references. Kept so a checkout started before
// the switch can still finish; safe to drop once those have all expired.
const LEGACY_TX_REF = /^rental_[a-z0-9]+_\d{13}$/;

/** A Chapa transaction reference nobody can guess from a rental id or time. */
export function newTxRef() {
  return `ush_${randomBytes(16).toString("hex")}`;
}

export function isTxRef(value: string) {
  return TX_REF.test(value) || LEGACY_TX_REF.test(value);
}
