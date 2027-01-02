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
  // Only valid HTTP status codes may reach `res.status`; a bad value would
  // throw inside Express after the handler already started responding.
  const safeStatus =
    Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 599
      ? statusCode
      : 200;
  const body: Record<string, unknown> = {
    success: true,
    message,
    data,
  };
  if (options.meta !== undefined) {
    body.meta = options.meta;
  }
  res.status(safeStatus).json(body);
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
