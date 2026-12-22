# Claims register

Every factual claim the public pages make, and whether the code backs it. If a claim has no code behind it, change the page or remove the claim (decision D5, task LND-13). Review this file before every release.

- Line numbers in the landing, about, terms, privacy and auth sections are from commit `092b5f5` (LND-13). The other sections are from commit `2d27cbd`. Other work may move them.
- "Fixed (LND-13)" in the Change column marks a row whose page text changed in that pass.
- **Backed**: yes, no, or partly. "n/a" means a policy or opinion that code cannot prove.
- Slogans and headings with no factual content are left out.

## Summary of what the code does not back

1. "Refundable deposit" on the item page (I2). The deposit is charged inside one total. No code refunds it yet.
2. The Terms state the decided rental rules (T3, T5 to T9): owner approval, the 24 h and 10 h windows, condition checks, deposit refunds, commission and payouts. Most of that is being built now. The Terms say refunds and payouts are sent by hand. Recheck each row when its slice lands.
3. The contact address (A6, T12, P7) is not known to exist. The owner sets it in `lib/site.ts`.
4. Site metadata still says "university community" (S1).

Fixed in LND-13: the fake testimonial, "ID verified" badge and "4.9 average rating" (U1 to U3) are gone. "Earn money" (A2), "students in Addis Ababa" (L1) and "verify your identity" (T1, P2) now say what is true.

## Landing page

`components/hero/HeroPage.tsx` and `app/page.tsx`.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| L1 | Gear "at campuses in Addis Ababa" | `app/page.tsx:12`, `HeroPage.tsx:137-138` | yes | Each listing names a campus from a fixed list, all in Addis Ababa (`lib/campuses.ts:7-16`, `lib/validations.ts:103`). | Fixed (LND-13). Was "from students in Addis Ababa". |
| L2 | "Campus rentals between students, plus items we own" | `HeroPage.tsx:127` | partly | Users list items (`app/api/v1/items/route.ts`). The platform lists its own items (`Item.ownerType`). Nothing checks that a user is a student. | Fixed (LND-13). Was "student to student". |
| L3 | Cameras, calculators, furniture, event kit | `HeroPage.tsx:137`, `HeroPage.tsx:303-306` | yes | Categories Electronics, Academic, Furniture, Event Gear (`lib/utils/constants.ts:1-9`). | None. |
| L4 | Browse without an account | `app/page.tsx:12`, `HeroPage.tsx:138`, `HeroPage.tsx:254-255`, `HeroPage.tsx:358-359` | yes | `/items` and `GET /api/v1/items` are public (`proxy.ts:8-34`). Test: `tests/app/api/v1/items/route.test.ts:33`. | None. |
| L5 | "Every account must be verified before it can rent or list" | `HeroPage.tsx:29` | yes | 403 without verification on listing, renting and paying (`lib/verification.ts:7-19`). Fayda (behind `FAYDA_ENABLED`) or an admin verifies. | Fixed (LND-13). Was "an admin verifies each student". |
| L6 | "Pay through Chapa, not a transfer in a side chat" | `HeroPage.tsx:34`, `HeroPage.tsx:47` | yes | Chapa checkout in `lib/chapa.ts` and `app/api/v1/payments/initialize/route.ts`. Test: `tests/lib/chapa.test.ts`. | None. |
| L7 | "Filter by category and open a listing. No account needed." | `HeroPage.tsx:42` | yes | `category` query param (`app/api/v1/items/route.ts`). `/items/[id]` is public (`proxy.ts:59-65`). | None. |
| L8 | "Hand the item over at the campus and meeting point on the listing" | `HeroPage.tsx:52` | yes | Listings carry `campusId` and `meetingPoint` (`prisma/schema.prisma:167-170`). The item page shows them (`app/(dashboard)/items/[id]/page.tsx:281`). | Fixed (LND-13). Was "to a student with a verified account". |
| L9 | "Bring it back and the listing opens again" | `HeroPage.tsx:57` | yes | Recording the return sets `returnedAt`, and a returned rental blocks no dates (`lib/rentals/availability.ts`). Test: `tests/lib/rentals/actions.test.ts`. | None. |
| L10 | "Look through the listings" | `HeroPage.tsx:299` | yes | The catalogue is public. Demo and generated items are tagged (`components/items/ItemProvenance.tsx:35`). | Fixed (LND-13). Was "live listings". |
| L11 | "A verified account is required before a listing goes live" | `HeroPage.tsx:325-326` | yes | `app/api/v1/items/route.ts`, `lib/verification.ts:7-19`. | Fixed (LND-13). Was "an account". |
| L12 | Hero image alt text | `HeroPage.tsx:179`, `HeroPage.tsx:380` | yes | Both match `public/hero-gear.png` and `public/hero-students.png`. The students photo is illustrative, not real users. | None. |
| L13 | "Example, not a live listing" | `HeroPage.tsx:192` | yes | The card is static. | None. |

