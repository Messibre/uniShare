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

Fixed in LND-13: the fake testimonial, "ID verified" badge and "4.9 average rating" (U1 to U3) are gone. "Earn money" (A2), "students in Addis Ababa" (L1) and "verify your identity" (T1, P2) now say what is true.

## Landing page

`components/landing/LandingPage.tsx`, `components/landing/GearBoard.tsx` (the board and its six steps) and `app/page.tsx`. The board is captioned "An example week" and the receipt "Example". Both read their numbers from `components/landing/example.ts`; test: `tests/components/landing/example.test.ts`.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| L1 | Gear rental "on campuses in Addis Ababa", and the list of campuses | hero, "You meet at a campus" | yes | The list is `lib/campuses.ts`, all in Addis Ababa. Counts are published listings without generated ones (`lib/landing.ts`). | Rewritten in the redesign. |
| L2 | Cameras, calculators, furniture, event kit | hero, `app/page.tsx` | yes | Categories in `lib/utils/constants.ts`. | None. |
| L3 | Browse without an account | `app/page.tsx`, "Who can rent or list?" | yes | `/items` and `/items/[id]` are public (`proxy.ts`). Test: `tests/lib/proxy-pages.test.ts`. | None. |
| L4 | "Listed right now" | listings | yes | Published rows from the database, cached for minutes. Demo rows keep the "Demo listing" tag; generated rows never show (`lib/landing.ts`). | New. |
| L5 | Asking costs nothing. The owner has 24 hours to answer. No answer ends the request. | steps 1 and 2, questions | yes | B1, B2. `REQUEST_RESPONSE_MS` in `lib/rentals/transitions.ts`. | New. |
| L6 | A yes holds the days. The renter has 10 hours to pay, or until the first day if sooner. | steps 2 and 3 | yes | B3. `HOLD_MS` and `holdExpiry` in `lib/rentals/transitions.ts`. | New. |
| L7 | Rent and deposit are paid together through Chapa | step 3, receipt | yes | F1. `lib/chapa.ts`, `app/api/v1/payments/initialize/route.ts`. | None. |
| L8 | Phone numbers are shown after payment. The owner hands the item over. | step 4, "You meet at a campus" | yes | H1, H3. | New. |
| L9 | Every listing names its campus and a meeting point | "You meet at a campus" | yes | H2. Required in `lib/validations.ts`. | None. |
| L10 | The return day isn't charged | step 5 | yes | B6. | New. |
| L11 | Both confirm the item is fine and the full deposit goes back. Otherwise an admin decides. | step 6, questions | yes | H5. `lib/settlement/settle.ts`. | New. |
| L12 | UniShare takes 10% of the rent, never of the deposit | receipt | yes | F2. `COMMISSION_BASIS_POINTS` in `lib/settlement/settle.ts`. | New. |
| L13 | Refunds and owner payouts are sent by hand for now | receipt | yes | F5. Admin "money to send" queue. | New. |
| L14 | Cancel before you meet: rent and deposit back in full, whoever cancels | questions | yes | C1. | New. |
| L15 | No late fee. Reminders, then an admin. | questions | yes | C2. | New. |
| L16 | An account must be verified first, by Fayda where offered or by an admin | questions | yes | V1, V7. `lib/verification.ts`. | Reworded. |
| L17 | The first day is tomorrow at the earliest | questions | yes | B6. | New. |

## About page

