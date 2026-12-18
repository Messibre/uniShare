# Claims register

Every factual claim the public pages make, and whether the code backs it. If a claim has no code behind it, change the page or remove the claim (decision D5, task LND-13). Review this file before every release.

- Line numbers are from commit `2d27cbd`. Other work may move them.
- **Backed**: yes, no, or partly. "n/a" means a policy or opinion that code cannot prove.
- Slogans and headings with no factual content are left out.

## Summary of what the code does not back

1. A fake testimonial, an "ID verified" badge and a "4.9 average rating" on every auth page (U1 to U3). There are no reviews, ratings or ID checks.
2. "Refundable deposit" (I2, T4). The deposit is charged inside one total. No code refunds it.
3. "Earn money" (A2). No payout code exists.
4. "Students in Addis Ababa" and "university affiliation" (L1, L3, P1). The app stores no campus or university.
5. "Verify your identity" (T1, P2). An admin flips a flag. No identity document is checked.

## Landing page

`components/hero/HeroPage.tsx` and `app/page.tsx`.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| L1 | Gear "from students in Addis Ababa" | `app/page.tsx:12`, `HeroPage.tsx:137-138` | no | Registration takes no campus (`lib/validations.ts:68`). `EndUser.campusId` exists but no route writes it. No location check. | Keep only as a description of the launch market, or ship the campus field first (section 4A). |
| L2 | "Campus rentals, student to student" | `HeroPage.tsx:127` | partly | Users list items (`app/api/v1/items/route.ts:47`). The platform also lists its own items (`Item.ownerType`). Nothing checks that a user is a student. | "Campus rentals between students, plus a few items we own." |
| L3 | Cameras, calculators, furniture, event kit | `HeroPage.tsx:137`, `HeroPage.tsx:303-306` | yes | Categories Electronics, Academic, Furniture, Event Gear (`lib/utils/constants.ts:1-9`). | None. |
| L4 | Browse without an account | `app/page.tsx:12`, `HeroPage.tsx:138`, `HeroPage.tsx:254-255`, `HeroPage.tsx:358-359` | yes | `/items` and `GET /api/v1/items` are public (`proxy.ts:8-34`). Test: `tests/app/api/v1/items/route.test.ts:33`. | None. |
| L5 | "An admin verifies each student before they can rent or list" | `HeroPage.tsx:28-29` | yes | 403 without `isIdVerified` on listing (`app/api/v1/items/route.ts:51`), renting (`app/api/v1/rentals/route.ts:24`) and paying (`app/api/v1/payments/initialize/route.ts:15`). Admin toggle: `app/api/v1/admin/users/[id]/verify/route.ts`. Tests: `tests/app/api/v1/items/route.test.ts:264`, `tests/app/api/v1/rentals/route.test.ts:78`. | "Student" is not checked (see L2). |
| L6 | "Pay through Chapa, not a transfer in a side chat" | `HeroPage.tsx:33-34`, `HeroPage.tsx:47` | yes | Chapa checkout in `lib/chapa.ts` and `app/api/v1/payments/initialize/route.ts`. Test: `tests/lib/chapa.test.ts`. | None. |
| L7 | "Filter by category and open a listing. No account needed." | `HeroPage.tsx:42` | yes | `category` query param (`app/api/v1/items/route.ts:24`). `/items/[id]` is public (`proxy.ts:59-65`). | None. |
| L8 | "Hand the item over to a student with a verified account" on campus | `HeroPage.tsx:51-52` | partly | Listers must be verified (L5). There is no campus or meeting point field (decision H2 is not built). Admins hand over platform items. | "Meet the owner to collect the item." Add campus when H2 ships. |
| L9 | "Bring it back and the listing opens again" | `HeroPage.tsx:56-57` | yes | `RETURNED` sets the item `AVAILABLE` (`app/api/v1/rentals/[id]/status/route.ts:121-148`). Test: `tests/app/api/v1/rentals/[id]/status/route.test.ts:284`. | None. |
| L10 | "Look through live listings" | `HeroPage.tsx:299` | partly | The catalogue is mostly seeded demo listings and generated test items. Both are tagged (`components/items/ItemProvenance.tsx:35`). | "Look through the listings." |
| L11 | "An account is required before a listing goes live" | `HeroPage.tsx:325-326` | partly | A verified account is required, not only an account (`app/api/v1/items/route.ts:51`). | "A verified account is required before a listing goes live." |
| L12 | Hero image alt text | `HeroPage.tsx:179`, `HeroPage.tsx:380` | yes | Both match `public/hero-gear.png` and `public/hero-students.png`. The students photo is illustrative, not real users. | None. |
| L13 | "Example, not a live listing" | `HeroPage.tsx:192` | yes | The card is static. | None. |

