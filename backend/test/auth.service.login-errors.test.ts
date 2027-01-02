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

describe("AuthService.login validation ordering", () => {
  it("validates the email before the password", async () => {
    let lookups = 0;
    delegate.findUnique = async () => {
      lookups += 1;
      return null;
    };
    const service = new AuthService();

    await assert.rejects(
      () => service.login("not-an-email", "A".repeat(200)),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 400 &&
        /valid email/i.test(error.message),
    );
    assert.equal(lookups, 0);
  });

  it("rejects non-string and empty passwords before querying", async () => {
    let lookups = 0;
    delegate.findUnique = async () => {
      lookups += 1;
      return null;
    };
    const service = new AuthService();

    for (const password of ["", null, undefined, 42]) {
      await assert.rejects(
        () => service.login("user@example.com", password as unknown as string),
        (error: unknown) => error instanceof ApiError && error.statusCode === 400,
      );
    }
    assert.equal(lookups, 0);
  });

  it("does not leak whether the account exists for a malformed password", async () => {
    const service = new AuthService();
    const messages: string[] = [];
    delegate.findUnique = async () => ({ id: "u1", email: "user@example.com" });

    await assert.rejects(
      () => service.login("user@example.com", "A".repeat(129)),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        messages.push(error.message);
        return true;
      },
    );
    delegate.findUnique = async () => null;
    await assert.rejects(
      () => service.login("missing@example.com", "A".repeat(129)),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        messages.push(error.message);
        return true;
      },
    );
    assert.deepEqual(messages, [
      "Password must not exceed 128 characters",
      "Password must not exceed 128 characters",
    ]);
  });
});
