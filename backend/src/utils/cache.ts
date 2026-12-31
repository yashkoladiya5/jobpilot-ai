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

export type CachePresetName = keyof typeof CachePresets;

/**
 * Adds a field to the `Vary` header without dropping existing tokens. Private
 * responses vary by `Authorization` so a shared proxy can never serve one
 * user's cached payload to another user with a different token.
 */
const appendVary = (res: Response, field: string): void => {
  const raw = typeof res.getHeader === "function" ? res.getHeader("Vary") : undefined;
  const existing = Array.isArray(raw)
    ? raw.map(String).join(", ")
    : typeof raw === "string"
      ? raw
      : "";
  const tokens = existing
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
  // `Vary: *` already covers every request header; appending another token
  // would turn it into an invalid field-name list.
  if (tokens.includes("*")) {
    res.setHeader("Vary", "*");
    return;
  }
  const alreadyPresent = tokens.some(
    (token) => token.toLowerCase() === field.toLowerCase()
  );
  if (!alreadyPresent) {
    tokens.push(field);
  }
  res.setHeader("Vary", tokens.join(", "));
};

/**
 * Applies a named cache preset and the matching companion headers. Every
 * response helper funnels through here so a new preset cannot forget `Pragma`,
 * `Expires`, or the `Vary: Authorization` protection for private payloads.
 */
export const applyCachePreset = (res: Response, preset: CachePresetName): void => {
  res.setHeader("Cache-Control", CachePresets[preset]);
  if (preset === "noStore") {
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
  }
  if (preset !== "reference") {
    appendVary(res, "Authorization");
  }
};

/** Applies a cache preset (and the matching Pragma/Expires) to a response. */
export const applyNoStore = (res: Response): void => {
  applyCachePreset(res, "noStore");
};

export const applyShortLivedCache = (res: Response): void => {
  applyCachePreset(res, "shortLived");
};

export const applyReferenceCache = (res: Response): void => {
  applyCachePreset(res, "reference");
};
