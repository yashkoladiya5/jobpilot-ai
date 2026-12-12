import { Response } from "express";

/**
 * Cache-control presets for the API. JSON responses that contain a user's own
 * data must never be cached by shared proxies, while immutable reference data
 * can be cached briefly. Centralizing the header strings prevents one route
 * from accidentally shipping `public` on private data.
 */
export const CachePresets = {
  /** Authenticated, per-user data: never cache anywhere. */
  noStore: "no-store, no-cache, must-revalidate, max-age=0",
  /** Frequently-changing aggregates: cache very briefly, revalidate. */
  shortLived: "private, max-age=30, must-revalidate",
  /** Rarely-changing lookups (e.g. static enumerations). */
  reference: "public, max-age=300",
} as const;

/** Applies a cache preset (and the matching Pragma/Expires) to a response. */
export const applyNoStore = (res: Response): void => {
  res.setHeader("Cache-Control", CachePresets.noStore);
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
};

export const applyShortLivedCache = (res: Response): void => {
  res.setHeader("Cache-Control", CachePresets.shortLived);
};

export const applyReferenceCache = (res: Response): void => {
  res.setHeader("Cache-Control", CachePresets.reference);
};
