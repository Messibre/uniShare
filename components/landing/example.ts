import { COMMISSION_BASIS_POINTS } from "@/lib/commission";
import { percentOf } from "@/lib/money";

// The rental the landing page tells: a camera, for three days. The board and
// the receipt read the same numbers, so they can never disagree.

const pricePerDay = 450;
const days = 3;
const deposit = 4000;
const rent = pricePerDay * days;
const commission = percentOf(rent, COMMISSION_BASIS_POINTS);

export const EXAMPLE = {
  pricePerDay,
  days,
  deposit,
  rent,
  total: rent + deposit,
  commission,
  ownerGets: rent - commission,
} as const;
