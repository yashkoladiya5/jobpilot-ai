import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = delegate.findUnique;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
});

describe("AuthService.login input guards", () => {
  it("rejects oversized passwords before querying the database", async () => {
    let lookups = 0;
    delegate.findUnique = async () => {
      lookups += 1;
      return null;
    };
    const service = new AuthService();

    await assert.rejects(
      () => service.login("user@example.com", "A1!".repeat(50)),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 400 &&
        /must not exceed 128/.test(error.message),
    );
    assert.equal(lookups, 0);
  });

  it("rejects control characters before querying the database", async () => {
    let lookups = 0;
    delegate.findUnique = async () => {
      lookups += 1;
      return null;
    };
    const service = new AuthService();

    for (const password of ["Pass\u0000word1!", "Pass\nword1!", "Pass\u007fword1!"]) {
      await assert.rejects(
        () => service.login("user@example.com", password),
        (error: unknown) =>
          error instanceof ApiError &&
          error.statusCode === 400 &&
          /invalid characters/.test(error.message),
      );
    }
    assert.equal(lookups, 0);
  });

  it("accepts a password at the 128-character boundary for lookup", async () => {
    let lookups = 0;
    delegate.findUnique = async () => {
      lookups += 1;
      return null;
    };
    const service = new AuthService();
    const password = `A1!${"x".repeat(125)}`;
    assert.equal(password.length, 128);

    await assert.rejects(
      () => service.login("user@example.com", password),
      (error: unknown) => error instanceof ApiError && error.statusCode === 401,
    );
    assert.equal(lookups, 1);
  });
});
