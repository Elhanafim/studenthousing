-- AlterEnum
ALTER TYPE "CollectionJobType" ADD VALUE 'DISCOVER_LEADS';
ALTER TYPE "CollectionJobType" ADD VALUE 'COLLECT_URL';
ALTER TYPE "CollectionJobType" ADD VALUE 'COLLECT_IMAGES';
ALTER TYPE "CollectionJobType" ADD VALUE 'CAPTURE_SCREENSHOTS';

-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('DISCOVERED', 'COLLECTING', 'DRAFT_CREATED', 'PENDING_REVIEW', 'NEEDS_CORRECTION', 'PERMISSION_PENDING', 'APPROVED', 'PUBLISHED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ListingOrigin" AS ENUM ('COLLECTOR', 'SEARCH_LEAD', 'MANUAL');

-- CreateEnum
CREATE TYPE "PublicationMode" AS ENUM ('FULL_LISTING', 'DISCOVERY_CARD');

-- CreateEnum
CREATE TYPE "ImageOrigin" AS ENUM ('SOURCE', 'ADMIN_UPLOAD', 'PARTNER');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('RUNNING', 'PAUSED', 'ASSESSING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SessionTrigger" AS ENUM ('MANUAL', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "ScreenshotMethod" AS ENUM ('ADMIN_UPLOAD', 'AGENT_CAPTURE');

-- AlterTable
ALTER TABLE "CollectionJob" ADD COLUMN     "sessionId" TEXT;

-- AlterTable
ALTER TABLE "ExternalListing" ADD COLUMN     "adminOverrides" JSONB,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "draftReason" TEXT,
ADD COLUMN     "draftStatus" "DraftStatus" NOT NULL DEFAULT 'DRAFT_CREATED',
ADD COLUMN     "firstSessionId" TEXT,
ADD COLUMN     "lastSessionId" TEXT,
ADD COLUMN     "origin" "ListingOrigin" NOT NULL DEFAULT 'COLLECTOR',
ADD COLUMN     "publicationMode" "PublicationMode",
ADD COLUMN     "sitePublishedAt" TIMESTAMP(3),
ADD COLUMN     "sitePublishedById" TEXT,
ADD COLUMN     "verificationRequestedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ExternalListingImage" ADD COLUMN     "blobId" TEXT,
ADD COLUMN     "bytes" INTEGER,
ADD COLUMN     "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "collectedById" TEXT,
ADD COLUMN     "mimeType" TEXT,
ADD COLUMN     "origin" "ImageOrigin" NOT NULL DEFAULT 'SOURCE',
ADD COLUMN     "permissionBasis" TEXT,
ADD COLUMN     "reuseAllowed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "thumbBlobId" TEXT;

-- AlterTable
ALTER TABLE "Neighborhood" ADD COLUMN     "isStudentArea" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nameAr" TEXT;

-- CreateTable
CREATE TABLE "CollectionSession" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "trigger" "SessionTrigger" NOT NULL,
    "mode" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "scope" JSONB,
    "status" "SessionStatus" NOT NULL DEFAULT 'RUNNING',
    "triggeredBy" TEXT NOT NULL,
    "plan" JSONB,
    "report" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pausedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingChange" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "sessionId" TEXT,
    "jobId" TEXT,
    "changes" JSONB NOT NULL,
    "wasPublished" BOOLEAN NOT NULL DEFAULT false,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,

    CONSTRAINT "ListingChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaBlob" (
    "id" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "data" BYTEA NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaBlob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingScreenshot" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "blobId" TEXT NOT NULL,
    "method" "ScreenshotMethod" NOT NULL,
    "pageUrl" TEXT,
    "note" TEXT,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "capturedById" TEXT,

    CONSTRAINT "ListingScreenshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicationReview" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" "DraftStatus" NOT NULL,
    "toStatus" "DraftStatus" NOT NULL,
    "mode" "PublicationMode",
    "checklist" JSONB,
    "reviewerId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicationReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "CollectionSession_number_key" ON "CollectionSession"("number");

-- CreateIndex
CREATE INDEX "CollectionSession_startedAt_idx" ON "CollectionSession"("startedAt");

-- CreateIndex
CREATE INDEX "CollectionSession_status_idx" ON "CollectionSession"("status");

-- CreateIndex
CREATE INDEX "CollectionSession_trigger_mode_startedAt_idx" ON "CollectionSession"("trigger", "mode", "startedAt");

-- CreateIndex
CREATE INDEX "ListingChange_listingId_detectedAt_idx" ON "ListingChange"("listingId", "detectedAt");

-- CreateIndex
CREATE INDEX "ListingChange_reviewedAt_wasPublished_idx" ON "ListingChange"("reviewedAt", "wasPublished");

-- CreateIndex
CREATE INDEX "ListingChange_sessionId_idx" ON "ListingChange"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaBlob_sha256_key" ON "MediaBlob"("sha256");

-- CreateIndex
CREATE INDEX "ListingScreenshot_listingId_capturedAt_idx" ON "ListingScreenshot"("listingId", "capturedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ListingScreenshot_listingId_blobId_key" ON "ListingScreenshot"("listingId", "blobId");

-- CreateIndex
CREATE INDEX "PublicationReview_listingId_createdAt_idx" ON "PublicationReview"("listingId", "createdAt");

-- CreateIndex
CREATE INDEX "PublicationReview_createdAt_idx" ON "PublicationReview"("createdAt");

-- CreateIndex
CREATE INDEX "CollectionJob_sessionId_idx" ON "CollectionJob"("sessionId");

-- CreateIndex
CREATE INDEX "ExternalListing_draftStatus_firstSeenAt_idx" ON "ExternalListing"("draftStatus", "firstSeenAt");

-- CreateIndex
CREATE INDEX "ExternalListing_draftStatus_publishedAt_idx" ON "ExternalListing"("draftStatus", "publishedAt");

-- CreateIndex
CREATE INDEX "ExternalListing_draftStatus_sitePublishedAt_idx" ON "ExternalListing"("draftStatus", "sitePublishedAt");

-- CreateIndex
CREATE INDEX "ExternalListing_firstSessionId_idx" ON "ExternalListing"("firstSessionId");

-- CreateIndex
CREATE INDEX "ExternalListing_lastSessionId_idx" ON "ExternalListing"("lastSessionId");

-- AddForeignKey
ALTER TABLE "ExternalListing" ADD CONSTRAINT "ExternalListing_firstSessionId_fkey" FOREIGN KEY ("firstSessionId") REFERENCES "CollectionSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListing" ADD CONSTRAINT "ExternalListing_lastSessionId_fkey" FOREIGN KEY ("lastSessionId") REFERENCES "CollectionSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListingImage" ADD CONSTRAINT "ExternalListingImage_blobId_fkey" FOREIGN KEY ("blobId") REFERENCES "MediaBlob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListingImage" ADD CONSTRAINT "ExternalListingImage_thumbBlobId_fkey" FOREIGN KEY ("thumbBlobId") REFERENCES "MediaBlob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionJob" ADD CONSTRAINT "CollectionJob_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CollectionSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingChange" ADD CONSTRAINT "ListingChange_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "ExternalListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingChange" ADD CONSTRAINT "ListingChange_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CollectionSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingScreenshot" ADD CONSTRAINT "ListingScreenshot_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "ExternalListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingScreenshot" ADD CONSTRAINT "ListingScreenshot_blobId_fkey" FOREIGN KEY ("blobId") REFERENCES "MediaBlob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationReview" ADD CONSTRAINT "PublicationReview_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "ExternalListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ─── Backfill: existing advertisements enter the draft workflow ─────────────
-- An advertisement an administrator approved (who is still an administrator) was
-- public: it stays published, under that administrator's name.
UPDATE "ExternalListing" l
   SET "draftStatus" = 'PUBLISHED',
       "publicationMode" = 'FULL_LISTING',
       "sitePublishedAt" = COALESCE(l."reviewedAt", l."updatedAt"),
       "sitePublishedById" = l."reviewedById"
 WHERE l."reviewStatus" = 'APPROVED'
   AND l."reviewedById" IS NOT NULL
   AND EXISTS (SELECT 1 FROM "User" u WHERE u."id" = l."reviewedById" AND u."role" = 'ADMIN');

UPDATE "ExternalListing" SET "draftStatus" = 'REJECTED' WHERE "reviewStatus" = 'REJECTED';

-- Everything else (waiting, or approved automatically by a trusted source) now waits
-- for an administrator: no advertisement stays public without a person's decision.
UPDATE "ExternalListing"
   SET "draftStatus" = 'PENDING_REVIEW',
       "reviewStatus" = 'PENDING',
       "draftReason" = CASE WHEN "reviewStatus" = 'APPROVED'
                            THEN 'Approuvée automatiquement avant le passage à la publication manuelle : à examiner.'
                            ELSE NULL END
 WHERE "draftStatus" = 'DRAFT_CREATED';

-- ─── Publication guard ───────────────────────────────────────────────────────
-- 1. PUBLISHED needs a publication date, a mode and a publisher who is an ADMIN user.
--    The collector has no user id, so no collection code path can publish, whatever
--    a future change to it does.
-- 2. reviewStatus (read by older code and the ranking) follows draftStatus.
CREATE OR REPLACE FUNCTION "external_listing_draft_guard"() RETURNS trigger AS $$
BEGIN
  IF NEW."draftStatus" = 'PUBLISHED' THEN
    IF NEW."sitePublishedById" IS NULL OR NEW."sitePublishedAt" IS NULL OR NEW."publicationMode" IS NULL THEN
      RAISE EXCEPTION 'Publication refused: listing % can only be published by an administrator', NEW."id"
        USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'INSERT'
       OR OLD."draftStatus" IS DISTINCT FROM 'PUBLISHED'
       OR OLD."sitePublishedById" IS DISTINCT FROM NEW."sitePublishedById" THEN
      IF NOT EXISTS (SELECT 1 FROM "User" u WHERE u."id" = NEW."sitePublishedById" AND u."role" = 'ADMIN') THEN
        RAISE EXCEPTION 'Publication refused: user % is not an administrator', NEW."sitePublishedById"
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;
  NEW."reviewStatus" := CASE
    WHEN NEW."draftStatus" IN ('PUBLISHED', 'APPROVED') THEN 'APPROVED'::"ReviewStatus"
    WHEN NEW."draftStatus" = 'REJECTED' THEN 'REJECTED'::"ReviewStatus"
    ELSE 'PENDING'::"ReviewStatus"
  END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ExternalListing_draft_guard"
  BEFORE INSERT OR UPDATE ON "ExternalListing"
  FOR EACH ROW EXECUTE FUNCTION "external_listing_draft_guard"();
