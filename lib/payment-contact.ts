/**
 * The phone number Chapa accepts (an Ethiopian mobile number), or undefined
 * when the saved one would make Chapa reject the checkout. Shared by the
 * initialize route, which drops a bad number, and the payment panel, which
 * tells the renter to fix it.
 */
export function chapaPhone(phone: string | null | undefined) {
  const compact = phone?.replace(/\s+/g, "");
  return compact && /^(\+251|0)?[79]\d{8}$/.test(compact) ? compact : undefined;
}
