# Decisions

Product decisions for UniShare, with the reason for each. Source: the rental lifecycle spec (Draft 1.1, 18 Dec 2026) and the product owner's answers on 18 Dec 2026. A decision changes only by editing this file.

Status: **Decided**, **Default** (recommended in the spec and accepted), or **Open**.

## Marketplace

| # | Decision | Status | Why |
|---|---|---|---|
| M1 | Rentals only. No free borrowing. | Decided | One flow to build and explain. |
| M2 | Any verified user can be a lender in one rental and a borrower in another. Roles belong to the rental, not the account. | Decided | Students do both. |
| M3 | Verified users publish listings without admin approval. Admins remove or restrict listings after reports. | Decided | Fast listing; moderation where it is needed. |
| M4 | The platform lists its own items. Admins create and manage them. | Decided | Lets the catalogue start with stock. |
| M5 | One unit per listing. No multi-unit inventory. | Decided | Overlap rules stay simple. |
| M6 | Extensions are not in the MVP. | Decided | They need a second payment flow. |

## Verification

| # | Decision | Status | Why |
|---|---|---|---|
| V1 | Verification is required to publish a listing and to request a rental. | Decided | Trust between strangers. |
| V2 | Fayda (eSignet, OpenID Connect) is the verification provider. It is the first thing we build. | Decided | Automatic, national ID backed. |
| V3 | Users already verified by an admin stay verified. They are recorded as verified by admin. | Decided | No disruption for existing users. |
| V4 | One national ID can verify only one account. | Default | Stops duplicate accounts. |
| V5 | A Fayda timeout or error never marks anyone verified. | Default | Fail closed. |
| V6 | While Fayda runs in its sandbox, the badge says "Verified (Fayda sandbox)". | Default | Sandbox identities are test data. |
| V7 | Admins can still verify or unverify by hand as an override: a reason is required, the change is audited, and the method is recorded as ADMIN_MANUAL. | Decided | A recovery path when Fayda is down or wrong, without a silent bypass. |

## Booking flow

| # | Decision | Status | Why |
|---|---|---|---|
| B1 | The owner approves first, then the borrower pays. (Was D1.) | Decided | Nobody pays for a booking the owner never agreed to, so there is nothing to refund when an owner says no. |
| B2 | The owner has 24 hours to approve or decline. No answer: the request expires. | Decided | Borrowers aren't left waiting. |
| B3 | Approval holds the dates. The borrower has 10 hours to pay. Unpaid: the hold is released. | Decided | Dates are never blocked for long. |
| B4 | Platform-item requests go to the admins, with the same 24 hours. 3 to 4 admins share the queue. | Decided | At least one is usually active. |
| B5 | The owner sets the daily price and the deposit. Rental fee = billable days × daily price. | Decided | Simple pricing. |
| B6 | Start date counts, return date doesn't. Minimum one day. No same-day rentals. | Default | Return day isn't charged. Matches today's code. |
| B7 | Price, deposit, dates and policy version are copied onto the rental when the borrower pays. Later listing edits never change it. | Default | The deal can't change after payment. |
| B8 | Two holds or bookings can never overlap for the same item. The database enforces this. | Decided | Correct under concurrent approvals, not just in the UI. |

## Handover and return

| # | Decision | Status | Why |
|---|---|---|---|
| H1 | The lender confirms the handover. The borrower has 24 hours to object. | Decided | One tap normally, still a record if something went wrong. |
| H2 | Each listing has a campus and a free-text meeting point. | Decided | Answers "where do we meet". |
| H3 | Phone numbers are shown to the other party only after payment. | Decided | Privacy before commitment. |
| H4 | Photos at handover and return are optional in the MVP. | Decided | Less friction; evidence still possible. |
| H5 | Both parties confirm the returned item's condition, within 24 hours of the return. Agreement: full deposit refund. Disagreement or silence: admin review. Silence is never consent. | Decided / Default | Deposits are neither auto-kept nor locked forever. |
| H6 | A missing item (never returned): after admin review, the deposit goes to the lender. Audited. | Decided | Compensates the lender with a human check. |

## Money

| # | Decision | Status | Why |
|---|---|---|---|
| F1 | Checkout charges rental fee + deposit. They are recorded separately. | Decided | They have different lifecycles. |
| F2 | Commission is 10% of the rental fee, taken from the lender's earnings only when the rental is completed. The deposit is never commissioned. (Was D2.) | Decided | Paid only for rentals that happened. |
| F3 | Platform items earn rental revenue for the platform. No commission or payout is created for them. | Decided | No paying ourselves. |
| F4 | The platform pays Chapa's fees. Recorded separately, never taken from the commission or the lender. | Decided | Clear prices for both sides. |
| F5 | Refunds and lender payouts are manual for now: the app records what is owed in an admin "money to send" queue; an admin sends it and marks it done. | Decided | Chapa test mode supports neither. Automate later. |
| F6 | Payouts run as a weekly batch. | Decided | Easier to reconcile by hand. |
| F7 | Lenders enter a payout account before their first payout. | Decided | Not needed until money is owed. |
| F8 | Money is stored in exact units, never floating point. Commission is rounded once, half up. | Default | No rounding drift. |
| F9 | Every money movement is an append-only ledger entry. Mistakes are corrected with new entries. | Default | A full history for reconciliation. |
| F10 | Holding deposits: legal and licensing check. | **Open** | No real money moves yet. The owner confirms before going live. |

## Cancellations and late returns

Accepted as written in the spec's MVP policy (section 13.2):

| # | Decision | Status |
|---|---|---|
| C1 | Any cancellation before handover, by either side: full refund of rent and deposit. | Default |
| C2 | No late fees. Overdue rentals get reminders and admin escalation. | Default |
| C3 | Early return: no refund for unused days. | Default |
| C4 | No-show: one reschedule, then admin review. Nothing is forfeited automatically. | Default |
| C5 | Lenders who cancel paid bookings: no automatic penalty. Admins see a cancellation count per lender. | Decided |
| C6 | No commission on cancelled, rejected or expired rentals. | Default |

## Notifications

| # | Decision | Status |
|---|---|---|
| N1 | Email only for payment events (payment received, refund sent). Everything else is in-app. | Decided |
| N2 | The read-only demo admin may mark their own notifications read. It changes nothing on the platform; every other write stays refused. | Decided |

## Data design

Database design is the engineering team's call, not the spec's (section 15 is a concept, not a schema):

- One `Rental` row carries the request, hold and booking stages through its status, with `holdExpiresAt` and per-stage timestamps. The spec's request, hold and booking stay distinct as states, not as separate tables.
- Separate tables where lifecycles differ: payments, refunds, disputes, ledger entries, payouts.
- A Postgres exclusion constraint stops overlapping holds and bookings for the same item (B8).
- The actual return time is its own column; the agreed end date never changes.
- Whether an item is free on given dates comes only from rentals and availability blocks. Whether it is shown and takes requests is `listingStatus`. The old `Item.status` (AVAILABLE, RENTED, MAINTENANCE, REMOVED) was dropped in migration 20261221140000: its RENTED flag went stale, and its other values duplicated `listingStatus`.
