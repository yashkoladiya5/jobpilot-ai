import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { asyncHandler } from "../src/utils/asyncHandler";
import { ApiError } from "../src/utils/ApiError";
import { logger } from "../src/utils/logger";

const makeRequest = () =>
  ({
    method: "GET",
    originalUrl: "/api/test",
  }) as unknown as Request;

const makeResponse = () => ({}) as Response;

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("asyncHandler Unit Tests", () => {
  it("runs a resolved handler without invoking next", async () => {
    let invoked = 0;
    let nextCalls = 0;
    const handler = asyncHandler(async () => {
      invoked += 1;
    });

    handler(makeRequest(), makeResponse(), (() => {
      nextCalls += 1;
    }) as NextFunction);

    await tick();
    assert.equal(invoked, 1);
    assert.equal(nextCalls, 0);
  });

  it("forwards rejected promises to next with the original error", async () => {
    const failure = new Error("database unavailable");
    let received: unknown;
    const handler = asyncHandler(async () => {
      throw failure;
    });

    handler(makeRequest(), makeResponse(), ((error: unknown) => {
      received = error;
    }) as NextFunction);

    await tick();
    assert.equal(received, failure);
  });

  it("forwards ApiError rejections unchanged so status codes survive", async () => {
    const failure = ApiError.notFound("Job application not found");
    let received: unknown;
    const handler = asyncHandler(async () => {
      throw failure;
    });

    handler(makeRequest(), makeResponse(), ((error: unknown) => {
      received = error;
    }) as NextFunction);

    await tick();
    assert.ok(received instanceof ApiError);
    assert.equal((received as ApiError).statusCode, 404);
    assert.equal((received as ApiError).message, "Job application not found");
  });

  it("supports synchronous throws inside the wrapped handler", async () => {
    let received: unknown;
    const handler = asyncHandler((() => {
      throw new Error("sync failure");
    }) as unknown as () => Promise<void>);

    handler(makeRequest(), makeResponse(), ((error: unknown) => {
      received = error;
    }) as NextFunction);

    await tick();
    assert.ok(received instanceof Error);
    assert.equal((received as Error).message, "sync failure");
  });
});

describe("asyncHandler logging branches", () => {
  it("keeps client errors silent by default but forwards them", async () => {
    const errors: unknown[][] = [];
    const originalError = logger.error;
    logger.error = ((...args: unknown[]) => {
      errors.push(args);
    }) as typeof logger.error;
    try {
      let received: unknown;
      const handler = asyncHandler(async () => {
        throw ApiError.badRequest("bad input");
      });
      handler(
        makeRequest(),
        makeResponse(),
        ((error: unknown) => {
          received = error;
        }) as NextFunction,
      );
      await tick();
      assert.ok(received instanceof ApiError);
      assert.equal(errors.length, 0);
    } finally {
      logger.error = originalError;
    }
  });

  it("logs client errors when logErrors is enabled with a stripped query", async () => {
    const errors: unknown[] = [];
    const originalError = logger.error;
    logger.error = ((...args: unknown[]) => {
      errors.push(args[0]);
    }) as typeof logger.error;
    try {
      const request = {
        method: "POST",
        originalUrl: "/api/auth/login?token=secret",
      } as unknown as Request;
      const handler = asyncHandler(async () => {
        throw ApiError.badRequest("bad input");
      }, true);
      let received: unknown;
      handler(request, makeResponse(), ((error: unknown) => {
        received = error;
      }) as NextFunction);
      await tick();
      assert.ok(received instanceof ApiError);
      assert.equal(errors.length, 1);
      const line = String(errors[0]);
      assert.match(line, /\[AsyncHandler\] POST \/api\/auth\/login failed/);
      assert.ok(!line.includes("token=secret"));
    } finally {
      logger.error = originalError;
    }
  });

  it("logs unexpected errors even without logErrors", async () => {
    const errors: unknown[][] = [];
    const originalError = logger.error;
    logger.error = ((...args: unknown[]) => {
      errors.push(args);
    }) as typeof logger.error;
    try {
      const failure = new Error("database offline");
      const handler = asyncHandler(async () => {
        throw failure;
      });
      let received: unknown;
      handler(makeRequest(), makeResponse(), ((error: unknown) => {
        received = error;
      }) as NextFunction);
      await tick();
      assert.equal(received, failure);
      assert.equal(errors.length, 1);
      assert.equal(errors[0][1], failure);
    } finally {
      logger.error = originalError;
    }
  });

  it("logs slow requests with a sanitized, bounded path", async () => {
    const warns: unknown[][] = [];
    const originalWarn = logger.warn;
    const originalNow = Date.now;
    let clock = 5_000;
    logger.warn = ((...args: unknown[]) => {
      warns.push(args);
    }) as typeof logger.warn;
    Date.now = () => clock;
    try {
      const request = {
        method: "GET",
        originalUrl: `/api/te\u0001st?token=secret`,
      } as unknown as Request;
      const handler = asyncHandler(async () => {
        clock += 2500;
      });
      handler(request, makeResponse(), (() => {}) as NextFunction);
      await tick();
      assert.equal(warns.length, 1);
      const line = String(warns[0][0]);
      assert.match(line, /GET \/api\/test took 2500ms/);
      assert.ok(!line.includes("secret"));
      assert.ok(!line.includes("\u0001"));
    } finally {
      Date.now = originalNow;
      logger.warn = originalWarn;
    }
  });

  it("logs 5xx ApiErrors by default even when logErrors is false", async () => {
    const errors: unknown[][] = [];
    const originalError = logger.error;
    logger.error = ((...args: unknown[]) => {
      errors.push(args);
    }) as typeof logger.error;
    try {
      const failure = ApiError.internal("database down");
      let received: unknown;
      const handler = asyncHandler(async () => {
        throw failure;
      });
      handler(
        makeRequest(),
        makeResponse(),
        ((error: unknown) => {
          received = error;
        }) as NextFunction,
      );
      await tick();
      assert.equal(received, failure);
      assert.equal(errors.length, 1);
      assert.equal(errors[0][1], failure);
    } finally {
      logger.error = originalError;
    }
  });

  it("uses url fallback, missing method, and bounds long paths", async () => {
    const warns: unknown[][] = [];
    const originalWarn = logger.warn;
    const originalNow = Date.now;
    let clock = 10_000;
    logger.warn = ((...args: unknown[]) => {
      warns.push(args);
    }) as typeof logger.warn;
    Date.now = () => clock;
    try {
      const longPath = `/api/${"a".repeat(300)}?token=secret`;
      const request = {
        url: longPath,
      } as unknown as Request;
      const handler = asyncHandler(async () => {
        clock += 2001;
      });
      handler(request, makeResponse(), (() => {}) as NextFunction);
      await tick();
      assert.equal(warns.length, 1);
      const line = String(warns[0][0]);
      assert.match(line, /^\[AsyncHandler\] Slow request \? \/api\//);
      assert.ok(!line.includes("token=secret"));
      assert.ok(!line.includes("a".repeat(201)));
    } finally {
      Date.now = originalNow;
      logger.warn = originalWarn;
    }
  });

  it("does not log fast requests", async () => {
    const warns: unknown[][] = [];
    const originalWarn = logger.warn;
    logger.warn = ((...args: unknown[]) => {
      warns.push(args);
    }) as typeof logger.warn;
    try {
      const handler = asyncHandler(async () => {});
      handler(makeRequest(), makeResponse(), (() => {}) as NextFunction);
      await tick();
      assert.equal(warns.length, 0);
    } finally {
      logger.warn = originalWarn;
    }
  });
});
