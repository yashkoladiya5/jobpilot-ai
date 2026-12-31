import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import type { NextFunction, Request, Response } from "express";
import prisma from "../src/config/prisma";
import {
  deleteAccount,
  getMe,
  login,
  register,
  updateName,
  updatePassword,
} from "../src/controllers/auth.controller";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;
const originalCreate = userDelegate.create;
const originalUpdate = userDelegate.update;
const originalDelete = userDelegate.delete;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
  userDelegate.create = originalCreate;
  userDelegate.update = originalUpdate;
  userDelegate.delete = originalDelete;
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

const makeRequest = (options: {
  body?: Record<string, unknown>;
  user?: { id?: string } | undefined;
} = {}) =>
  ({
    user: "user" in options ? options.user : { id: "user-1" },
    body: options.body ?? {},
    params: {},
    query: {},
    headers: {},
    socket: { remoteAddress: "127.0.0.1" },
  }) as unknown as Request;

const invoke = async (handler: Handler, request: Request) => {
  const res = new FakeResponse();
  let nextCalled = false;
  let nextErr: unknown;
  handler(request, res as unknown as Response, ((err?: unknown) => {
    nextCalled = true;
    nextErr = err;
  }) as NextFunction);
  const deadline = Date.now() + 3000;
  while (!nextCalled && res.body === null && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
  return { res, nextCalled, nextErr };
};

const userRow = (overrides: Record<string, unknown> = {}) => ({
  id: "user-1",
  email: "user@example.com",
  name: "User One",
  passwordHash: bcrypt.hashSync("OldPass123!", 4),
  createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
  updatedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
  ...overrides,
});

describe("Auth controller login handler", () => {
  it("logs in with normalized credentials and returns a token", async () => {
    userDelegate.findUnique = async () => userRow();

    const result = await invoke(
      login,
      makeRequest({ body: { email: "  USER@Example.COM ", password: "OldPass123!" } }),
    );

    assert.equal(result.nextCalled, false);
    assert.equal(result.res.statusCode, 200);
    assert.match(result.res.headers["cache-control"] ?? "", /no-store/);
    const data = result.res.body?.data as { user: { email: string }; token: string };
    assert.equal(data.user.email, "user@example.com");
    assert.equal(typeof data.token, "string");
  });

  it("rejects wrong credentials with 401 and malformed payloads with 400", async () => {
    userDelegate.findUnique = async () => userRow();

    const wrong = await invoke(
      login,
      makeRequest({ body: { email: "user@example.com", password: "WrongPassword1!" } }),
    );
    assert.equal(wrong.nextCalled, true);
    assert.ok(wrong.nextErr instanceof ApiError);
    assert.equal((wrong.nextErr as ApiError).statusCode, 401);

    for (const body of [
      { email: "user@example.com", password: "" },
      { email: "user@example.com", password: 42 },
      { email: "bad-email", password: "OldPass123!" },
    ]) {
      const result = await invoke(login, makeRequest({ body }));
      assert.ok(result.nextErr instanceof ApiError);
      assert.equal((result.nextErr as ApiError).statusCode, 400);
    }
  });
});

describe("Auth controller registration and profile handlers", () => {
  it("registers a new account with normalized values", async () => {
    let createdEmail: string | undefined;
    userDelegate.findUnique = async () => null;
    userDelegate.create = async (args) => {
      createdEmail = (args as { data: { email: string } }).data.email;
      return { id: "new-1", email: createdEmail, name: "New User" };
    };

    const result = await invoke(
      register,
      makeRequest({
        body: { email: " New@Example.COM ", password: "Password123!", name: " New User " },
      }),
    );

    assert.equal(result.nextCalled, false);
    assert.equal(result.res.statusCode, 201);
    assert.equal(createdEmail, "new@example.com");
    const data = result.res.body?.data as { user: { id: string }; token: string };
    assert.equal(data.user.id, "new-1");
    assert.equal(typeof data.token, "string");
  });

  it("rejects non-string registration inputs before hashing", async () => {
    for (const body of [
      { email: 42, password: "Password123!", name: "User" },
      { email: "a@b.com", password: 42, name: "User" },
      { email: "a@b.com", password: "Password123!", name: 42 },
      { email: "a@b.com", password: "Password123!", name: "   " },
    ]) {
      const result = await invoke(register, makeRequest({ body }));
      assert.ok(result.nextErr instanceof ApiError);
      assert.equal((result.nextErr as ApiError).statusCode, 400);
    }
  });

  it("fetches the current profile and rejects requests with no user id", async () => {
    userDelegate.findUnique = async () => userRow();

    const ok = await invoke(getMe, makeRequest());
    assert.equal(ok.nextCalled, false);
    assert.equal(ok.res.statusCode, 200);

    const missing = await invoke(getMe, makeRequest({ user: undefined }));
    assert.ok(missing.nextErr instanceof ApiError);
    assert.equal((missing.nextErr as ApiError).statusCode, 401);
  });

  it("deletes the account for the authenticated user", async () => {
    let deletedId: string | undefined;
    userDelegate.findUnique = async () => userRow();
    userDelegate.delete = async (args) => {
      deletedId = (args as { where: { id: string } }).where.id;
      return { id: deletedId };
    };

    const result = await invoke(deleteAccount, makeRequest());
    assert.equal(result.nextCalled, false);
    assert.equal(deletedId, "user-1");
    assert.equal(result.res.body?.data, null);
  });

  it("updates the password after checking the old one and rejecting identical values", async () => {
    userDelegate.findUnique = async () => userRow();
    let updatedHash: string | undefined;
    userDelegate.update = async (args) => {
      updatedHash = (args as { data: { passwordHash?: string } }).data.passwordHash;
      return { id: "user-1" };
    };

    const same = await invoke(
      updatePassword,
      makeRequest({ body: { oldPassword: "OldPass123!", newPassword: "OldPass123!" } }),
    );
    assert.ok(same.nextErr instanceof ApiError);
    assert.equal((same.nextErr as ApiError).statusCode, 400);

    const nonString = await invoke(
      updatePassword,
      makeRequest({ body: { oldPassword: 42, newPassword: "NewPass123!" } }),
    );
    assert.ok(nonString.nextErr instanceof ApiError);
    assert.equal((nonString.nextErr as ApiError).statusCode, 400);

    const ok = await invoke(
      updatePassword,
      makeRequest({ body: { oldPassword: "OldPass123!", newPassword: "NewPass123!" } }),
    );
    assert.equal(ok.nextCalled, false);
    assert.equal(ok.res.statusCode, 200);
    assert.equal(typeof updatedHash, "string");
  });

  it("trims update-name input and rejects malformed names", async () => {
    userDelegate.findUnique = async () => userRow();
    let updatedName: string | undefined;
    userDelegate.update = async (args) => {
      updatedName = (args as { data: { name: string } }).data.name;
      return { id: "user-1", name: updatedName };
    };

    const ok = await invoke(updateName, makeRequest({ body: { newName: "  New Name  " } }));
    assert.equal(ok.nextCalled, false);
    assert.equal(updatedName, "New Name");

    for (const newName of [42, "", "   ", "n".repeat(81)]) {
      const result = await invoke(updateName, makeRequest({ body: { newName } }));
      assert.ok(result.nextErr instanceof ApiError);
      assert.equal((result.nextErr as ApiError).statusCode, 400);
    }
  });
});
