import { CAMPUSES } from "@/lib/campuses";
import { SITE_URL, SUPPORT_EMAIL } from "@/lib/site";
import { ITEM_CATEGORIES } from "@/lib/utils/constants";

// A plain summary for AI agents (llmstxt.org). Every line is a rule in
// docs/DECISIONS.md or read from the code, and is listed in docs/CLAIMS.md.
const link = (path: string, name: string, note: string) =>
  `- [${name}](${SITE_URL}${path}): ${note}`;

const TEXT = `# UniShare

> Campus gear rental in Addis Ababa, Ethiopia. People rent items by the day from other people or from UniShare itself, and meet at a campus to hand them over.

- Prices are in Ethiopian birr (ETB). The owner sets a daily price and a deposit.
- Anyone can browse. Requesting or listing an item needs a verified account.
- The owner has 24 hours to answer a request. Nothing is paid before that.
- After a yes, the renter has 10 hours to pay, or until the first day if that is sooner. Rent and deposit are paid together through Chapa.
- The first day counts, the return day does not. The first day is tomorrow at the earliest.
- Cancelling before the handover gives back the rent and the deposit in full.
- When both sides confirm the returned item is fine, the full deposit goes back. If they disagree or stay silent, an admin decides.
- UniShare takes 10% of the rent from the owner, and nothing from the deposit.
- Items marked "Demo listing" are examples.

## Pages

${link("/items", "Browse gear", "all listings, with search, category and campus filters")}
${link("/about", "About", "what UniShare is")}
${link("/terms", "Terms", "the full rental rules")}
${link("/privacy", "Privacy", "what is stored and who sees it")}
${link("/sitemap.xml", "Sitemap", "every public page and listing")}

## Browse by campus

${CAMPUSES.map((c) => link(`/items?campus=${c.id}`, c.name, "listings here")).join("\n")}

## Browse by category

${ITEM_CATEGORIES.map((c) => link(`/items?category=${encodeURIComponent(c)}`, c, "listings")).join("\n")}

## Contact

${SUPPORT_EMAIL}
`;

export function GET() {
  return new Response(TEXT, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
