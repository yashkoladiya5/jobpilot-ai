/**
 * Pagination offset math shared by list endpoints. Kept pure so the guard
 * rails (never page 0, never a zero/negative limit) can be unit-tested without
 * a database.
 */
export interface PageWindow {
  page: number;
  limit: number;
  skip: number;
  take: number;
}

/**
 * Computes a Prisma-style `skip`/`take` window from 1-based `page` and a
 * `limit`. Non-finite or out-of-range inputs are clamped: page is at least 1,
 * limit is within [1, maxLimit], so a caller can never request an unbounded
 * query or a negative offset.
 */
export const pageWindow = (
  page: number,
  limit: number,
  maxLimit = 100
): PageWindow => {
  const flooredMax = Math.floor(maxLimit);
  const safeMax = Number.isFinite(maxLimit) && flooredMax >= 1 ? flooredMax : 100;
  const safePage =
    Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
  const safeLimit =
    Number.isFinite(limit) && limit >= 1
      ? Math.min(safeMax, Math.floor(limit))
      : Math.min(safeMax, 20);
  // A huge page number overflows `(page - 1) * limit` to Infinity, which
  // Prisma rejects; clamp to the largest safe offset so the query still
  // returns an empty page instead of failing with a 500.
  const skip = Math.min((safePage - 1) * safeLimit, Number.MAX_SAFE_INTEGER);
  return {
    page: safePage,
    limit: safeLimit,
    skip,
    take: safeLimit,
  };
};

/** Total page count for `total` rows at `limit` per page (minimum 1). */
export const totalPages = (total: number, limit: number): number => {
  if (!Number.isFinite(total) || total <= 0) return 1;
  const rows = Math.floor(total);
  if (rows <= 0) return 1;
  if (!Number.isFinite(limit) || limit <= 0) return 1;
  const perPage = Math.floor(limit);
  if (perPage <= 0) return 1;
  return Math.ceil(rows / perPage);
};

/** Navigation metadata block for a paginated list response. */
export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

/**
 * Builds the meta block attached to paginated endpoints. The page/limit are
 * sanitized through `pageWindow` first, so `hasPrevious`/`hasNext` can never
 * disagree with the window actually applied to the query.
 */
export const buildPageMeta = (
  page: number,
  limit: number,
  total: number,
  maxLimit = 100,
): PageMeta => {
  const window = pageWindow(page, limit, maxLimit);
  const pages = totalPages(total, window.limit);
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  return {
    page: window.page,
    limit: window.limit,
    total: safeTotal,
    totalPages: pages,
    hasPrevious: window.page > 1,
    hasNext: window.page < pages,
  };
};
