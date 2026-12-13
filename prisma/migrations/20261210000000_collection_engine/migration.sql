-- CreateEnum
CREATE TYPE "UniversityKind" AS ENUM ('PUBLIC', 'PRIVATE', 'PUBLIC_PRIVATE_PARTNERSHIP', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "SourceCategory" AS ENUM ('MARKETPLACE', 'CLASSIFIEDS', 'AGENCY', 'AGGREGATOR', 'RESIDENCE_OPERATOR', 'UNIVERSITY', 'PUBLIC_INSTITUTION', 'OPEN_DATA', 'PARTNER_FEED', 'SOCIAL_MEDIA', 'MANUAL');

-- CreateEnum
CREATE TYPE "AcquisitionMethod" AS ENUM ('OFFICIAL_API', 'OPEN_DATA_API', 'PARTNER_FEED', 'RSS', 'SITEMAP', 'JSON_LD', 'HTML', 'MANUAL');

-- CreateEnum
CREATE TYPE "ApiAvailability" AS ENUM ('OFFICIAL_PUBLIC', 'PARTNER_ONLY', 'NONE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "PermissionStatus" AS ENUM ('GRANTED', 'OPEN_LICENSE', 'NOT_REQUIRED', 'UNKNOWN', 'DENIED');

-- CreateEnum
CREATE TYPE "RobotsStatus" AS ENUM ('ALLOWED', 'PARTIAL', 'DISALLOWED', 'NOT_APPLICABLE', 'UNREACHABLE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "TermsStatus" AS ENUM ('PERMITS', 'SILENT', 'PROHIBITS', 'NOT_REVIEWED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "ComplianceDecision" AS ENUM ('APPROVED', 'BLOCKED', 'PENDING_REVIEW');

-- CreateEnum
CREATE TYPE "ContentPolicy" AS ENUM ('FULL', 'EXCERPT', 'FACTS_ONLY', 'LINK_ONLY');

-- CreateEnum
CREATE TYPE "ImagePolicy" AS ENUM ('STORE', 'HOTLINK', 'NONE');

-- CreateEnum
CREATE TYPE "PermissionReviewKind" AS ENUM ('ROBOTS_CHECK', 'TERMS_REVIEW', 'PERMISSION_GRANTED', 'PERMISSION_REVOKED', 'API_CHECK', 'DECISION');

-- CreateEnum
CREATE TYPE "Occupancy" AS ENUM ('PRIVATE', 'SHARED');

-- CreateEnum
CREATE TYPE "GeoPrecision" AS ENUM ('EXACT', 'NEIGHBORHOOD', 'CITY');

-- CreateEnum
CREATE TYPE "AvailabilityStatus" AS ENUM ('AVAILABLE', 'PROBABLY_AVAILABLE', 'UNKNOWN', 'UNAVAILABLE', 'REMOVED', 'EXPIRED', 'PENDING_VERIFICATION');

-- CreateEnum
CREATE TYPE "FreshnessBucket" AS ENUM ('H24', 'D3', 'D7', 'D15', 'D30', 'OLDER', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ImageStatus" AS ENUM ('UNCHECKED', 'OK', 'BROKEN', 'BLOCKED');

-- CreateEnum
CREATE TYPE "DuplicateConfidence" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "DuplicateStatus" AS ENUM ('PENDING', 'AUTO_LINKED', 'CONFIRMED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ResidenceKind" AS ENUM ('PRIVATE_STUDENT_RESIDENCE', 'PUBLIC_UNIVERSITY_RESIDENCE', 'UNIVERSITY_CAMPUS_HOUSING', 'FOYER', 'INTERNAT', 'COLIVING', 'OTHER');

-- CreateEnum
CREATE TYPE "StudentClassification" AS ENUM ('STUDENT_ONLY_CONFIRMED', 'STUDENT_ORIENTED', 'NOT_CONFIRMED');

-- CreateEnum
CREATE TYPE "GenderPolicy" AS ENUM ('MIXED', 'FEMALE_ONLY', 'MALE_ONLY', 'SEPARATE_BUILDINGS', 'NOT_SPECIFIED');

-- CreateEnum
CREATE TYPE "ResidenceVerification" AS ENUM ('UNVERIFIED', 'AUTO_CHECKED', 'ADMIN_VERIFIED', 'PROVIDER_CONFIRMED');

-- CreateEnum
CREATE TYPE "RoomKind" AS ENUM ('SINGLE', 'DOUBLE', 'SHARED', 'STUDIO', 'APARTMENT', 'PREMIUM', 'OTHER');

-- CreateEnum
CREATE TYPE "CollectionJobType" AS ENUM ('DISCOVER_LISTINGS', 'DISCOVER_RESIDENCES', 'SYNC_UNIVERSITIES', 'VERIFY_LISTINGS', 'DEDUPE', 'RERANK', 'REVIEW_STALE', 'TEST_SOURCE', 'REFRESH_COMPLIANCE', 'DISCOVER_SOURCES');

-- CreateEnum
CREATE TYPE "CollectionJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LogLevel" AS ENUM ('DEBUG', 'INFO', 'WARN', 'ERROR');

-- CreateEnum
CREATE TYPE "VerificationOutcome" AS ENUM ('OK', 'GONE', 'RENTED', 'EXPIRED', 'ERROR', 'ROBOTS_BLOCKED', 'SKIPPED');

-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "completenessScore" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rankScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "rankedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Region" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "priority" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "City" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "aliases" TEXT[],
    "regionId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "isUniversityCity" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "City_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Neighborhood" (
    "id" TEXT NOT NULL,
    "cityId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "aliases" TEXT[],
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Neighborhood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "University" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "shortName" TEXT,
    "kind" "UniversityKind" NOT NULL DEFAULT 'UNKNOWN',
    "cityId" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "website" TEXT,
    "wikidataId" TEXT,
    "osmId" TEXT,
    "sourceId" TEXT,
    "attribution" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "University_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HousingSource" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "SourceCategory" NOT NULL,
    "websiteUrl" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'MA',
    "supportedCities" TEXT[],
    "supportedCategories" TEXT[],
    "acquisitionMethod" "AcquisitionMethod" NOT NULL,
    "adapterKey" TEXT,
    "config" JSONB,
    "apiAvailability" "ApiAvailability" NOT NULL DEFAULT 'UNKNOWN',
    "permissionStatus" "PermissionStatus" NOT NULL DEFAULT 'UNKNOWN',
    "permissionEvidence" TEXT,
    "robotsStatus" "RobotsStatus" NOT NULL DEFAULT 'UNKNOWN',
    "robotsCheckedAt" TIMESTAMP(3),
    "robotsNotes" TEXT,
    "termsStatus" "TermsStatus" NOT NULL DEFAULT 'NOT_REVIEWED',
    "termsUrl" TEXT,
    "termsReviewedAt" TIMESTAMP(3),
    "termsNotes" TEXT,
    "contentPolicy" "ContentPolicy" NOT NULL DEFAULT 'LINK_ONLY',
    "imagePolicy" "ImagePolicy" NOT NULL DEFAULT 'NONE',
    "complianceDecision" "ComplianceDecision" NOT NULL DEFAULT 'PENDING_REVIEW',
    "complianceReason" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "autoApprove" BOOLEAN NOT NULL DEFAULT false,
    "trustLevel" INTEGER NOT NULL DEFAULT 50,
    "discoveryIntervalMinutes" INTEGER NOT NULL DEFAULT 360,
    "verifyIntervalMinutes" INTEGER NOT NULL DEFAULT 2880,
    "minRequestIntervalMs" INTEGER NOT NULL DEFAULT 5000,
    "maxRequestsPerRun" INTEGER NOT NULL DEFAULT 200,
    "lastDiscoveryAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "lastFailureMessage" TEXT,
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "failedRuns" INTEGER NOT NULL DEFAULT 0,
    "avgItemsPerRun" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "errorRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HousingSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SourcePermission" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "kind" "PermissionReviewKind" NOT NULL,
    "status" TEXT NOT NULL,
    "evidenceUrl" TEXT,
    "notes" TEXT,
    "reviewedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SourcePermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalListing" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceListingId" TEXT,
    "canonicalUrl" TEXT NOT NULL,
    "urlHash" TEXT NOT NULL,
    "propertyId" TEXT,
    "title" TEXT NOT NULL,
    "titleNorm" TEXT,
    "description" TEXT,
    "type" "HousingType",
    "occupancy" "Occupancy",
    "isColocation" BOOLEAN NOT NULL DEFAULT false,
    "propertyType" TEXT,
    "studentRelevance" INTEGER NOT NULL DEFAULT 0,
    "country" TEXT NOT NULL DEFAULT 'MA',
    "regionId" TEXT,
    "cityId" TEXT,
    "neighborhoodId" TEXT,
    "cityName" TEXT,
    "neighborhoodName" TEXT,
    "address" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "geoPrecision" "GeoPrecision",
    "nearestUniversityId" TEXT,
    "distanceToUniversityM" INTEGER,
    "price" DOUBLE PRECISION,
    "currency" TEXT NOT NULL DEFAULT 'MAD',
    "pricePeriod" TEXT,
    "priceMonthly" DOUBLE PRECISION,
    "deposit" DOUBLE PRECISION,
    "agencyFee" DOUBLE PRECISION,
    "additionalCharges" TEXT,
    "utilitiesIncluded" BOOLEAN,
    "minDurationMonths" INTEGER,
    "bedrooms" INTEGER,
    "bathrooms" INTEGER,
    "sizeM2" DOUBLE PRECISION,
    "furnished" BOOLEAN,
    "amenities" TEXT[],
    "publishedAt" TIMESTAMP(3),
    "publishedAtSource" TEXT,
    "publishedAtPrecision" TEXT,
    "sourceUpdatedAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastVerifiedAt" TIMESTAMP(3),
    "nextVerificationAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "availableFrom" TIMESTAMP(3),
    "availabilityStatus" "AvailabilityStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "availabilityReason" TEXT,
    "consecutiveGoneChecks" INTEGER NOT NULL DEFAULT 0,
    "goneSince" TIMESTAMP(3),
    "consecutiveErrorChecks" INTEGER NOT NULL DEFAULT 0,
    "freshness" "FreshnessBucket" NOT NULL DEFAULT 'UNKNOWN',
    "isBusinessContact" BOOLEAN NOT NULL DEFAULT false,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "contactUrl" TEXT,
    "bookingUrl" TEXT,
    "contactHash" TEXT,
    "completenessScore" INTEGER NOT NULL DEFAULT 0,
    "rankScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "rankReasons" JSONB,
    "imageCount" INTEGER NOT NULL DEFAULT 0,
    "fingerprint" TEXT,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "extractionMeta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalListingImage" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "attribution" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "status" "ImageStatus" NOT NULL DEFAULT 'UNCHECKED',
    "sha256" TEXT,
    "dhash" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "checkedAt" TIMESTAMP(3),

    CONSTRAINT "ExternalListingImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Property" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "cityId" TEXT,
    "type" "HousingType",
    "bedrooms" INTEGER,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "listingCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Property_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DuplicateCandidate" (
    "id" TEXT NOT NULL,
    "listingAId" TEXT NOT NULL,
    "listingBId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "confidence" "DuplicateConfidence" NOT NULL,
    "signals" JSONB NOT NULL,
    "status" "DuplicateStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DuplicateCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Residence" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "kind" "ResidenceKind" NOT NULL DEFAULT 'OTHER',
    "studentClassification" "StudentClassification" NOT NULL DEFAULT 'NOT_CONFIRMED',
    "genderPolicy" "GenderPolicy" NOT NULL DEFAULT 'NOT_SPECIFIED',
    "genderPolicySource" TEXT,
    "description" TEXT,
    "regionId" TEXT,
    "cityId" TEXT,
    "neighborhoodName" TEXT,
    "address" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "geoPrecision" "GeoPrecision",
    "nearestUniversityId" TEXT,
    "distanceToUniversityM" INTEGER,
    "website" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "bookingUrl" TEXT,
    "applicationProcedure" TEXT,
    "facilities" TEXT[],
    "furnishing" TEXT,
    "capacityBeds" INTEGER,
    "images" JSONB,
    "verificationStatus" "ResidenceVerification" NOT NULL DEFAULT 'UNVERIFIED',
    "lastVerifiedAt" TIMESTAMP(3),
    "verificationNote" TEXT,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "submittedById" TEXT,
    "sourceId" TEXT,
    "sourceUrl" TEXT,
    "osmId" TEXT,
    "wikidataId" TEXT,
    "attribution" TEXT,
    "completenessScore" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Residence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResidenceRoomType" (
    "id" TEXT NOT NULL,
    "residenceId" TEXT NOT NULL,
    "kind" "RoomKind" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sizeM2" DOUBLE PRECISION,
    "capacity" INTEGER,
    "furnished" BOOLEAN,
    "privateBathroom" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResidenceRoomType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResidencePrice" (
    "id" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "monthlyPrice" DOUBLE PRECISION,
    "currency" TEXT NOT NULL DEFAULT 'MAD',
    "deposit" DOUBLE PRECISION,
    "utilitiesIncluded" BOOLEAN,
    "includedServices" TEXT[],
    "contractMonths" INTEGER,
    "additionalCharges" TEXT,
    "academicYear" TEXT,
    "sourceUrl" TEXT,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResidencePrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResidenceAvailability" (
    "id" TEXT NOT NULL,
    "residenceId" TEXT NOT NULL,
    "roomTypeId" TEXT,
    "status" "AvailabilityStatus" NOT NULL,
    "academicYear" TEXT,
    "availableFrom" TIMESTAMP(3),
    "note" TEXT,
    "sourceUrl" TEXT,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResidenceAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResidenceSourceRef" (
    "id" TEXT NOT NULL,
    "residenceId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT,
    "data" JSONB,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResidenceSourceRef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionJob" (
    "id" TEXT NOT NULL,
    "type" "CollectionJobType" NOT NULL,
    "status" "CollectionJobStatus" NOT NULL DEFAULT 'QUEUED',
    "sourceId" TEXT,
    "scope" JSONB,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseOwner" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "cursor" JSONB,
    "progressDone" INTEGER NOT NULL DEFAULT 0,
    "progressTotal" INTEGER,
    "stats" JSONB,
    "lastError" TEXT,
    "triggeredBy" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionLog" (
    "id" TEXT NOT NULL,
    "jobId" TEXT,
    "sourceId" TEXT,
    "level" "LogLevel" NOT NULL,
    "message" TEXT NOT NULL,
    "url" TEXT,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationLog" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "outcome" "VerificationOutcome" NOT NULL,
    "httpStatus" INTEGER,
    "previousStatus" "AvailabilityStatus" NOT NULL,
    "newStatus" "AvailabilityStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "jobId" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminReview" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "note" TEXT,
    "changes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectorSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectorSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "FetchCache" (
    "urlHash" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "etag" TEXT,
    "lastModified" TEXT,
    "status" INTEGER NOT NULL,
    "contentHash" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FetchCache_pkey" PRIMARY KEY ("urlHash")
);

-- CreateTable
CREATE TABLE "RobotsCache" (
    "origin" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "body" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RobotsCache_pkey" PRIMARY KEY ("origin")
);

-- CreateTable
CREATE TABLE "HostThrottle" (
    "host" TEXT NOT NULL,
    "nextAllowedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HostThrottle_pkey" PRIMARY KEY ("host")
);

-- CreateIndex
CREATE UNIQUE INDEX "Region_code_key" ON "Region"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Region_slug_key" ON "Region"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Region_name_key" ON "Region"("name");

-- CreateIndex
CREATE UNIQUE INDEX "City_slug_key" ON "City"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "City_name_key" ON "City"("name");

-- CreateIndex
CREATE INDEX "City_regionId_idx" ON "City"("regionId");

-- CreateIndex
CREATE UNIQUE INDEX "Neighborhood_cityId_slug_key" ON "Neighborhood"("cityId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "University_slug_key" ON "University"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "University_wikidataId_key" ON "University"("wikidataId");

-- CreateIndex
CREATE UNIQUE INDEX "University_osmId_key" ON "University"("osmId");

-- CreateIndex
CREATE INDEX "University_cityId_idx" ON "University"("cityId");

-- CreateIndex
CREATE INDEX "University_lat_lng_idx" ON "University"("lat", "lng");

-- CreateIndex
CREATE UNIQUE INDEX "HousingSource_key_key" ON "HousingSource"("key");

-- CreateIndex
CREATE INDEX "HousingSource_isActive_complianceDecision_idx" ON "HousingSource"("isActive", "complianceDecision");

-- CreateIndex
CREATE INDEX "HousingSource_domain_idx" ON "HousingSource"("domain");

-- CreateIndex
CREATE INDEX "SourcePermission_sourceId_createdAt_idx" ON "SourcePermission"("sourceId", "createdAt");

-- CreateIndex
CREATE INDEX "ExternalListing_reviewStatus_availabilityStatus_cityId_idx" ON "ExternalListing"("reviewStatus", "availabilityStatus", "cityId");

-- CreateIndex
CREATE INDEX "ExternalListing_reviewStatus_regionId_idx" ON "ExternalListing"("reviewStatus", "regionId");

-- CreateIndex
CREATE INDEX "ExternalListing_reviewStatus_type_idx" ON "ExternalListing"("reviewStatus", "type");

-- CreateIndex
CREATE INDEX "ExternalListing_priceMonthly_idx" ON "ExternalListing"("priceMonthly");

-- CreateIndex
CREATE INDEX "ExternalListing_publishedAt_idx" ON "ExternalListing"("publishedAt");

-- CreateIndex
CREATE INDEX "ExternalListing_rankScore_idx" ON "ExternalListing"("rankScore");

-- CreateIndex
CREATE INDEX "ExternalListing_lastVerifiedAt_idx" ON "ExternalListing"("lastVerifiedAt");

-- CreateIndex
CREATE INDEX "ExternalListing_nextVerificationAt_idx" ON "ExternalListing"("nextVerificationAt");

-- CreateIndex
CREATE INDEX "ExternalListing_propertyId_idx" ON "ExternalListing"("propertyId");

-- CreateIndex
CREATE INDEX "ExternalListing_cityId_priceMonthly_idx" ON "ExternalListing"("cityId", "priceMonthly");

-- CreateIndex
CREATE INDEX "ExternalListing_lat_lng_idx" ON "ExternalListing"("lat", "lng");

-- CreateIndex
CREATE INDEX "ExternalListing_contactHash_idx" ON "ExternalListing"("contactHash");

-- CreateIndex
CREATE INDEX "ExternalListing_sourceId_lastSeenAt_idx" ON "ExternalListing"("sourceId", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalListing_sourceId_urlHash_key" ON "ExternalListing"("sourceId", "urlHash");

-- CreateIndex
CREATE INDEX "ExternalListingImage_sha256_idx" ON "ExternalListingImage"("sha256");

-- CreateIndex
CREATE INDEX "ExternalListingImage_dhash_idx" ON "ExternalListingImage"("dhash");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalListingImage_listingId_url_key" ON "ExternalListingImage"("listingId", "url");

-- CreateIndex
CREATE INDEX "Property_cityId_idx" ON "Property"("cityId");

-- CreateIndex
CREATE INDEX "DuplicateCandidate_status_confidence_idx" ON "DuplicateCandidate"("status", "confidence");

-- CreateIndex
CREATE UNIQUE INDEX "DuplicateCandidate_listingAId_listingBId_key" ON "DuplicateCandidate"("listingAId", "listingBId");

-- CreateIndex
CREATE UNIQUE INDEX "Residence_slug_key" ON "Residence"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Residence_osmId_key" ON "Residence"("osmId");

-- CreateIndex
CREATE UNIQUE INDEX "Residence_wikidataId_key" ON "Residence"("wikidataId");

-- CreateIndex
CREATE INDEX "Residence_reviewStatus_cityId_idx" ON "Residence"("reviewStatus", "cityId");

-- CreateIndex
CREATE INDEX "Residence_reviewStatus_regionId_idx" ON "Residence"("reviewStatus", "regionId");

-- CreateIndex
CREATE INDEX "Residence_kind_idx" ON "Residence"("kind");

-- CreateIndex
CREATE INDEX "Residence_lat_lng_idx" ON "Residence"("lat", "lng");

-- CreateIndex
CREATE INDEX "ResidenceRoomType_residenceId_idx" ON "ResidenceRoomType"("residenceId");

-- CreateIndex
CREATE INDEX "ResidencePrice_roomTypeId_observedAt_idx" ON "ResidencePrice"("roomTypeId", "observedAt");

-- CreateIndex
CREATE INDEX "ResidencePrice_monthlyPrice_idx" ON "ResidencePrice"("monthlyPrice");

-- CreateIndex
CREATE INDEX "ResidenceAvailability_residenceId_verifiedAt_idx" ON "ResidenceAvailability"("residenceId", "verifiedAt");

-- CreateIndex
CREATE INDEX "ResidenceSourceRef_residenceId_idx" ON "ResidenceSourceRef"("residenceId");

-- CreateIndex
CREATE UNIQUE INDEX "ResidenceSourceRef_sourceId_externalId_key" ON "ResidenceSourceRef"("sourceId", "externalId");

-- CreateIndex
CREATE INDEX "CollectionJob_status_runAfter_priority_idx" ON "CollectionJob"("status", "runAfter", "priority");

-- CreateIndex
CREATE INDEX "CollectionJob_sourceId_type_status_idx" ON "CollectionJob"("sourceId", "type", "status");

-- CreateIndex
CREATE INDEX "CollectionJob_createdAt_idx" ON "CollectionJob"("createdAt");

-- CreateIndex
CREATE INDEX "CollectionLog_jobId_createdAt_idx" ON "CollectionLog"("jobId", "createdAt");

-- CreateIndex
CREATE INDEX "CollectionLog_sourceId_createdAt_idx" ON "CollectionLog"("sourceId", "createdAt");

-- CreateIndex
CREATE INDEX "CollectionLog_level_createdAt_idx" ON "CollectionLog"("level", "createdAt");

-- CreateIndex
CREATE INDEX "VerificationLog_listingId_checkedAt_idx" ON "VerificationLog"("listingId", "checkedAt");

-- CreateIndex
CREATE INDEX "AdminReview_entityType_entityId_idx" ON "AdminReview"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AdminReview_createdAt_idx" ON "AdminReview"("createdAt");

-- CreateIndex
CREATE INDEX "Listing_isActive_city_idx" ON "Listing"("isActive", "city");

-- CreateIndex
CREATE INDEX "Listing_isActive_createdAt_idx" ON "Listing"("isActive", "createdAt");

-- CreateIndex
CREATE INDEX "Listing_isActive_rankScore_idx" ON "Listing"("isActive", "rankScore");

-- AddForeignKey
ALTER TABLE "City" ADD CONSTRAINT "City_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Neighborhood" ADD CONSTRAINT "Neighborhood_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "University" ADD CONSTRAINT "University_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "University" ADD CONSTRAINT "University_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "HousingSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourcePermission" ADD CONSTRAINT "SourcePermission_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "HousingSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListing" ADD CONSTRAINT "ExternalListing_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "HousingSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListing" ADD CONSTRAINT "ExternalListing_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListing" ADD CONSTRAINT "ExternalListing_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListing" ADD CONSTRAINT "ExternalListing_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListing" ADD CONSTRAINT "ExternalListing_neighborhoodId_fkey" FOREIGN KEY ("neighborhoodId") REFERENCES "Neighborhood"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListing" ADD CONSTRAINT "ExternalListing_nearestUniversityId_fkey" FOREIGN KEY ("nearestUniversityId") REFERENCES "University"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalListingImage" ADD CONSTRAINT "ExternalListingImage_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "ExternalListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicateCandidate" ADD CONSTRAINT "DuplicateCandidate_listingAId_fkey" FOREIGN KEY ("listingAId") REFERENCES "ExternalListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicateCandidate" ADD CONSTRAINT "DuplicateCandidate_listingBId_fkey" FOREIGN KEY ("listingBId") REFERENCES "ExternalListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Residence" ADD CONSTRAINT "Residence_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Residence" ADD CONSTRAINT "Residence_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Residence" ADD CONSTRAINT "Residence_nearestUniversityId_fkey" FOREIGN KEY ("nearestUniversityId") REFERENCES "University"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Residence" ADD CONSTRAINT "Residence_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "HousingSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidenceRoomType" ADD CONSTRAINT "ResidenceRoomType_residenceId_fkey" FOREIGN KEY ("residenceId") REFERENCES "Residence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidencePrice" ADD CONSTRAINT "ResidencePrice_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "ResidenceRoomType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidenceAvailability" ADD CONSTRAINT "ResidenceAvailability_residenceId_fkey" FOREIGN KEY ("residenceId") REFERENCES "Residence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidenceAvailability" ADD CONSTRAINT "ResidenceAvailability_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "ResidenceRoomType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidenceSourceRef" ADD CONSTRAINT "ResidenceSourceRef_residenceId_fkey" FOREIGN KEY ("residenceId") REFERENCES "Residence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidenceSourceRef" ADD CONSTRAINT "ResidenceSourceRef_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "HousingSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionJob" ADD CONSTRAINT "CollectionJob_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "HousingSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionLog" ADD CONSTRAINT "CollectionLog_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "CollectionJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionLog" ADD CONSTRAINT "CollectionLog_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "HousingSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationLog" ADD CONSTRAINT "VerificationLog_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "ExternalListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Hand-written additions (not expressible in schema.prisma) ──────────────

-- Defence in depth: whatever writes to the table, an active source has passed the
-- compliance review. src/lib/collector/compliance.ts also re-checks at run time.
ALTER TABLE "HousingSource"
  ADD CONSTRAINT "HousingSource_active_requires_approval"
  CHECK (NOT "isActive" OR "complianceDecision" = 'APPROVED');

-- A pair is stored once, smallest id first.
ALTER TABLE "DuplicateCandidate"
  ADD CONSTRAINT "DuplicateCandidate_ordered_pair" CHECK ("listingAId" < "listingBId");

ALTER TABLE "ExternalListing"
  ADD CONSTRAINT "ExternalListing_price_non_negative" CHECK ("priceMonthly" IS NULL OR "priceMonthly" >= 0),
  ADD CONSTRAINT "ExternalListing_lat_range" CHECK ("lat" IS NULL OR ("lat" BETWEEN -90 AND 90)),
  ADD CONSTRAINT "ExternalListing_lng_range" CHECK ("lng" IS NULL OR ("lng" BETWEEN -180 AND 180));

-- Listings approved before this migration: their last update is the best known approval time.
UPDATE "Listing" SET "verifiedAt" = "updatedAt" WHERE "isVerified" = true AND "verifiedAt" IS NULL;
