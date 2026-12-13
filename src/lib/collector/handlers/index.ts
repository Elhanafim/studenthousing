import type { CollectionJobType } from "@prisma/client";
import { captureScreenshotsHandler } from "./capture-screenshots";
import { collectImagesHandler } from "./collect-images";
import { collectUrlHandler } from "./collect-url";
import { discoverHandler } from "./discover";
import { discoverLeadsHandler } from "./discover-leads";
import { discoverSourcesHandler } from "./discover-sources";
import { dedupeHandler, refreshComplianceHandler, rerankHandler, reviewStaleHandler } from "./maintenance";
import { testSourceHandler } from "./test-source";
import type { JobHandler } from "./types";
import { verifyHandler } from "./verify";

export const HANDLERS: Record<CollectionJobType, JobHandler> = {
  DISCOVER_LISTINGS: discoverHandler,
  DISCOVER_RESIDENCES: discoverHandler,
  SYNC_UNIVERSITIES: discoverHandler,
  VERIFY_LISTINGS: verifyHandler,
  DEDUPE: dedupeHandler,
  RERANK: rerankHandler,
  REVIEW_STALE: reviewStaleHandler,
  TEST_SOURCE: testSourceHandler,
  REFRESH_COMPLIANCE: refreshComplianceHandler,
  DISCOVER_SOURCES: discoverSourcesHandler,
  DISCOVER_LEADS: discoverLeadsHandler,
  COLLECT_URL: collectUrlHandler,
  COLLECT_IMAGES: collectImagesHandler,
  CAPTURE_SCREENSHOTS: captureScreenshotsHandler,
};
