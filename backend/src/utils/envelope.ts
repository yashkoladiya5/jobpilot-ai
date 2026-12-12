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
 * Wraps paginated data in the success envelope, always returning a numeric
 * `pagination` block so clients can compute page counts without null checks.
 */
export const paginatedEnvelope = <T>(
  items: readonly T[],
  meta: { page: number; limit: number; total: number },
  message = "OK"
): ApiEnvelope<{ items: T[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> => {
  const limit = meta.limit > 0 ? meta.limit : 1;
  return successEnvelope(
    {
      items: [...items],
      pagination: {
        page: meta.page,
        limit,
        total: meta.total,
        totalPages: Math.ceil(meta.total / limit),
      },
    },
    message
  );
};
