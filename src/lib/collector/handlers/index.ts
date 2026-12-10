import type { CollectionJobType } from "@prisma/client";
import { discoverHandler } from "./discover";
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
};
