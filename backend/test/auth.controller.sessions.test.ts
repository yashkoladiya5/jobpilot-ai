import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import prisma from "../src/config/prisma";
import {
  getLoginHistory,
  getLoginStreak,
  revokeAllSessions,
  revokeOtherSessions,
  terminateIdleSessions,
  verifySessionHealth,
} from "../src/controllers/auth.controller";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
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

const makeRequest = (body: Record<string, unknown> = {}) =>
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
  let nextCalled = false;
  let nextErr: unknown;
  handler(request, res as unknown as Response, ((err?: unknown) => {
    nextCalled = true;
    nextErr = err;
  }) as NextFunction);
  await new Promise<void>((resolve) => setImmediate(resolve));
  return { res, nextCalled, nextErr };
};

const userRow = (overrides: Record<string, unknown> = {}) => ({
  id: "user-1",
  email: "user@example.com",
  name: "User One",
  createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
  updatedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
  ...overrides,
});

describe("Auth controller session handlers", () => {
  it("returns login history with no-store headers", async () => {
    userDelegate.findUnique = async () => userRow();

    const result = await invoke(getLoginHistory, makeRequest());
    assert.equal(result.nextCalled, false);
    assert.match(result.res.headers["cache-control"] ?? "", /no-store/);
    const data = result.res.body?.data as Array<{ status: string }>;
    assert.equal(data.length, 3);
  });

  it("verifies session health and surfaces a missing session user", async () => {
    userDelegate.findUnique = async () =>
      userRow({ updatedAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000) });
    const ok = await invoke(verifySessionHealth, makeRequest());
    assert.equal(ok.nextCalled, false);
    assert.equal((ok.res.body?.data as { healthStatus: string }).healthStatus, "WARNING");

    userDelegate.findUnique = async () => null;
    const missing = await invoke(verifySessionHealth, makeRequest());
    assert.ok(missing.nextErr instanceof ApiError);
    assert.equal((missing.nextErr as ApiError).statusCode, 401);
  });

  it("revokes other sessions using a trimmed current session id", async () => {
    userDelegate.findUnique = async () => userRow();

    const result = await invoke(
      revokeOtherSessions,
      makeRequest({ currentSessionId: "  sess_2  " }),
    );
    assert.equal(result.nextCalled, false);
    assert.equal(
      (result.res.body?.data as { retainedSessionId: string }).retainedSessionId,
      "sess_2",
    );

    const blank = await invoke(revokeOtherSessions, makeRequest({ currentSessionId: "  " }));
    assert.ok(blank.nextErr instanceof ApiError);
    assert.equal((blank.nextErr as ApiError).statusCode, 400);
  });

  it("passes only numeric idle thresholds to the service", async () => {
    userDelegate.findUnique = async () => userRow();

    const numeric = await invoke(
      terminateIdleSessions,
      makeRequest({ idleThresholdMinutes: 30 }),
    );
    assert.equal(
      (numeric.res.body?.data as { idleThresholdMinutes: number }).idleThresholdMinutes,
      30,
    );

    const ignored = await invoke(
      terminateIdleSessions,
      makeRequest({ idleThresholdMinutes: "30" }),
    );
    assert.equal(
      (ignored.res.body?.data as { idleThresholdMinutes: number }).idleThresholdMinutes,
      60,
    );

    const invalid = await invoke(
      terminateIdleSessions,
      makeRequest({ idleThresholdMinutes: 2 }),
    );
    assert.ok(invalid.nextErr instanceof ApiError);
    assert.equal((invalid.nextErr as ApiError).statusCode, 400);
  });

  it("revokes all sessions and returns a login streak", async () => {
    userDelegate.findUnique = async () => userRow();

    const revoked = await invoke(revokeAllSessions, makeRequest());
    assert.equal(revoked.nextCalled, false);
    assert.ok((revoked.res.body?.data as { revokedCount: number }).revokedCount >= 1);

    const streak = await invoke(getLoginStreak, makeRequest());
    assert.equal(streak.nextCalled, false);
    assert.equal((streak.res.body?.data as { userId: string }).userId, "user-1");
  });
});
