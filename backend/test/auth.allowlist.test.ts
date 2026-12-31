import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { isAdminUser, requireAdmin } from "../src/middleware/auth";
import { config } from "../src/config";
import { ApiError } from "../src/utils/ApiError";

describe("Admin allowlist matching edge cases", () => {
  it("trims whitespace around allowlist entries as well as the user id", () => {
    assert.equal(isAdminUser("admin-1", [" admin-1 "]), true);
    assert.equal(isAdminUser("  admin-1  ", ["\tadmin-1\n"]), true);
    assert.equal(isAdminUser("admin-1", ["admin-1", " admin-2 "]), true);
  });

  it("rejects blank and non-string allowlist entries without throwing", () => {
    assert.equal(isAdminUser("   ", ["admin-1"]), false);
    assert.equal(isAdminUser("admin-1", ["", "   "]), false);
    assert.equal(
      isAdminUser("admin-1", [42 as unknown as string, "admin-1"]),
      true,
    );
    assert.equal(
      isAdminUser("admin-1", [null as unknown as string, undefined as unknown as string]),
      false,
    );
  });

  it("compares administrators case-sensitively", () => {
    assert.equal(isAdminUser("Admin-1", ["admin-1"]), false);
    assert.equal(isAdminUser("admin-1", ["ADMIN-1"]), false);
  });

  it("honors padded config allowlist entries in requireAdmin", () => {
    const previous = config.adminUserIds;
    config.adminUserIds = ["  admin-padded  "];
    try {
      let nextArgs: unknown[] | undefined;
      requireAdmin(
        { headers: {}, user: { id: "admin-padded" } } as unknown as Request,
        {} as Response,
        ((...args: unknown[]) => {
          nextArgs = args;
        }) as NextFunction,
      );
      assert.deepEqual(nextArgs, []);
    } finally {
      config.adminUserIds = previous;
    }
  });

  it("returns 403 when config only contains blank allowlist entries", () => {
    const previous = config.adminUserIds;
    config.adminUserIds = ["   "];
    try {
      let received: unknown;
      requireAdmin(
        { headers: {}, user: { id: "admin-1" } } as unknown as Request,
        {} as Response,
        ((err?: unknown) => {
          received = err;
        }) as NextFunction,
      );
      assert.ok(received instanceof ApiError);
      assert.equal((received as ApiError).statusCode, 403);
    } finally {
      config.adminUserIds = previous;
    }
  });
});
