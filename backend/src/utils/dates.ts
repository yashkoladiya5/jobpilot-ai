export const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Returns a Date object `days` in the past (local time-based).
 * Non-finite or fractional inputs are truncated; non-finite becomes 0 days.
 */
export const daysAgo = (days: number): Date => {
  const safeDays = Number.isFinite(days) ? Math.trunc(days) : 0;
  const date = new Date();
  date.setDate(date.getDate() - safeDays);
  return date;
};

/**
 * Returns the leading `length` characters of the UTC ISO timestamp, which is
 * what both date/month bucketing keys are derived from.
 * Invalid dates yield an empty string instead of `"Invalid Date"` keys.
 */
const isoPrefix = (date: Date, length: number): string =>
  Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, length);

/**
 * Formats a Date as a YYYY-MM-DD key for grouping metrics by day.
 */
export const dateKey = (date: Date): string => isoPrefix(date, 10);

/**
 * Formats a Date as a YYYY-MM key for grouping metrics by month.
 */
export const monthKey = (date: Date): string => isoPrefix(date, 7);

/**
 * Returns `date` shifted by `days` (negative shifts into the future) without
 * mutating the input date.
 */
export const addDays = (date: Date, days: number): Date => {
  const shifted = new Date(date.getTime());
  shifted.setDate(shifted.getDate() + (Number.isFinite(days) ? Math.trunc(days) : 0));
  return shifted;
};

/**
 * Returns the number of whole days between `from` and `to` (inclusive of
 * partial days), floored and clamped to a minimum of 1. Invalid inputs
 * (or a negative span) collapse to 1 rather than producing NaN.
 */
export const elapsedDays = (from: Date, to: Date = new Date()): number => {
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 1;
  const diff = Math.floor((to.getTime() - from.getTime()) / MS_PER_DAY);
  return Math.max(1, Number.isFinite(diff) ? diff : 1);
};