## About page

`app/(public)/about/page.tsx`.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| A1 | "Rent by the day or the week" | `about/page.tsx:15` | yes | Price is per day over any date range (`app/api/v1/rentals/route.ts:105`). | None. |
| A2 | "Earn money whenever another student needs them" | `about/page.tsx:20` | no | Checkout uses one platform Chapa key (`lib/chapa.ts:6`). No payout model, route or queue exists (decisions F5 to F7 are not built). | Remove until payouts exist, or say "An admin pays owners by hand." |
| A3 | "An admin verifies every account before it can rent or list, and payments go through Chapa" | `about/page.tsx:25` | yes | Same as L5 and L6. | None. |
| A4 | "Peer-to-peer rental platform built for university students" | `about/page.tsx:42-44` | partly | The platform lists its own items too. Nothing checks for students. | Mention platform items. |
| A5 | "A fraction of the cost of buying new" | `about/page.tsx:53-54` | n/a | Depends on listing prices. | Keep as opinion or drop. |
| A6 | Contact `support@unishare.com` | `about/page.tsx:90-94` | no | Nothing in the repo shows this domain or mailbox exists. | Use a mailbox you own and read. |
| A7 | "Get started free" | `about/page.tsx:102`, `app/(auth)/register/page.tsx:94` | yes | Registration charges nothing (`app/api/v1/auth/register/route.ts`). | None. |

## Terms

`app/(public)/terms/page.tsx`.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| T1 | "Register an account and verify your identity to use rental features" | `terms/page.tsx:8` | partly | The account and verification gate is real (L5). No identity is checked. An admin sets a flag. Fayda is not built. | "An admin must verify your account." Restore the identity wording when Fayda ships. |
| T2 | "Payments are processed securely through Chapa" | `terms/page.tsx:12` | yes | Hosted checkout. Webhooks are signature-checked (`lib/chapa.ts:19`). Amounts are re-verified with Chapa (`lib/chapa.ts:181`). Test: `tests/app/api/v1/payments/webhook/route.test.ts`. | None. |
| T3 | Rentals are "binding agreements between the renter and the owner" | `terms/page.tsx:12` | n/a | Legal wording. For platform items the owner is UniShare. | Have it reviewed. |
| T4 | "Deposits are refundable upon successful return" | `terms/page.tsx:12` | no | The deposit is added to one `totalPrice` (`app/api/v1/rentals/route.ts:105`, `prisma/schema.prisma:179`). Marking a rental returned moves no money. No refund code exists (PAY-10). | Say an admin refunds the deposit by hand, or remove it until refunds exist. |
| T5 | "We reserve the right to remove any listing" | `terms/page.tsx:16` | yes | Admin `DELETE` sets any item to `REMOVED` and audits it (`app/api/v1/admin/items/[id]/route.ts`). | None. |
| T6 | "All disputes between users must be resolved directly" | `terms/page.tsx:20` | n/a | True today: there is no dispute feature. It contradicts decisions H5 and H6 (admin review). | Update when disputes ship. |
| T7 | "Suspend or terminate accounts" | `terms/page.tsx:24` | partly | Admins can delete (anonymize) an account (`app/api/v1/admin/users/[id]/route.ts:48`) or unverify it. There is no suspended state. | "Remove accounts." |
| T8 | Governed by Ethiopian law | `terms/page.tsx:28` | n/a | Legal wording. | Have it reviewed. |

## Privacy

