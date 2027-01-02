/**
 * Shared collection helpers. All functions accept `readonly` inputs and never
 * mutate the arrays they receive.
 */

/**
 * Defines an own property even for keys like `"__proto__"` or `"constructor"`.
 * Plain assignment to `__proto__` mutates the prototype and keys like
 * `constructor` read inherited members, so writes go through defineProperty.
 */
const setOwn = <V>(record: Record<string, V>, key: string, value: V): void => {
  Object.defineProperty(record, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
};

/**
 * Builds a frequency map of items keyed by `keyFn`.
 * Returns an empty object for empty input.
 */
export const countBy = <T>(items: readonly T[], keyFn: (item: T) => string): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const key = keyFn(item);
    const current = Object.prototype.hasOwnProperty.call(counts, key) ? counts[key] : 0;
    setOwn(counts, key, (current ?? 0) + 1);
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
 * Returns a sorted copy using `compare`, breaking ties by original index so
 * equal-scoring rows keep their input order on every engine. A non-finite
 * comparator result is treated as a tie instead of producing unstable output.
 */
export const stableSort = <T>(items: readonly T[], compare: (a: T, b: T) => number): T[] =>
  items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const order = compare(a.item, b.item);
      return Number.isFinite(order) && order !== 0 ? order : a.index - b.index;
    })
    .map((entry) => entry.item);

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
    const bucket = Object.prototype.hasOwnProperty.call(groups, key) ? groups[key] : undefined;
    if (bucket) {
      bucket.push(item);
    } else {
      setOwn(groups, key, [item]);
    }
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

/** Returns the item with the lowest finite `valueFn` score, or undefined when empty. */
export const minBy = <T>(items: readonly T[], valueFn: (item: T) => number): T | undefined => {
  let best: T | undefined;
  let bestScore = Infinity;
  for (const item of items) {
    const score = valueFn(item);
    if (Number.isFinite(score) && score < bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
};

/**
 * Returns the first item matching `predicate`, or undefined. A dedicated
 * helper keeps call sites readable when scanning analytics rows for a key.
 */
export const findFirst = <T>(
  items: readonly T[],
  predicate: (item: T) => boolean
): T | undefined => {
  for (const item of items) {
    if (predicate(item)) return item;
  }
  return undefined;
};

/**
 * Chunks a list into fixed-size pages, clamped to at least one item per page
 * so a bad page size cannot create an infinite loop.
 */
export const chunk = <T>(items: readonly T[], size: number): T[][] => {
  const step = Number.isFinite(size) && size > 0 ? Math.max(1, Math.floor(size)) : 1;
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += step) {
    result.push(items.slice(index, index + step));
  }
  return result;
};

/**
 * Returns a 1-based page slice with guarded page/page-size values. Out-of-range
 * or overflowed pages return an empty array instead of wrapping or throwing.
 */
export const paginate = <T>(items: readonly T[], page: number, pageSize: number): T[] => {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const safeSize = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : 20;
  const start = (safePage - 1) * safeSize;
  if (!Number.isFinite(start) || start >= items.length) return [];
  return items.slice(start, start + safeSize);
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

/**
 * Returns up to `count` items with the highest `valueFn` scores, ordered
 * descending. Non-finite scores are ignored so a bad feed row cannot poison
 * leaderboards like "best-matched jobs".
 */
export const topBy = <T>(
  items: readonly T[],
  valueFn: (item: T) => number,
  count: number
): T[] => {
  const limit = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (limit === 0) return [];
  // Score each item once instead of re-invoking valueFn on every comparison
  // (O(n) calls rather than O(n log n)). Ties break by original index so the
  // top-N result is deterministic regardless of engine sort behavior.
  return items
    .map((item, index) => ({ item, index, score: valueFn(item) }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((a, b) => (b.score - a.score) || (a.index - b.index))
    .slice(0, limit)
    .map((entry) => entry.item);
};

/** Indexes items by a string key, keeping the first item for duplicate keys. */
export const indexBy = <T>(
  items: readonly T[],
  keyFn: (item: T) => string,
): Record<string, T> => {
  const result: Record<string, T> = {};
  for (const item of items) {
    const key = keyFn(item);
    if (!Object.prototype.hasOwnProperty.call(result, key)) {
      setOwn(result, key, item);
    }
  }
  return result;
};
