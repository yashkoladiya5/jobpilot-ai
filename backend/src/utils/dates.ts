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
 * mutating the input date. Uses the host's local calendar, so results around a
 * daylight-saving boundary can differ from a pure 24h offset.
 */
export const addDays = (date: Date, days: number): Date => {
  const shifted = new Date(date.getTime());
  shifted.setDate(shifted.getDate() + (Number.isFinite(days) ? Math.trunc(days) : 0));
  return shifted;
};

/**
 * Returns `date` shifted by `days` on the UTC calendar. Unlike [addDays] this
 * is DST-proof, so UTC day/week bucketing never drifts by an hour when the
 * server's local timezone enters or leaves daylight saving time.
 */
export const addUtcDays = (date: Date, days: number): Date => {
  if (Number.isNaN(date.getTime())) return new Date(NaN);
  const safeDays = Number.isFinite(days) ? Math.trunc(days) : 0;
  return new Date(date.getTime() + safeDays * MS_PER_DAY);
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

/**
 * Returns a UTC-normalized copy of `date` truncated to midnight. Useful when
 * day-bucketed metrics must not depend on the server's local timezone.
 */
export const startOfDayUtc = (date: Date): Date => {
  if (Number.isNaN(date.getTime())) return date;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
};

/**
 * Returns a UTC-normalized copy of `date` truncated to the first day of its
 * month, for month-bucketed analytics groupings.
 */
export const startOfMonthUtc = (date: Date): Date => {
  if (Number.isNaN(date.getTime())) return date;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
};

/**
 * Returns a UTC-normalized copy of `date` truncated to the Monday of its week,
 * matching the weekly bucket keys used by analytics summaries.
 */
export const startOfWeekUtc = (date: Date): Date => {
  if (Number.isNaN(date.getTime())) return date;
  const start = startOfDayUtc(date);
  const offset = (start.getUTCDay() + 6) % 7; // Monday = 0
  return addUtcDays(start, -offset);
};

/** True when both dates fall on the same UTC calendar day. */
export const isSameDayUtc = (a: Date, b: Date): boolean => {
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return false;
  const first = startOfDayUtc(a).getTime();
  const second = startOfDayUtc(b).getTime();
  return first === second;
};
