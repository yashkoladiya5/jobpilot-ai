import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { errorHandler } from "../src/middleware/errorHandler";
import { logger } from "../src/utils/logger";

class FakeResponse {
  headersSent = false;
  statusCode = 200;
  headers: Record<string, string> = {};
  body: unknown = null;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  getHeader(name: string): string | undefined {
    return this.headers[name.toLowerCase()];
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  json(payload: unknown): this {
    this.body = payload;
    return this;
  }
}

describe("errorHandler log context sanitization", () => {
  it("strips query strings, control bytes, and oversized paths before logging", () => {
    const calls: unknown[][] = [];
    const originalWarn = logger.warn;
    (logger as unknown as { warn: (...args: unknown[]) => void }).warn = (
      ...args: unknown[]
    ) => {
      calls.push(args);
    };

    try {
      const failure = z.object({ body: z.object({ id: z.string().uuid() }) })
        .safeParse({ body: { id: "nope" } }).error!;
      const request = {
        method: "POST",
        originalUrl: `/api/${"x".repeat(400)}\u0000\u001f\n?access_token=secret`,
        url: "/api/ignored",
        get: () => undefined,
      } as unknown as Request;
      const response = new FakeResponse();

      errorHandler(
        failure as unknown as Error,
        request,
        response as unknown as Response,
        (() => {}) as NextFunction,
      );

      assert.equal(calls.length, 1);
      const meta = calls[0][1] as Record<string, unknown>;
      const path = String(meta.path);
      assert.equal(path.includes("?"), false);
      assert.equal(path.includes("secret"), false);
      assert.equal(path.includes("\u0000"), false);
      assert.equal(path.includes("\n"), false);
      assert.equal(path.length, 200);
      assert.ok(path.startsWith("/api/xxxx"));
    } finally {
      (logger as unknown as { warn: (...args: unknown[]) => void }).warn =
        originalWarn;
    }
  });
});