## About page

`app/(public)/about/page.tsx`.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| A1 | "Rent by the day or the week" | `about/page.tsx:16` | yes | Price is per day over any date range (`app/api/v1/rentals/route.ts`). | None. |
| A2 | "Set your own daily price and deposit. For now, our team sends owner payouts by hand." | `about/page.tsx:21` | partly | Owners set price and deposit (`lib/validations.ts:99-100`). No payout code exists yet. Manual weekly payouts are decided (F5, F6) and being built. | Fixed (LND-13). Was "earn money". Recheck when the payout queue ships. |
| A3 | "Every account must be verified before it can rent or list, and payments go through Chapa" | `about/page.tsx:26` | yes | Same as L5 and L6. | Fixed (LND-13). Was "an admin verifies". |
| A4 | "A rental platform for students at campuses in Addis Ababa", and UniShare lists its own items | `about/page.tsx:43-45` | partly | Campuses and platform items are real (L1, L2). Nothing checks for students. | Fixed (LND-13). Was "built for university students". |
| A5 | "Without buying it new" | `about/page.tsx:54` | n/a | Plain description. | Fixed (LND-13). Was "a fraction of the cost". |
| A6 | Contact address | `about/page.tsx:90-94` | no | Reads `SUPPORT_EMAIL` from `lib/site.ts:3`. Nothing in the repo shows that mailbox exists. | Fixed in one place (LND-13). The owner must set it to a mailbox they read. |
| A7 | "Get started free" | `about/page.tsx:102`, `app/(auth)/register/page.tsx:94` | yes | Registration charges nothing (`app/api/v1/auth/register/route.ts`). | None. |

## Terms

`app/(public)/terms/page.tsx`. Rewritten in LND-13 to state the rules in `docs/DECISIONS.md`. "Decided" in the Backed column marks a rule the team is building. Recheck those rows when each slice lands.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| T1 | Verification is required to list or request. Fayda where offered, or an admin by hand. One national ID per account. | `terms/page.tsx:10` | yes | `lib/verification.ts:7-19`. Fayda behind `FAYDA_ENABLED` (`lib/fayda/config.ts:53`). Unique `(provider, externalId)` (`prisma/schema.prisma:273`). Admin override: `app/api/v1/admin/users/[id]/verify/route.ts`. | Fixed (LND-13). Was "verify your identity". |
| T2 | Listings go live without review. The owner sets price and deposit. Each listing names a campus and meeting point. UniShare lists its own items. Admins remove listings. | `terms/page.tsx:14` | yes | `lib/validations.ts:95-106`, `Item.ownerType`, admin `DELETE /api/v1/admin/items/[id]`. | Fixed (LND-13). |
| T3 | The owner approves within 24 h or the request expires. Admins answer for platform items. Approval holds the dates for 10 h to pay. | `terms/page.tsx:18` | no (decided B1 to B4) | Today the renter pays first and unpaid rentals expire after 30 minutes (`lib/rental-expiry.ts:5`). | Being built. |
| T4 | Rent is days times daily price. The start date counts, the return date doesn't. The price is fixed at payment. Rent and deposit are paid together through Chapa. | `terms/page.tsx:18` | partly | Day count and Chapa checkout exist (`app/api/v1/rentals/route.ts`, `lib/chapa.ts`). The snapshot at payment (B7) is decided. | Fixed (LND-13). |
| T5 | Phone numbers shown after payment. The owner confirms handover and the renter has 24 h to object. Both confirm condition within 24 h of return. | `terms/page.tsx:22` | no (decided H1, H3, H5) | No handover or condition flow yet. | Being built. |
| T6 | Full deposit refund when both confirm. Admin review on disagreement or silence. Missing item: deposit to the owner after review. | `terms/page.tsx:26` | no (decided H5, H6) | No refund or dispute code yet. | Being built. Was "deposits are refundable upon return". |
| T7 | Cancellation before handover: full refund. No late fees. No refund for early return. One reschedule, then admin review. | `terms/page.tsx:30` | no (decided C1 to C4) | No refund code yet. No late fees exist. | Being built. |
| T8 | 10% commission on rent at completion, never on the deposit or on cancelled, declined or expired requests. The platform pays Chapa fees. | `terms/page.tsx:34` | no (decided F2, F4, C6) | No commission or fee records yet. | Being built. |
| T9 | Refunds and payouts sent by hand, payouts weekly, payout account before the first payout. Email only for payment events. | `terms/page.tsx:38` | no (decided F5 to F7, N1) | No refund or payout queue yet. Password reset emails also exist (U6). | Being built. |
| T10 | Admins review rentals that go wrong and can remove accounts | `terms/page.tsx:42` | partly | Admins can delete (anonymize) or unverify an account (`app/api/v1/admin/users/[id]/route.ts`). Dispute review is decided (H5, H6), not built. | Fixed (LND-13). Was "disputes resolved directly" and "suspend". |
| T11 | Governed by Ethiopian law | `terms/page.tsx:46` | n/a | Legal wording. | Have it reviewed. |
| T12 | Contact address | `terms/page.tsx:50` | no | `SUPPORT_EMAIL` from `lib/site.ts:3`. See A6. | The owner sets it. |

