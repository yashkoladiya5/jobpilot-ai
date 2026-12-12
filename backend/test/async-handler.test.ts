import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { asyncHandler } from "../src/utils/asyncHandler";
import { ApiError } from "../src/utils/ApiError";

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
