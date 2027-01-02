import { totalPages } from "./pagination";

/**
 * Success/error envelope helpers mirrored by the Flutter client. Keeping the
 * shape in one place means a field rename cannot silently break one controller
 * while the rest keep the old contract.
 */
export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T | null;
  errors: unknown;
}

/** Error envelope shape returned by the global error handler. */
export interface ErrorEnvelope {
  success: false;
  message: string;
  errors: unknown;
  meta: unknown;
  data: null;
  requestId?: string;
}

/** Wraps a payload in the standard success envelope. */
export const successEnvelope = <T>(
  data: T,
  message = "OK"
): ApiEnvelope<T> => ({
  success: true,
  message,
  data,
  errors: null,
});

/**
 * Wraps an error response in the standard failure envelope, matching the
 * shape returned by the global error handler.
 */
export const errorEnvelope = (
  message: string,
  errors: unknown = null,
  meta: unknown = null,
  requestId?: string
): ErrorEnvelope => ({
  success: false,
  message,
  errors,
  meta,
  data: null,
  ...(requestId ? { requestId } : {}),
});

/**
 * Wraps paginated data in the success envelope, always returning a numeric
 * `pagination` block so clients can compute page counts without null checks.
 * Shares the `totalPages` helper with the request-side metadata so an empty
 * result reports one page in both places (instead of 0 vs 1).
 */
export const paginatedEnvelope = <T>(
  items: readonly T[],
  meta: { page: number; limit: number; total: number },
  message = "OK"
): ApiEnvelope<{ items: T[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> => {
  const page = Number.isFinite(meta.page) && meta.page >= 1 ? Math.floor(meta.page) : 1;
  const limit = Number.isFinite(meta.limit) && meta.limit >= 1 ? Math.floor(meta.limit) : 1;
  const total = Number.isFinite(meta.total) && meta.total > 0 ? Math.floor(meta.total) : 0;
  return successEnvelope(
    {
      items: [...items],
      pagination: {
        page,
        limit,
        total,
        totalPages: totalPages(total, limit),
      },
    },
    message
  );
};