`app/(public)/privacy/page.tsx`.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| P1 | We collect "name, email address, phone number, and university affiliation" | `privacy/page.tsx:4` | partly | Name, email and phone are stored (`prisma/schema.prisma:68-93`). University is not collected. The list leaves out IP addresses (rate limits, `lib/rate-limit.ts`), error reports (Sentry), item photos (Cloudinary) and Vercel Analytics. | Drop "university affiliation". List what is really collected and who processes it. |
| P2 | We use data to "verify your identity" | `privacy/page.tsx:8` | partly | Same as T1. | "Verify your account." |
| P3 | "We do not sell your personal data" | `privacy/page.tsx:8` | n/a | Policy. Nothing in the code sells data. | None. |
| P4 | "Industry-standard encryption (TLS/SSL)" | `privacy/page.tsx:12` | partly | Inferred from Vercel serving HTTPS. Nothing in the repo sets it. | None, or say "HTTPS". |
| P5 | Passwords "hashed using bcrypt" | `privacy/page.tsx:12` | yes | `lib/bcrypt.ts`. Test: `tests/lib/bcrypt.test.ts`. | None. |
| P6 | "Essential cookies to keep you logged in" | `privacy/page.tsx:16` | yes | httpOnly `accessToken` and `refreshToken` cookies (`lib/auth.ts:46-56`). | None. |
| P7 | "No tracking cookies for advertising" | `privacy/page.tsx:16` | yes | No ad SDK in `package.json`. Vercel Analytics and Speed Insights run (`app/layout.tsx:99-100`); they are not ad trackers. | Name Vercel Analytics in the policy. |
| P8 | You can request "access to, correction of, or deletion of" your data | `privacy/page.tsx:55-56` | partly | Correction: `PATCH /api/v1/auth/me`. Deletion: `DELETE /api/v1/auth/me` (`lib/account-deletion.ts`, test `tests/lib/account-deletion.test.ts`). No data export. `privacy@unishare.com` is unverified (see A6). | Use a real mailbox. Say access is by email request. |

## Auth pages

`app/(auth)/layout.tsx` wraps login, register, forgot password and reset password.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| U1 | Testimonial from "Liya Mekonnen, Addis Ababa University" | `app/(auth)/layout.tsx:49-61` | no | No reviews or testimonials exist anywhere in the schema or code. | Remove. |
| U2 | "ID verified" badge | `app/(auth)/layout.tsx:69` | no | No ID check exists (see T1). | Remove. |
| U3 | "4.9 average rating" | `app/(auth)/layout.tsx:73` | no | No rating model or feature exists. | Remove. |
| U4 | Brand image alt text | `app/(auth)/layout.tsx:17` | yes | Matches `public/hero-students.png`. | None. |
| U5 | "Join the campus rental community in under a minute" | `app/(auth)/register/page.tsx:100` | partly | The form is short. "Campus" is not modelled (see L1). | "Create an account in under a minute." |
| U6 | "If an account exists with that email, we've sent a reset link" | `app/(auth)/forgot-password/page.tsx:75` | yes | Reset email via Resend (`app/api/v1/auth/forgot-password/route.ts:66`). In development without `RESEND_API_KEY` it is skipped (`lib/email.ts:15-16`). | None. |

## Item pages

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| I1 | "Dates held for 30 minutes" and "Pay within 30 minutes to keep the dates" | `app/(dashboard)/items/[id]/page.tsx:96`, `:397-398` | yes | `UNPAID_RENTAL_TTL_MS` is 30 minutes (`lib/rental-expiry.ts:5`). Test: `tests/lib/rental-expiry.test.ts`. | Update when decisions B1 to B3 (owner approval, 10-hour hold) ship. |
| I2 | "Refundable deposit" | `app/(dashboard)/items/[id]/page.tsx:268` | no | Same as T4. | "Deposit". |
| I3 | "Listed by" the owner's name | `app/(dashboard)/items/[id]/page.tsx:246-248` | yes | Owner name from the item query. | None. |
| I4 | "Generated" and "Demo listing" tags, "generated to test database speed" | `components/items/ItemProvenance.tsx:35`, `:55` | yes | Driven by `isSynthetic` and `isDemo`. | None. |

## Site metadata

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| S1 | "Rent and list ... with your university community" | `app/layout.tsx:18`, `app/manifest.ts:8` | partly | No university is modelled (see L1). | "Rent and list campus gear with other students." |
| S2 | "From your fellow students" | `app/opengraph-image.tsx:63-64` | partly | Platform items too (see L2). | Fine as a summary, or add "and UniShare". |
