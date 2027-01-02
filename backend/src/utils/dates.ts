export const MS_PER_DAY = 1000 * 60 * 60 * 24;
export const MS_PER_HOUR = 1000 * 60 * 60;
export const MS_PER_MINUTE = 1000 * 60;

/** True when the value is a Date holding a real (non-NaN) timestamp. */
export const isValidDate = (value: unknown): value is Date =>
  value instanceof Date && !Number.isNaN(value.getTime());

/**
 * Matches ISO-8601 calendar dates with an optional time and offset. Date-only
 * values parse as UTC, and times without an offset are treated as UTC so the
 * server's local timezone can never shift a stored timestamp.
 */
const ISO_DATE_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|([+-])(\d{2}):?(\d{2}))?)?$/;

/** True when the year/month/day triple names a real calendar date. */
const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

/** True when the value is a syntactically valid ISO-8601 date string. */
export const isValidIsoDateString = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const raw = value.trim();
  const match = ISO_DATE_PATTERN.exec(raw);
  if (!match) return false;
  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = match;
  if (!isValidCalendarDate(Number(year), Number(month), Number(day))) return false;
  if (hour !== undefined) {
    if (Number(hour) > 23 || Number(minute) > 59) return false;
    if (second !== undefined && Number(second) > 59) return false;
  }
  if (offsetHour !== undefined) {
    if (Number(offsetHour) > 23 || Number(offsetMinute) > 59) return false;
  }
  const parsed = new Date(raw.includes(" ") ? raw.replace(" ", "T") : raw);
  return !Number.isNaN(parsed.getTime());
};

/** Parses an ISO-8601 date string timezone-safely, returning null when invalid. */
export const parseIsoDate = (value: unknown): Date | null => {
  if (!isValidIsoDateString(value)) return null;
  const raw = value.trim().replace(" ", "T");
  const hasTime = raw.includes("T");
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const parsed = new Date(hasTime && !hasOffset ? `${raw}Z` : raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/** Returns a fresh Date `hours` in the past; non-finite inputs collapse to now. */
export const hoursAgo = (hours: number): Date =>
  new Date(Date.now() - (Number.isFinite(hours) ? Math.trunc(hours) : 0) * MS_PER_HOUR);

/**
 * Returns a human-readable "x minutes ago" style label for activity feeds.
 * Future timestamps and invalid dates fall back to "just now" so the UI never
 * renders "-3 hours ago" or "Invalid Date".
 */
export const relativeTimeLabel = (date: Date, now: Date = new Date()): string => {
  if (!isValidDate(date) || !isValidDate(now)) return "just now";
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < MS_PER_MINUTE) return "just now";

  const minutes = Math.floor(diffMs / MS_PER_MINUTE);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;

  const hours = Math.floor(diffMs / MS_PER_HOUR);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;

  const days = Math.floor(diffMs / MS_PER_DAY);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"} ago`;

  const years = Math.max(1, Math.floor(days / 365));
  return `${years} ${years === 1 ? "year" : "years"} ago`;
};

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
  // Compare UTC day starts so a span that crosses midnight counts as a full
  // day even when fewer than 24 hours elapsed (e.g. 23:00 -> 01:00).
  const diff = Math.floor(
    (startOfDayUtc(to).getTime() - startOfDayUtc(from).getTime()) / MS_PER_DAY
  );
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

/**
 * Inclusive count of whole UTC days between `from` and `to`; a same-day span
 * counts as 1. Non-finite spans or invalid dates yield 1 so streaks and
 * windows never report a zero day count.
 */
export const inclusiveDaySpan = (from: Date, to: Date): number => {
  if (!isValidDate(from) || !isValidDate(to)) return 1;
  // Day boundaries are compared on the UTC calendar: an evening-to-morning
  // span touches two calendar days even though it is only a few hours long.
  const diff = Math.floor(
    (startOfDayUtc(to).getTime() - startOfDayUtc(from).getTime()) / MS_PER_DAY
  );
  return Math.max(1, Number.isFinite(diff) ? diff + 1 : 1);
};

/** Clamps `date` into the optional [min, max] bounds without mutating inputs. */
export const clampDate = (date: Date, min?: Date | null, max?: Date | null): Date => {
  const time = date.getTime();
  if (Number.isNaN(time)) return new Date(time);
  let clamped = time;
  if (isValidDate(min)) clamped = Math.max(clamped, min.getTime());
  if (isValidDate(max)) clamped = Math.min(clamped, max.getTime());
  return new Date(clamped);
};

/**
 * True when two date ranges share at least one instant. Inverted ranges are
 * normalized, and any invalid endpoint makes the ranges non-overlapping.
 */
export const rangesOverlap = (
  first: { start: Date; end: Date },
  second: { start: Date; end: Date }
): boolean => {
  if (
    !isValidDate(first.start) || !isValidDate(first.end) ||
    !isValidDate(second.start) || !isValidDate(second.end)
  ) {
    return false;
  }
  const firstStart = Math.min(first.start.getTime(), first.end.getTime());
  const firstEnd = Math.max(first.start.getTime(), first.end.getTime());
  const secondStart = Math.min(second.start.getTime(), second.end.getTime());
  const secondEnd = Math.max(second.start.getTime(), second.end.getTime());
  return firstStart <= secondEnd && secondStart <= firstEnd;
};

/** True when the given date falls on a Saturday or Sunday (UTC). */
export const isWeekendUtc = (date: Date): boolean => {
  if (Number.isNaN(date.getTime())) return false;
  const day = date.getUTCDay();
  return day === 0 || day === 6;
};

/** Whole business days between two dates, excluding weekends. */
export const businessDaysBetween = (from: Date, to: Date): number => {
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  const start = startOfDayUtc(from);
  const end = startOfDayUtc(to);
  if (end < start) return 0;
  // Every consecutive 7-day block contains exactly 5 weekdays, so only the
  // final partial week (at most 6 days) needs to be walked individually.
  const totalDays = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
  const fullWeeks = Math.floor(totalDays / 7);
  let days = fullWeeks * 5;
  for (let offset = fullWeeks * 7 + 1; offset <= totalDays; offset += 1) {
    const day = new Date(start.getTime() + offset * MS_PER_DAY);
    if (!isWeekendUtc(day)) days += 1;
  }
  return days;
};

/** True when the given UTC year has 366 days. */
export const isLeapYearUtc = (year: number): boolean =>
  Number.isInteger(year) && (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0));

/** Start of the UTC year for the given date. */
export const startOfYearUtc = (date: Date): Date => {
  if (Number.isNaN(date.getTime())) return new Date(NaN);
  return new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
};

/**
 * Whole calendar days from `from` until `to` (negative when `to` is earlier).
 * Comparing UTC day starts keeps the result stable regardless of time of day.
 */
export const daysUntil = (to: Date, from: Date = new Date()): number => {
  if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime())) return 0;
  return Math.round(
    (startOfDayUtc(to).getTime() - startOfDayUtc(from).getTime()) / MS_PER_DAY,
  );
};

/**
 * True when `date` falls on or between `days` days ago and today (UTC days).
 * Invalid dates and negative windows are rejected rather than treated as recent.
 */
export const isWithinRecentDays = (
  date: Date,
  days: number,
  now: Date = new Date(),
): boolean => {
  if (Number.isNaN(date.getTime())) return false;
  if (!Number.isFinite(days) || days < 0) return false;
  const start = startOfDayUtc(addUtcDays(now, -Math.floor(days)));
  const target = startOfDayUtc(date);
  return target >= start && target <= startOfDayUtc(now);
};
