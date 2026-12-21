// All money in UniShare is ETB. Amounts travel as ETB with at most two
// decimals: numeric(12,2) columns in the database (Prisma reads them as
// Decimal) and plain numbers in the API and the UI. Every calculation here
// runs on whole santim (1 ETB = 100 santim), so sums, multiples and
// percentages never pick up floating-point drift.

/** A Prisma Decimal, as read from a numeric(12,2) column. */
type DecimalLike = { toFixed(): string };

/** An ETB amount: a number with at most two decimals, or a Prisma Decimal. */
export type Money = number | DecimalLike;

// numeric(12,2) holds at most 9,999,999,999.99 ETB.
const MAX_SANTIM = 999_999_999_999;
const AMOUNT = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

function storable(santim: number): number | null {
  if (!Number.isSafeInteger(santim) || Math.abs(santim) > MAX_SANTIM) return null;
  return santim + 0; // turns -0 into 0
}

function santimFromString(text: string): number | null {
  const match = AMOUNT.exec(text.trim());
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const santim = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return storable(sign ? -santim : santim);
}

function santimFromNumber(amount: number): number | null {
  if (!Number.isFinite(amount)) return null;
  const santim = Math.round(amount * 100);
  // 0.1 + 0.2 lands between two santim and fails this check.
  if (santim / 100 !== amount) return null;
  return storable(santim);
}

function toSantim(amount: Money): number {
  const santim =
    typeof amount === "number"
      ? santimFromNumber(amount)
      : santimFromString(amount.toFixed());
  if (santim === null) {
    throw new RangeError(`Not an amount of money: ${String(amount)}`);
  }
  return santim;
}

function fromSantim(santim: number): number {
  const checked = storable(santim);
  if (checked === null) throw new RangeError(`Amount out of range: ${santim} santim`);
  return checked / 100;
}

/**
 * Reads an amount from user or provider input: a number, or a string such as
 * "12.50". Returns null for anything that is not a whole number of santim.
 */
export function parseMoney(input: unknown): number | null {
  const santim =
    typeof input === "number"
      ? santimFromNumber(input)
      : typeof input === "string"
        ? santimFromString(input)
        : null;
  return santim === null ? null : santim / 100;
}

/** The amount as a plain ETB number, for JSON and client components. */
export function toMoney(amount: Money): number {
  return fromSantim(toSantim(amount));
}

export function addMoney(...amounts: Money[]): number {
  return fromSantim(amounts.reduce<number>((sum, a) => sum + toSantim(a), 0));
}

/** The amount times a whole count, such as a number of days. */
export function multiplyMoney(amount: Money, count: number): number {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError(`Not a whole count: ${count}`);
  }
  return fromSantim(toSantim(amount) * count);
}

/**
 * A share of the amount in basis points (1000 = 10%). The exact result is
 * rounded once, half up, to the santim.
 */
export function percentOf(amount: Money, basisPoints: number): number {
  const santim = toSantim(amount);
  if (santim < 0) throw new RangeError("A percentage needs a positive amount");
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0) {
    throw new RangeError(`Not whole basis points: ${basisPoints}`);
  }
  // BigInt: santim times basis points can pass 2^53.
  const scale = BigInt(10_000);
  const product = BigInt(santim) * BigInt(basisPoints);
  const rest = product % scale;
  const share = product / scale + (rest * BigInt(2) >= scale ? BigInt(1) : BigInt(0));
  return fromSantim(Number(share));
}

export function moneyEquals(a: Money, b: Money): boolean {
  return toSantim(a) === toSantim(b);
}

/** What a rental costs: the days at the daily price, plus the deposit. */
export function rentalPrice(
  item: { pricePerDay: Money; deposit?: Money | null },
  days: number,
) {
  const subtotal = multiplyMoney(item.pricePerDay, days);
  const deposit = toMoney(item.deposit ?? 0);
  return { subtotal, deposit, total: addMoney(subtotal, deposit) };
}

/**
 * The rent and the deposit inside a rental's stored total (F1), worked out
 * from the item's prices. Null when those prices no longer add up to the
 * total: the owner changed them after the request, so the split is unknown.
 */
export function rentAndDeposit(rental: {
  startDate: Date;
  endDate: Date;
  totalPrice: Money;
  item: { pricePerDay: Money; deposit?: Money | null };
}): { rent: number; deposit: number } | null {
  const days = Math.ceil(
    (rental.endDate.getTime() - rental.startDate.getTime()) / 86_400_000,
  );
  if (!Number.isSafeInteger(days) || days < 1) return null;
  const { subtotal, deposit, total } = rentalPrice(rental.item, days);
  return moneyEquals(total, rental.totalPrice) ? { rent: subtotal, deposit } : null;
}

function split(amount: Money) {
  const santim = toSantim(amount);
  const abs = Math.abs(santim);
  return {
    sign: santim < 0 ? "-" : "",
    whole: (abs - (abs % 100)) / 100,
    santim: String(abs % 100).padStart(2, "0"),
  };
}

/** "1,250 ETB", or "1,250.50 ETB" when there are santim. */
export function formatMoney(amount: Money): string {
  const { sign, whole, santim } = split(amount);
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${grouped}${santim === "00" ? "" : `.${santim}`} ETB`;
}

/** "1250.50": the plain form payment providers expect. */
export function moneyString(amount: Money): string {
  const { sign, whole, santim } = split(amount);
  return `${sign}${whole}.${santim}`;
}