`app/(public)/about/page.tsx`. Rewritten in the redesign.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| A1 | UniShare rents gear on campuses in Addis Ababa and lists some items of its own | page intro | yes | L1. `Item.ownerType`. | Rewritten. |
| A2 | The four time limits: 24 hours to answer, 10 hours (or the first day) to pay, 24 hours to object to the handover, 24 hours for the condition | time limits | yes | `lib/rentals/transitions.ts`. The page's numbers are tested against it. | New. |
| A3 | Rent and deposit stay with UniShare until the item is back | "What UniShare does" | yes | F1. `lib/settlement/settle.ts`. | New. |
| A4 | An admin decides when two sides disagree, and answers for UniShare's own items | "What UniShare does" | yes | `lib/rentals/outcomes.ts`, `actorFor` in `lib/rentals/transitions.ts`. | New. |
| A5 | No refund for unused days. No added days. | "What it does not do", "Not finished yet" | yes | C3, M6. There is no code path for either. | New. |
| A6 | Contact address | "Ask us" | no | `SUPPORT_EMAIL` in `lib/site.ts`. Nothing in the repo shows that mailbox exists. | The owner must set it to a mailbox they read. |
| A7 | Refunds and weekly payouts are sent by hand. Fayda is in a test phase with a sandbox badge. | "Not finished yet" | yes | F5, F6. `lib/settlement/send.ts`, `lib/verification.ts`. | Rewritten. |

## Terms

`app/(public)/terms/page.tsx`. Rewritten in LND-13 to state the rules in `docs/DECISIONS.md`. "Decided" in the Backed column marks a rule the team is building. Recheck those rows when each slice lands.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| T1 | Verification is required to list or request. Fayda where offered, or an admin by hand. One national ID per account. | `terms/page.tsx:10` | yes | `lib/verification.ts:7-19`. Fayda behind `FAYDA_ENABLED` (`lib/fayda/config.ts:53`). Unique `(provider, externalId)` (`prisma/schema.prisma:273`). Admin override: `app/api/v1/admin/users/[id]/verify/route.ts`. | Fixed (LND-13). Was "verify your identity". |
| T2 | Listings go live without review. The owner sets price and deposit. Each listing names a campus and meeting point. UniShare lists its own items. Admins remove listings. | `terms/page.tsx:14` | yes | `lib/validations.ts:95-106`, `Item.ownerType`, admin `DELETE /api/v1/admin/items/[id]`. | Fixed (LND-13). |
| T3 | The owner approves within 24 h or the request expires. Admins answer for platform items. Approval holds the dates for 10 h to pay, or until the start date if that is sooner. | Requests and payment | yes | `REQUEST_RESPONSE_MS`, `HOLD_MS`, `holdExpiry` in `lib/rentals/transitions.ts`. | Start date added in the redesign. |
| T4 | Rent is days times daily price. The start date counts, the return date does not. Price, deposit and dates are fixed once you pay. Rent and deposit are paid together through Chapa. | Requests and payment | yes | `rentalPrice` in `lib/money.ts`, `app/api/v1/payments/initialize/route.ts`. | Evidence updated in the redesign. |
| T5 | Phone numbers after payment. The owner confirms the handover and the renter has 24 h to object. Both confirm the condition within 24 h of the return. | Handover and return | yes | `sharesPhoneNumbers` and the limits in `lib/rentals/transitions.ts`, `lib/rentals/reports.ts`. | Evidence updated in the redesign. |
| T6 | Full deposit back when both confirm. An admin reviews a disagreement or silence. A missing item: the deposit goes to the owner after review. | Deposits | yes | `lib/rentals/disputes.ts`, `lib/settlement/settle.ts`. | Evidence updated in the redesign. |
| T7 | Cancellation before the handover: full refund. No late fees. No refund for an early return. One reschedule, then an admin review. | Cancellations and late returns | yes | `settleCancellation` in `lib/settlement/settle.ts`, `lib/rentals/reports.ts`. No code charges a late fee. | Evidence updated in the redesign. |
| T8 | 10% of the rent at completion, never of the deposit or of cancelled, declined or expired requests. The platform pays Chapa fees. | Fees | yes | `lib/commission.ts`, `lib/settlement/settle.ts`. | Evidence updated in the redesign. |
| T9 | Refunds and payouts sent by hand, payouts weekly, payout account before the first payout. Email for a payment received and a refund sent. | Refunds and payouts | yes | `lib/settlement/send.ts`, `lib/email.ts`, `/admin/money`. | Evidence updated in the redesign. |
| T10 | Admins review rentals that go wrong and can remove accounts | Disputes and liability | yes | `/admin/disputes`, `lib/rentals/disputes.ts`, `app/api/v1/admin/users/[id]/route.ts`. | Evidence updated in the redesign. |
| T11 | Governed by Ethiopian law | `terms/page.tsx:46` | n/a | Legal wording. | Have it reviewed. |
| T12 | Contact address | `terms/page.tsx:50` | no | `SUPPORT_EMAIL` from `lib/site.ts:3`. See A6. | The owner sets it. |

