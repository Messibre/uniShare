-- CAMP-01 / CAMP-03. Nullable columns are added without a table rewrite.
-- Foreign keys are added NOT VALID (short lock) and validated separately
-- (scans without blocking writes). Generated items keep campusId NULL.
SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "uniShare"."campuses" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT,
    "city" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "campuses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "campuses_name_key" ON "uniShare"."campuses"("name");

ALTER TABLE "uniShare"."EndUsers" ADD COLUMN IF NOT EXISTS "campusId" TEXT;
ALTER TABLE "uniShare"."items" ADD COLUMN IF NOT EXISTS "campusId" TEXT;

ALTER TABLE "uniShare"."EndUsers"
  ADD CONSTRAINT "EndUsers_campusId_fkey" FOREIGN KEY ("campusId")
  REFERENCES "uniShare"."campuses"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
ALTER TABLE "uniShare"."EndUsers" VALIDATE CONSTRAINT "EndUsers_campusId_fkey";

ALTER TABLE "uniShare"."items"
  ADD CONSTRAINT "items_campusId_fkey" FOREIGN KEY ("campusId")
  REFERENCES "uniShare"."campuses"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
ALTER TABLE "uniShare"."items" VALIDATE CONSTRAINT "items_campusId_fkey";
