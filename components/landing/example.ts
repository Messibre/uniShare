import { percentOf } from "@/lib/money";

// The rental the landing page tells: a camera, for three days. The board and
// the receipt read the same numbers, so they can never disagree.
// The same number as COMMISSION_BASIS_POINTS in lib/settlement/settle.ts, which
// reads the database and so cannot be imported by a client component.
export const EXAMPLE_COMMISSION = 1000;

const pricePerDay = 450;
const days = 3;
const deposit = 4000;
const rent = pricePerDay * days;
const commission = percentOf(rent, EXAMPLE_COMMISSION);

export const EXAMPLE = {
  pricePerDay,
  days,
  deposit,
  rent,
  total: rent + deposit,
  commission,
  ownerGets: rent - commission,
} as const;
