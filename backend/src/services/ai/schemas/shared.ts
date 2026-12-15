import { z } from "zod";

/**
 * Shared primitives for the AI output schemas.
 *
 * The model regularly duplicates terms ("React" and "react"), pads entries
 * with whitespace, and emits blank strings for optional lists. This schema
 * trims before enforcing length, drops blanks, and deduplicates
 * case-insensitively while preserving the first spelling and order.
 */
export const dedupedStrings = (
  minLength: number,
  maxLength: number,
  maxItems: number
) =>
  z
    .array(z.string().trim().min(minLength).max(maxLength))
    .max(maxItems)
    .transform((items) => {
      const seen = new Set<string>();
      const result: string[] = [];
      for (const item of items) {
        const key = item.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(item);
      }
      return result;
    });

/** Reusable 0-100 score schema for every AI-generated metric. */
export const scoreSchema = z.number().min(0).max(100);

/** Non-empty, trimmed identifier schema for AI request path segments. */
export const idSchema = z.string().trim().min(1).max(128);

/** Optional short label that collapses blank strings to undefined. */
export const optionalLabelSchema = z
  .string()
  .trim()
  .max(120)
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));
