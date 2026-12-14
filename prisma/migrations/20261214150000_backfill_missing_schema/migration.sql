-- EndUsers.deletedAt and password_reset_tokens exist in the schema and on
-- production, but no migration ever created them (they were pushed directly).
-- A database built from migrations alone (CI, a fresh test database) lacked
-- them. IF NOT EXISTS makes this a no-op where they already exist.
ALTER TABLE "uniShare"."EndUsers" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "uniShare"."password_reset_tokens" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "password_reset_tokens_token_key" ON "uniShare"."password_reset_tokens"("token");
