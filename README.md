# UniShare

UniShare is a rental marketplace for students in Addis Ababa. Students list gear they are not using (cameras, calculators, furniture, event kit) and rent gear from each other. The platform also lists its own items. Anyone can browse. An account is needed to rent or list, and an admin must verify the account first. Payment goes through Chapa.

Product decisions and the reasons for them live in [docs/DECISIONS.md](docs/DECISIONS.md). Every claim the public pages make is checked against the code in [docs/CLAIMS.md](docs/CLAIMS.md).

## Stack

| Part | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript |
| Database | Postgres through Prisma 7. All tables live in the Postgres schema `uniShare`. |
| Auth | JWT access and refresh tokens in httpOnly cookies, bcrypt password hashes |
| Payments | Chapa hosted checkout, with a signed webhook and a callback that re-verifies |
| Images | Cloudinary |
| Rate limiting | Upstash Redis (in-memory in development and tests) |
| Email | Resend |
| Errors | Sentry |
| Hosting | Vercel, with a daily cron (see `vercel.json`) |

## Where things are

| Path | What it holds |
|---|---|
| `app/` | Pages and route handlers. The API is under `app/api/v1/`. `app/api/health` pings the database. |
| `proxy.ts` | Next.js 16 proxy (the old middleware). Decides which routes are public and applies the rate limit. |
| `lib/` | Server logic: auth, Chapa, rental expiry, env checks, React Query hooks. |
| `components/` | UI. `components/ui/` holds the shadcn parts. |
| `prisma/` | `schema.prisma`, the migrations, and the demo seed (`seed-demo.ts`, `demo-items.json`). |
| `tests/` | Vitest suites. They mirror `app/`, `lib/` and `components/`. |

## Run it locally

You need Node 22 (the version CI uses) and a Postgres database you own.

1. `npm ci`
2. `cp .env.example .env`, then fill in the values (see the next section).
3. `npx prisma generate`. This writes the client to `lib/generated/prisma`, which git ignores.
4. `npx prisma migrate deploy` to create the tables in your database.
5. Optional: `DEMO_USER_PASSWORD=... npm run seed:demo` loads 50 demo listings, four demo owners and three demo rentals. It needs `CLOUDINARY_URL` too.
6. `npm run dev`, then open http://localhost:3000.

### Where env vars go

- The Prisma CLI reads only `.env`. `prisma.config.ts` imports `lib/env.ts`, so every Prisma command needs all five required vars in `.env`, not only `DATABASE_URL`. A missing var's error message says so.
- `next dev` reads `.env.local` first, then `.env`.

### Env vars

Names only. Never commit values.

Required. `lib/env.ts` refuses to start without them:

| Name | Notes |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | At least 32 characters each, and different from each other |
| `APP_BASE_URL` | The site's own URL |
| `CHAPA_SECRET_KEY` | Chapa API key (test key in development) |

Optional:

| Name | What happens without it |
|---|---|
| `CHAPA_WEBHOOK_SECRET` | Every Chapa webhook is rejected. The callback still confirms payments. |
| `NEXT_PUBLIC_APP_BASE_URL` | Server-side API calls in `lib/api-client.ts` go to http://localhost:3000 |
| `CLOUDINARY_URL`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Image upload and the demo seed do not work |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Rate limits use memory. Production refuses to run without them. |
| `RESEND_API_KEY` | Emails are skipped in development and fail elsewhere |
| `EMAIL_FROM` | Mail is sent from the default address in `lib/email.ts` |
| `CRON_SECRET` | The expire-rentals cron rejects every call |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry is off |
| `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | Source maps are not uploaded at build time |
| `DATABASE_POOL_MAX` | Each server opens 1 database connection. Raise it only if the database allows more. |
| `LOG_LEVEL` | Defaults apply |
| `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION` | No Search Console or Bing tag |
| `DEMO_USER_PASSWORD` | Used only by `npm run seed:demo` |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | `prisma generate`, then `next build` |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | All Vitest projects, once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:coverage` | Tests with a v8 coverage report |
| `npm run test:ui` | Vitest UI |
| `npm run test:backend` | `tests/lib` and `tests/app/api` |
| `npm run test:hooks` | `tests/lib/hooks` |
| `npm run test:components` | `tests/components` |
| `npm run seed:demo` | Upsert the demo data (see above). Refuses `NODE_ENV=production` unless you pass `--confirm-production`. |

## Tests

`vitest.config.ts` defines three projects:

- `backend` (Node): `tests/lib`, `tests/app/api`
- `hooks` (jsdom): `tests/lib/hooks`
- `frontend` (jsdom): `tests/components`. Its config also matches page tests under `tests/app/(auth)` and `tests/app/(dashboard)`, but those folders do not exist yet.

The tests mock Prisma (`tests/lib/__mocks__/prisma.ts`) and set their own env vars in `tests/test/setup.ts`. `npm test` needs no database and no `.env`.

## CI/CD

- `.github/workflows/ci.yml` runs on pushes to `main` and `develop` and on pull requests to `main`. It installs, generates the Prisma client, runs `prisma migrate deploy` against the test database in the `DATABASE_URL` secret, runs `npm test`, then `npm run build`.
- `.github/workflows/cd.yml` runs on pushes to `main`. It builds and deploys to Vercel production. It does **not** migrate the production database. Run `npx prisma migrate deploy` against production yourself before a deploy that needs a new migration.
