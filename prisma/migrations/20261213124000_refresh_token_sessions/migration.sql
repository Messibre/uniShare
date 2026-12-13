-- SEC-08: store a hash of each refresh token instead of the token, and group
-- rotations of one login into a session.
--
-- Existing rows are backfilled, so people who are signed in stay signed in:
-- tokenHash is the hex SHA-256 of the UTF-8 token, the same value the app
-- computes, and each existing token becomes its own session.

ALTER TABLE "uniShare"."refresh_tokens"
  ADD COLUMN "tokenHash" TEXT,
  ADD COLUMN "sessionId" TEXT,
  ADD COLUMN "rotatedAt" TIMESTAMP(3);

UPDATE "uniShare"."refresh_tokens"
SET "tokenHash" = encode(sha256(convert_to("token", 'UTF8')), 'hex'),
    "sessionId" = "id";

ALTER TABLE "uniShare"."refresh_tokens"
  ALTER COLUMN "tokenHash" SET NOT NULL,
  ALTER COLUMN "sessionId" SET NOT NULL;

DROP INDEX "uniShare"."refresh_tokens_token_key";
ALTER TABLE "uniShare"."refresh_tokens" DROP COLUMN "token";

CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "uniShare"."refresh_tokens"("tokenHash");
CREATE INDEX "refresh_tokens_sessionId_idx" ON "uniShare"."refresh_tokens"("sessionId");