## Privacy

`app/(public)/privacy/page.tsx`. Rewritten in LND-13.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| P1 | We collect name, email, phone, optional campus, a bcrypt password hash, listings, item photos, rentals, payments and IP addresses | `privacy/page.tsx:6` | yes | `prisma/schema.prisma:90-117`, `lib/rate-limit.ts`, Cloudinary uploads. | Fixed (LND-13). Dropped "university affiliation". Added IPs and photos. |
| P2 | Fayda is in a test phase. We store the Fayda subject identifier, the environment and the time. Admins verify by hand with a reason, audited. | `privacy/page.tsx:10` | yes | `IdentityVerification` stores `externalId`, `environment`, `verifiedAt` (`prisma/schema.prisma:262-275`, written in `lib/fayda/flow.ts:150-153`). Reason required and audited (`app/api/v1/admin/users/[id]/verify/route.ts:23-66`). | Fixed (LND-13). Was "verify your identity". |
| P3 | We email for payments, refunds and password resets. We do not sell data. | `privacy/page.tsx:14` | partly | Password reset email exists (`app/api/v1/auth/forgot-password/route.ts`). Payment and refund emails are decided (N1). Nothing sells data. | Fixed (LND-13). |
| P4 | Phone shown to the other side after payment. Processors: Chapa, Cloudinary, Resend, Sentry, Vercel, Fayda. | `privacy/page.tsx:18` | partly | All processors are in `package.json` or `lib/fayda`. Phone after payment is decided (H3), not built. | Fixed (LND-13). |
| P5 | Served over HTTPS. Passwords hashed with bcrypt. | `privacy/page.tsx:22` | yes | `lib/bcrypt.ts`, test `tests/lib/bcrypt.test.ts`. HTTPS from Vercel. Cookies are `secure` in production (`lib/auth.ts:48`). | Fixed (LND-13). Was "industry-standard encryption". |
| P6 | Essential cookies only. No advertising trackers. | `privacy/page.tsx:26` | yes | httpOnly session cookies (`lib/auth.ts:46-57`). No ad SDK. Vercel Analytics and Speed Insights (`app/layout.tsx:99-100`) are named in P4. | None. |
| P7 | Correct details in your profile. Copy or deletion by email. Deletion removes name, email and phone and keeps rental and payment records. | `privacy/page.tsx:62-75` | yes | `PATCH /api/v1/auth/me` (`lib/hooks/useAuth.ts:167`). `lib/account-deletion.ts`. No self-serve delete or export, so both are by email. | Fixed (LND-13). Address from `lib/site.ts:3` (see A6). |

## Auth pages

`app/(auth)/layout.tsx` wraps login, register, forgot password and reset password.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| U1 | Testimonial from "Liya Mekonnen, Addis Ababa University" | removed | n/a | No reviews or testimonials exist. | Fixed (LND-13): removed. Test: `tests/components/auth/auth-layout.test.tsx`. |
| U2 | "ID verified" badge | removed | n/a | Replaced by U7. | Fixed (LND-13): removed. |
| U3 | "4.9 average rating" | removed | n/a | No rating model exists. | Fixed (LND-13): removed. |
| U4 | Brand image alt text | `app/(auth)/layout.tsx:17` | yes | Matches `public/hero-students.png`. | None. |
| U5 | "Join the campus rental community in under a minute" | `app/(auth)/register/page.tsx:100` | partly | The form is short. Campus is now modelled but not asked at sign-up. | Outside LND-13 scope. |
| U6 | "If an account exists with that email, we've sent a reset link" | `app/(auth)/forgot-password/page.tsx:75` | yes | Reset email via Resend (`app/api/v1/auth/forgot-password/route.ts:66`). In development without `RESEND_API_KEY` it is skipped (`lib/email.ts:15-16`). | None. |
| U7 | "Rent gear from other students and from UniShare, or list what you are not using" and "Only verified accounts can rent or list" | `app/(auth)/layout.tsx:45-52` | yes | Same as L2 and L5. | Added in LND-13. |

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
