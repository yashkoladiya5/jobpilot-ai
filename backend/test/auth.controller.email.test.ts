import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import prisma from "../src/config/prisma";
import {
  register,
  updateEmail,
  verifyEmailDomain,
} from "../src/controllers/auth.controller";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;
const originalUpdate = userDelegate.update;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
  userDelegate.update = originalUpdate;
});

class FakeResponse {
  statusCode = 200;
  headers: Record<string, string> = {};
  body: Record<string, unknown> | null = null;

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

  json(payload: Record<string, unknown>): this {
    this.body = payload;
    return this;
  }
}

type Handler = (req: Request, res: Response, next: NextFunction) => void;

const makeRequest = (body: Record<string, unknown>) =>
  ({
    user: { id: "user-1" },
    body,
    params: {},
    query: {},
    headers: {},
    socket: { remoteAddress: "127.0.0.1" },
  }) as unknown as Request;

const invoke = async (handler: Handler, request: Request) => {
  const res = new FakeResponse();
  let nextErr: unknown;
  let nextCalled = false;
  handler(request, res as unknown as Response, ((err?: unknown) => {
    nextCalled = true;
    nextErr = err;
  }) as NextFunction);
  await new Promise<void>((resolve) => setImmediate(resolve));
  return { res, nextCalled, nextErr };
};

describe("Auth controller email flow branches", () => {
  it("normalizes the email before verifying its domain", async () => {
    const result = await invoke(
      verifyEmailDomain,
      makeRequest({ email: "  User@TempMail.COM  " }),
    );

    assert.equal(result.nextCalled, false);
    assert.equal(result.res.statusCode, 200);
    assert.match(result.res.headers["cache-control"] ?? "", /no-store/);
    const data = result.res.body?.data as Record<string, unknown>;
    assert.equal(data.email, "user@tempmail.com");
    assert.equal(data.isDisposable, true);
    assert.equal(result.res.body?.message, data.message);
  });

  it("rejects missing and non-string emails before calling the service", async () => {
    for (const body of [{}, { email: 42 }, { email: "  " }, { email: "a@b.com\u0001" }]) {
      const result = await invoke(verifyEmailDomain, makeRequest(body));
      assert.equal(result.nextCalled, true);
      assert.ok(result.nextErr instanceof ApiError);
      assert.equal((result.nextErr as ApiError).statusCode, 400);
      assert.equal(result.res.body, null);
    }
  });

  it("hides duplicate-address details behind a generic registration 400", async () => {
    userDelegate.findUnique = async () => ({
      id: "existing",
      email: "taken@example.com",
    });

    const result = await invoke(
      register,
      makeRequest({
        email: "taken@example.com",
        password: "Password123!",
        name: "Taken User",
      }),
    );

    assert.equal(result.nextCalled, true);
    const error = result.nextErr as ApiError;
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    assert.match(error.message, /Unable to create an account/);
    assert.ok(!error.message.includes("taken@example.com"));
  });

  it("normalizes updateEmail values and returns the updated user", async () => {
    let updatedEmail: string | undefined;
    userDelegate.findUnique = async (args) => {
      const where = (args as { where: Record<string, unknown> }).where;
      if (where.id) return { id: "user-1", email: "old@example.com" };
      return null;
    };
    userDelegate.update = async (args) => {
      updatedEmail = (args as { data: { email: string } }).data.email;
      return { id: "user-1", email: updatedEmail };
    };

    const result = await invoke(
      updateEmail,
      makeRequest({ newEmail: "  New@Example.COM " }),
    );

    assert.equal(result.nextCalled, false);
    assert.equal(result.res.statusCode, 200);
    assert.equal(updatedEmail, "new@example.com");
    const data = result.res.body?.data as { user: { email: string } };
    assert.equal(data.user.email, "new@example.com");
  });
});
