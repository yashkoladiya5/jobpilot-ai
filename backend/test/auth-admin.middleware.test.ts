import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { isAdminUser, requireAdmin } from "../src/middleware/auth";
import { config } from "../src/config";
import { ApiError } from "../src/utils/ApiError";

const makeRequest = (userId?: string) =>
  ({
    headers: {},
    user: userId === undefined ? undefined : { id: userId },
  }) as unknown as Request;

const makeResponse = () => ({}) as Response;

describe("Admin Middleware Unit Tests", () => {
  it("matches trimmed user ids against the allowlist", () => {
    assert.equal(isAdminUser("admin-1", ["admin-1"]), true);
    assert.equal(isAdminUser("  admin-1  ", ["admin-1"]), true);
    assert.equal(isAdminUser("admin-2", ["admin-1"]), false);
    assert.equal(isAdminUser("", ["admin-1"]), false);
  });

  it("denies everyone when the allowlist is empty", () => {
    assert.equal(isAdminUser("admin-1", []), false);
    assert.equal(isAdminUser("", []), false);
  });

  it("rejects non-string ids without throwing", () => {
    for (const value of [undefined, null, 42, { id: "admin-1" }]) {
      assert.equal(
        isAdminUser(value as unknown as string, ["admin-1"]),
        false,
      );
    }
  });

  it("rejects unauthenticated requests with a 401", () => {
    let received: unknown;
    requireAdmin(makeRequest(), makeResponse(), ((error?: unknown) => {
      received = error;
    }) as NextFunction);

    assert.ok(received instanceof ApiError);
    assert.equal((received as ApiError).statusCode, 401);
  });

  it("rejects authenticated non-admins with a 403", () => {
    const previous = config.adminUserIds;
    config.adminUserIds = ["admin-1"];
    try {
      let received: unknown;
      requireAdmin(makeRequest("user-2"), makeResponse(), ((error?: unknown) => {
        received = error;
      }) as NextFunction);

      assert.ok(received instanceof ApiError);
      assert.equal((received as ApiError).statusCode, 403);
    } finally {
      config.adminUserIds = previous;
    }
  });

  it("allows an allowlisted administrator through", () => {
    const previous = config.adminUserIds;
    config.adminUserIds = ["admin-1"];
    try {
      let nextArgs: unknown[] | undefined;
      requireAdmin(
        makeRequest("admin-1"),
        makeResponse(),
        ((...args: unknown[]) => {
          nextArgs = args;
        }) as NextFunction
      );

      assert.deepEqual(nextArgs, []);
    } finally {
      config.adminUserIds = previous;
    }
  });

  it("trims the authenticated id before allowlist matching", () => {
    const previous = config.adminUserIds;
    config.adminUserIds = ["admin-1"];
    try {
      let nextArgs: unknown[] | undefined;
      requireAdmin(
        makeRequest("  admin-1  "),
        makeResponse(),
        ((...args: unknown[]) => {
          nextArgs = args;
        }) as NextFunction
      );
      assert.deepEqual(nextArgs, []);
    } finally {
      config.adminUserIds = previous;
    }
  });

  it("returns 401 for non-string user ids and 403 when the allowlist is empty", () => {
    const previous = config.adminUserIds;
    config.adminUserIds = ["admin-1"];
    try {
      const malformed = {
        headers: {},
        user: { id: 42 },
      } as unknown as Request;
      let received: unknown;
      requireAdmin(malformed, makeResponse(), ((error?: unknown) => {
        received = error;
      }) as NextFunction);
      assert.ok(received instanceof ApiError);
      assert.equal((received as ApiError).statusCode, 401);

      config.adminUserIds = [];
      let denied: unknown;
      requireAdmin(makeRequest("admin-1"), makeResponse(), ((error?: unknown) => {
        denied = error;
      }) as NextFunction);
      assert.ok(denied instanceof ApiError);
      assert.equal((denied as ApiError).statusCode, 403);
    } finally {
      config.adminUserIds = previous;
    }
  });
});
