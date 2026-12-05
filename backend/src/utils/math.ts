/**
 * Clamps a numeric value into the inclusive [min, max] range.
 * Non-finite values collapse to `min`. A swapped range (min > max) is
 * normalized so the result is still deterministic.
 */
export const clampNumber = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return min;
  const [low, high] = min <= max ? [min, max] : [max, min];
  return Math.min(high, Math.max(low, value));
};

/**
 * Returns a uniformly distributed random integer in the inclusive [min, max] range.
 * Inputs are rounded and the range is normalized when min > max, so the result
 * is always an integer within the intended bounds. A zero-width range returns
 * that bound itself.
 */
export const randInt = (min: number, max: number): number => {
  const lo = Math.ceil(Number.isFinite(min) ? min : 0);
  const hi = Math.floor(Number.isFinite(max) ? max : lo);
  const [start, end] = lo <= hi ? [lo, hi] : [hi, lo];
  if (start === end) return start;
  return Math.floor(Math.random() * (end - start + 1)) + start;
};

/**
 * Returns `part / total` expressed as a whole-number percentage.
 * A zero (or negative) or non-finite total yields 0 to avoid division by zero
 * and NaN propagation. A non-finite part is treated as 0.
 */
export const percentOf = (part: number, total: number): number => {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(part)) return 0;
  return Math.round((part / total) * 100);
};

/**
 * Divides safely, returning `fallback` when the denominator is zero or either
 * operand is non-finite — the decimal-precision counterpart of `percentOf`.
 */
export const safeDivide = (numerator: number, denominator: number, fallback = 0): number => {
  if (!Number.isFinite(denominator) || denominator === 0 || !Number.isFinite(numerator)) {
    return fallback;
  }
  const result = numerator / denominator;
  return Number.isFinite(result) ? result : fallback;
};

/**
 * Rounds to `decimals` decimal places (default 0). Non-finite values and
 * negative decimal counts pass through unchanged.
 */
export const roundTo = (value: number, decimals = 0): number => {
  if (!Number.isFinite(value) || !Number.isFinite(decimals) || decimals < 0) return value;
  const factor = 10 ** Math.min(Math.floor(decimals), 20);
  return Math.round(value * factor) / factor;
};

/** Arithmetic mean of finite values; returns `fallback` for empty input. */
export const mean = (values: readonly number[], fallback = 0): number => {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return fallback;
  return finite.reduce((sum, value) => sum + value, 0) / finite.length;
};

/**
 * Median of finite values (average of the two middle entries for even
 * counts). Returns `fallback` when no finite values are present.
 */
export const median = (values: readonly number[], fallback = 0): number => {
  const finite = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (finite.length === 0) return fallback;
  const middle = Math.floor(finite.length / 2);
  return finite.length % 2 === 0
    ? (finite[middle - 1] + finite[middle]) / 2
    : finite[middle];
};
