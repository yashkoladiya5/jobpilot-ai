import { Response } from "express";
import { applyNoStore } from "./cache";

/** Options shared by every success response helper. */
export interface SuccessResponseOptions {
  /** Attach `no-store` and related private-cache headers. */
  noStore?: boolean;
  /** Optional metadata block (counts, timestamps, sources). */
  meta?: unknown;
}

/**
 * Single implementation of the success envelope used by every controller.
 * Keeping status codes and cache headers here means a handler cannot drift
 * from the response contract by hand-rolling its own `res.json` payload.
 */
export const sendSuccess = (
  res: Response,
  statusCode: number,
  message: string,
  data: unknown,
  options: SuccessResponseOptions = {},
): void => {
  if (options.noStore) {
    applyNoStore(res);
  }
  const body: Record<string, unknown> = {
    success: true,
    message,
    data,
  };
  if (options.meta !== undefined) {
    body.meta = options.meta;
  }
  res.status(statusCode).json(body);
};

/** 200 success envelope. */
export const ok = (
  res: Response,
  message: string,
  data: unknown,
  options?: SuccessResponseOptions,
): void => sendSuccess(res, 200, message, data, options);

/** 201 success envelope for resource creation. */
export const created = (
  res: Response,
  message: string,
  data: unknown,
  options?: SuccessResponseOptions,
): void => sendSuccess(res, 201, message, data, options);

/**
 * 204 response for delete-style endpoints. Honors `noStore` so a deleted
 * resource is never left in a shared cache behind the empty body.
 */
export const noContent = (
  res: Response,
  options: SuccessResponseOptions = {},
): void => {
  if (options.noStore) {
    applyNoStore(res);
  }
  res.status(204).send();
};
