import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import prisma from "../src/config/prisma";
import {
  analyzeAuthenticationPatterns,
  analyzePasswordAge,
  checkPasswordBreach,
  checkPasswordResetFlag,
  checkPasswordStrength,
  generateBackupCodes,
  initiateMfaSetup,
  initiatePasswordlessLogin,
  toggleTwoFactorAuth,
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
  createdAt: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000),
  updatedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
  ...overrides,
});

const mockUser = (overrides: Record<string, unknown> = {}) => {
  userDelegate.findUnique = async (args) => {
    const where = (args as { where: Record<string, unknown> }).where;
    return where.email ? null : userRow(overrides);
  };
};

describe("Auth controller MFA and toggle handlers", () => {
  it("initiates MFA setup and generates backup codes", async () => {
    mockUser();

    const mfa = await invoke(initiateMfaSetup, makeRequest());
    assert.equal(mfa.nextCalled, false);
    assert.equal((mfa.res.body?.data as { status: string }).status, "PENDING_VERIFICATION");

    const backup = await invoke(generateBackupCodes, makeRequest());
    assert.equal(backup.nextCalled, false);
    assert.equal((backup.res.body?.data as { codes: string[] }).codes.length, 10);
  });

  it("toggles two-factor auth and rejects non-boolean values", async () => {
    mockUser();

    const on = await invoke(toggleTwoFactorAuth, makeRequest({ enable: true }));
    assert.equal(on.nextCalled, false);
    assert.equal((on.res.body?.data as { is2FAEnabled: boolean }).is2FAEnabled, true);

    const off = await invoke(toggleTwoFactorAuth, makeRequest({ enable: false }));
    assert.equal((off.res.body?.data as { is2FAEnabled: boolean }).is2FAEnabled, false);

    const bad = await invoke(toggleTwoFactorAuth, makeRequest({ enable: "true" }));
    assert.ok(bad.nextErr instanceof ApiError);
    assert.equal((bad.nextErr as ApiError).statusCode, 400);
  });
});

describe("Auth controller passwordless initiation", () => {
  it("returns the generic response for unknown emails without a link", async () => {
    mockUser();

    const result = await invoke(
      initiatePasswordlessLogin,
      makeRequest({ email: "  Missing@Example.COM " }),
    );
    assert.equal(result.nextCalled, false);
    assert.equal(result.res.statusCode, 200);
    const data = result.res.body?.data as Record<string, unknown>;
    assert.equal("mockLinkForTesting" in data, false);
    assert.match(String(result.res.body?.message), /Passwordless login initiated/);
  });
});

describe("Auth controller password hygiene handlers", () => {
  it("evaluates password strength and rejects invalid payloads", async () => {
    const ok = await invoke(checkPasswordStrength, makeRequest({ password: "Abcdefgh1!xy" }));
    assert.equal(ok.nextCalled, false);
    assert.equal((ok.res.body?.data as { strength: string }).strength, "Strong");

    for (const password of ["", 42, "x".repeat(1025)]) {
      const bad = await invoke(checkPasswordStrength, makeRequest({ password }));
      assert.ok(bad.nextErr instanceof ApiError);
      assert.equal((bad.nextErr as ApiError).statusCode, 400);
    }
  });

  it("checks breach status and rejects invalid input", async () => {
    const ok = await invoke(checkPasswordBreach, makeRequest({ password: "Ab1!" }));
    assert.equal(ok.nextCalled, false);
    assert.equal((ok.res.body?.data as { breached: boolean }).breached, true);

    const bad = await invoke(checkPasswordBreach, makeRequest({ password: "" }));
    assert.ok(bad.nextErr instanceof ApiError);
    assert.equal((bad.nextErr as ApiError).statusCode, 400);
  });

  it("analyzes password age, reset flags, and authentication patterns", async () => {
    mockUser({
      id: "user-12",
      createdAt: new Date(Date.now() - 200 * 24 * 60 * 60 * 1000),
    });

    const age = await invoke(analyzePasswordAge, makeRequest());
    assert.equal(age.nextCalled, false);
    assert.equal((age.res.body?.data as { needsChange: boolean }).needsChange, true);

    const flag = await invoke(checkPasswordResetFlag, makeRequest());
    assert.equal(flag.nextCalled, false);
    assert.equal((flag.res.body?.data as { requiresReset: boolean }).requiresReset, true);

    const patterns = await invoke(analyzeAuthenticationPatterns, makeRequest());
    assert.equal(patterns.nextCalled, false);
    assert.match(
      String((patterns.res.body?.data as { riskLevel: string }).riskLevel),
      /Low|Medium|High/,
    );
  });
});