## Privacy

`app/(public)/privacy/page.tsx`. Rewritten in LND-13.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| P1 | We collect name, email, phone, optional campus, a bcrypt password hash, listings, item photos, rentals, payments, payout account, problem reports and IP addresses | what we collect | yes | `prisma/schema.prisma` (`User`, `PayoutAccount`, `Dispute`), `lib/rate-limit.ts`. | Payout account and reports added in the redesign. |
| P2 | Fayda is in a test phase. We store the Fayda subject identifier, the environment and the time. Admins verify by hand with a reason, audited. | `privacy/page.tsx:10` | yes | `IdentityVerification` stores `externalId`, `environment`, `verifiedAt` (`prisma/schema.prisma:262-275`, written in `lib/fayda/flow.ts:150-153`). Reason required and audited (`app/api/v1/admin/users/[id]/verify/route.ts:23-66`). | Fixed (LND-13). Was "verify your identity". |
| P3 | We email for payments, failed payments, refunds and password resets. We do not sell data. | how we use it | yes | `lib/email.ts`, `app/api/v1/payments/webhook/route.ts`, `lib/settlement/send.ts`. Nothing sells data. | Failed payments added in the redesign. |
| P4 | Name and email shown to the other side from the first request, phone after payment. Chapa gets name, email and phone. Processors: Chapa, Cloudinary, Resend, Sentry, Upstash, Vercel, Fayda. | who sees it | yes | `sharesPhoneNumbers`, `app/api/v1/payments/initialize/route.ts`, `package.json`, `lib/rate-limit.ts`. The database host is not named: the repo does not say who it is. | Upstash and the Chapa fields added in the redesign. |
| P5 | Served over HTTPS. Passwords hashed with bcrypt. | `privacy/page.tsx:22` | yes | `lib/bcrypt.ts`, test `tests/lib/bcrypt.test.ts`. HTTPS from Vercel. Cookies are `secure` in production (`lib/auth.ts:48`). | Fixed (LND-13). Was "industry-standard encryption". |
| P6 | Essential cookies only, plus account details kept in the browser. No advertising trackers. | cookies | yes | `lib/auth.ts`, `lib/stores/auth-store.ts`. Vercel Analytics gets addresses without tokens or searches (`lib/analytics-url.ts`). | Browser storage added in the redesign. |
| P7 | Correct details in the profile. Copy or deletion by email. Deletion also covers the payout account, the Fayda record and listings; rental and payment records stay. | your choices | yes | `PATCH /api/v1/auth/me`, `lib/account-deletion.ts`. Address: see A6. | Reworded in the redesign. |

## Auth pages

`app/(auth)/`. The invented testimonial, "ID verified" badge and rating stay out; test: `tests/components/auth/auth-layout.test.tsx`.

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| U1 | An account must be verified before it can rent or list, with Fayda where offered or by an admin | register | yes | V1. `lib/verification.ts`. | New. |
| U2 | The other side sees the phone number only after payment | register | yes | H3. | New. |
| U3 | The reset link lasts 1 hour, works once, and only the newest works | forgot-password | yes | `app/api/v1/auth/forgot-password/route.ts`. | New. |
| U4 | "If an account uses that email", a link was sent | forgot-password | yes | Reset email through Resend. Skipped in development without `RESEND_API_KEY`. | Reworded. |
| U5 | The drawing of a held week | auth layout | yes | B1, B3. Same story as the landing board. | New. |

