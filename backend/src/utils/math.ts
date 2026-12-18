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

/** Clamps `value` into [0, 100] — the range used by every score in the app. */
export const clampPercent = (value: number): number => clampNumber(value, 0, 100);

/** Clamps `value` into the unit interval [0, 1] used by ratios and weights. */
export const clamp01 = (value: number): number => clampNumber(value, 0, 1);

/** Clamps `value` into [min, max] and rounds to the nearest integer. */
export const clampInt = (value: number, min: number, max: number): number => {
  const low = Number.isFinite(min) ? Math.ceil(min) : 0;
  const high = Number.isFinite(max) ? Math.floor(max) : low;
  const [start, end] = low <= high ? [low, high] : [high, low];
  return Math.round(clampNumber(value, start, end));
};

/**
 * Linear interpolation between `start` and `end` by `t` (clamped to [0, 1]).
 * Non-finite inputs return `start` rather than producing NaN, which keeps
 * progress bars and gauges stable when their inputs are missing.
 */
export const lerp = (start: number, end: number, t: number): number => {
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(t)) {
    return Number.isFinite(start) ? start : 0;
  }
  const clamped = Math.min(1, Math.max(0, t));
  return start + (end - start) * clamped;
};

/**
 * Clamps `percent` into [0, 100], rounds it, and appends a `%` sign for
 * badges/labels. Non-finite input renders as "0%".
 */
export const formatPercent = (percent: number): string =>
  `${Math.round(clampPercent(percent))}%`;

/**
 * Returns how far `value` has travelled through [min, max] as a 0–100
 * percentage. A zero-width or inverted range yields 0 rather than dividing by
 * zero.
 */
export const progressPercent = (value: number, min = 0, max = 100): number => {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return 0;
  if (max <= min) return 0;
  return clampPercent(((value - min) / (max - min)) * 100);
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
 * Shifts a number's decimal point by `places` positions using string exponent
 * arithmetic, which stays exact where `value * 10 ** places` does not:
 * `1.005 * 100` evaluates to 100.49999999999999, so the naive multiply rounds
 * 1.005 down to 1 instead of up to 1.01.
 */
const shiftDecimal = (value: number, places: number): number => {
  const [coefficient, exponent] = value.toExponential().split("e");
  return Number(`${coefficient}e${Number(exponent) + places}`);
};

/**
 * Rounds to `decimals` decimal places (default 0). Non-finite values and
 * negative decimal counts pass through unchanged. Negative zero is normalized
 * to plain zero so rounded metrics never render as "-0".
 */
export const roundTo = (value: number, decimals = 0): number => {
  if (!Number.isFinite(value) || !Number.isFinite(decimals) || decimals < 0) return value;
  const places = Math.min(Math.floor(decimals), 20);
  if (places === 0) {
    const rounded = Math.round(value);
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  const shifted = shiftDecimal(value, places);
  if (!Number.isFinite(shifted)) return value;
  const rounded = shiftDecimal(Math.round(shifted), -places);
  return Object.is(rounded, -0) ? 0 : rounded;
};

/** Arithmetic mean of finite values; returns `fallback` for empty input. */
export const mean = (values: readonly number[], fallback = 0): number => {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return fallback;
  return finite.reduce((sum, value) => sum + value, 0) / finite.length;
};

/** Sums finite values only; empty or all-invalid input yields 0. */
export const sum = (values: readonly number[]): number => {
  let total = 0;
  for (const value of values) {
    if (Number.isFinite(value)) total += value;
  }
  return total;
};

/** Alias for [mean] with an explicit name for stats call sites. */
export const average = (values: readonly number[], fallback = 0): number =>
  mean(values, fallback);

/**
 * Percentage change from `from` to `to`. A zero or non-finite baseline returns
 * `fallback` instead of dividing by zero.
 */
export const percentChange = (from: number, to: number, fallback = 0): number => {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === 0) return fallback;
  const change = ((to - from) / Math.abs(from)) * 100;
  return Number.isFinite(change) ? change : fallback;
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

/** Weighted average of values with matching weights; ignores invalid pairs. */
export const weightedAverage = (
  values: readonly number[],
  weights: readonly number[],
  fallback = 0,
): number => {
  const size = Math.min(values.length, weights.length);
  let total = 0;
  let weightSum = 0;
  for (let index = 0; index < size; index += 1) {
    const value = values[index];
    const weight = weights[index];
    if (!Number.isFinite(value) || !Number.isFinite(weight) || weight <= 0) continue;
    total += value * weight;
    weightSum += weight;
  }
  return weightSum > 0 ? total / weightSum : fallback;
};

/** Population variance of finite values; 0 for fewer than two values. */
export const variance = (values: readonly number[]): number => {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length < 2) return 0;
  const avg = finite.reduce((sum, value) => sum + value, 0) / finite.length;
  return finite.reduce((sum, value) => sum + (value - avg) ** 2, 0) / finite.length;
};
