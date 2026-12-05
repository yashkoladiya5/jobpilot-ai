/**
 * Shared collection helpers. All functions accept `readonly` inputs and never
 * mutate the arrays they receive.
 */

/**
 * Builds a frequency map of items keyed by `keyFn`.
 * Returns an empty object for empty input.
 */
export const countBy = <T>(items: readonly T[], keyFn: (item: T) => string): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const key = keyFn(item);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
};

/**
 * Returns the given value as an array of strings, dropping non-string
 * elements, or an empty array when the value is not an array.
 */
export const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

/**
 * Deduplicates items by `keyFn`, keeping the first occurrence of each key.
 * Order of first appearance is preserved.
 */
export const uniqueBy = <T>(items: readonly T[], keyFn: (item: T) => string): T[] => {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
};

/**
 * Sums the numeric values produced by `valueFn`. Non-finite values (NaN,
 * Infinity) are ignored; empty input yields 0.
 */
export const sumBy = <T>(items: readonly T[], valueFn: (item: T) => number): number => {
  let total = 0;
  for (const item of items) {
    const value = valueFn(item);
    if (Number.isFinite(value)) total += value;
  }
  return total;
};

/**
 * Groups items into buckets keyed by `keyFn`, preserving encounter order
 * within each bucket. Returns an empty object for empty input.
 */
export const groupBy = <T>(items: readonly T[], keyFn: (item: T) => string): Record<string, T[]> => {
  const groups: Record<string, T[]> = {};
  for (const item of items) {
    const key = keyFn(item);
    (groups[key] ??= []).push(item);
  }
  return groups;
};

/** Returns the item with the highest `valueFn` score, or undefined when empty. */
export const maxBy = <T>(items: readonly T[], valueFn: (item: T) => number): T | undefined => {
  let best: T | undefined;
  let bestScore = -Infinity;
  for (const item of items) {
    const score = valueFn(item);
    if (Number.isFinite(score) && score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
};

/** Splits items into two arrays based on `predicate`, preserving order. */
export const partition = <T>(
  items: readonly T[],
  predicate: (item: T) => boolean
): [T[], T[]] => {
  const matching: T[] = [];
  const rest: T[] = [];
  for (const item of items) (predicate(item) ? matching : rest).push(item);
  return [matching, rest];
};