## Item pages

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| I1 | The owner has 24 hours to answer and nothing is paid. You then have 10 hours to pay, or until the first day if that is sooner. | `components/items/Booking.tsx` | yes | B1 to B3. `REQUEST_RESPONSE_MS`, `HOLD_MS`, `holdExpiry` in `lib/rentals/transitions.ts`. | Replaces the 30-minute hold in the redesign. |
| I2 | You get the deposit back when both sides confirm the item is fine | `components/items/ItemPanel.tsx` | yes | H5. `lib/settlement/settle.ts`. | Was "Refundable deposit". |
| I3 | "Listed by" the owner's name | `components/items/ItemPage.tsx` | yes | Owner name from the item query. | None. |
| I4 | "Generated" and "Demo listing" tags, "generated to test database speed. There is no real one to rent." | `components/items/ItemProvenance.tsx` | yes | Driven by `isSynthetic` and `isDemo`. The page does not offer to rent a generated item; the API still would. | Reworded. |
| I5 | You see the owner's phone number after paying | `components/items/Booking.tsx` | yes | H3. `sharesPhoneNumbers`. | New. |
| I6 | Only people who are signed in see the meeting point | `components/items/ListingForm.tsx` | yes | `GET /api/v1/items/[id]` leaves it out otherwise. | New. |
| I7 | What an owner earns from 3 days, less UniShare's 10% | `components/items/ListingForm.tsx` | yes | F2. `lib/commission.ts`, the rate the ledger uses. | New. |

## Rental, dashboard, profile and settings

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| R1 | You earn the rent of completed rentals, less UniShare's 10%. Our team sends it by hand once a week. | `components/dashboard/EarningsSlip.tsx` | yes | F2, F5, F7. `lib/settlement/settle.ts`. | New. |
| R2 | On a cancellation before the handover you get rent and deposit back. Our team sends refunds by hand. | `components/rentals/moves.ts` | yes | C1. `settleCancellation`. | New. |
| R3 | There is no late fee | `components/rentals/turn.ts` | yes | C2. No code charges one. | New. |
| R4 | Admins see how many paid rentals an owner cancelled | `components/rentals/moves.ts` | yes | `GET /api/v1/admin/money`. | New. |
| R5 | Changing your password signs you out on every device within 15 minutes | `app/(dashboard)/settings/page.tsx` | yes | `app/api/v1/auth/password/route.ts`, `ACCESS_EXPIRY` in `lib/auth.ts`. | New. |
| R6 | "For now an admin verifies accounts by hand." | `components/identity/FaydaVerification.tsx` | yes | Shown only when Fayda is not set up. | New. |

## Site metadata

| # | Claim | Where | Backed | Evidence | Change |
|---|---|---|---|---|---|
| S1 | "Rent and list campus gear by the day in Addis Ababa. Meet on campus, pay through Chapa." | `app/layout.tsx`, `app/manifest.ts` | yes | L1, L7, L9. | Fixed in the redesign. Was "with your university community". |
| S2 | "Campus gear in Addis Ababa" | `app/opengraph-image.tsx` | yes | L1. | Fixed in the redesign. Was "from your fellow students". |
| S3 | The rental rules in the summary for AI agents | `app/llms.txt/route.ts` | yes | B1 to B6, C1, F1, F2, H5, V1. Same evidence as L5 to L17. | New. |
| S4 | An item's price, campus and photo in search results and shared links. Demo items say "Demo item." | `lib/item-seo.ts` | yes | Read from the item. Offer data only for real, published items. Test: `tests/lib/item-seo.test.ts`. | New. |
| S5 | The details in our emails: dates, amounts, refunds sent by hand | `lib/email.ts` | yes | Filled from the rental, the payment and the refund. F5. | Reworded in the redesign. |
