import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import prisma from "../src/config/prisma";
import {
  auditSessionGeoAnomalies,
  enforceSessionTimeout,
  exportUserData,
  getAccountActivityDigest,
  getAccountSecurityAudit,
  getAccountSecurityChecklist,
  getBackupCodeUsageReport,
  getDeviceUsageReport,
  getPasswordExpiryReminder,
  getProfileCompleteness,
  getSignInPatternReport,
  getUserSecurityScore,
  requirePasswordReset,
  requireTwoFactorSetup,
  triggerPasswordReset,
} from "../src/controllers/auth.controller";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}
interface ListDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const resumeDelegate = prisma.resume as unknown as ListDelegate;
const jobDelegate = prisma.jobApplication as unknown as ListDelegate;
const originalFindUnique = userDelegate.findUnique;
const originalResumeFindMany = resumeDelegate.findMany;
const originalJobFindMany = jobDelegate.findMany;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
  resumeDelegate.findMany = originalResumeFindMany;
  jobDelegate.findMany = originalJobFindMany;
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
  params?: Record<string, string>;
  query?: Record<string, unknown>;
} = {}) =>
  ({
    user: { id: "user-1" },
    body: options.body ?? {},
    params: options.params ?? {},
    query: options.query ?? {},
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
  createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
  updatedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
  ...overrides,
});

const mockUser = (overrides: Record<string, unknown> = {}) => {
  userDelegate.findUnique = async () => userRow(overrides);
};

describe("Auth controller account report handlers", () => {
  it("exports account data with narrow selections", async () => {
    mockUser();
    resumeDelegate.findMany = async () => [{ id: "r-1" }];
    jobDelegate.findMany = async () => [{ id: "j-1" }];

    const result = await invoke(exportUserData, makeRequest());
    assert.equal(result.nextCalled, false);
    const data = result.res.body?.data as {
      resumes: unknown[];
      applications: unknown[];
      exportedAt: string;
    };
    assert.equal(data.resumes.length, 1);
    assert.equal(data.applications.length, 1);
    assert.ok(data.exportedAt);
  });

  it("returns security score, profile completeness, and security audit", async () => {
    mockUser();

    const score = await invoke(getUserSecurityScore, makeRequest());
    assert.equal((score.res.body?.data as { securityScore: number }).securityScore, 70);

    const completeness = await invoke(getProfileCompleteness, makeRequest());
    assert.equal(
      (completeness.res.body?.data as { completenessScore: number }).completenessScore,
      50,
    );

    const audit = await invoke(getAccountSecurityAudit, makeRequest());
    assert.equal((audit.res.body?.data as { issuesCount: number }).issuesCount, 1);
  });

  it("generates device usage, activity digest, sign-in pattern, geo, and backup-code reports", async () => {
    mockUser();

    const usage = await invoke(getDeviceUsageReport, makeRequest());
    assert.equal(usage.nextCalled, false);
    assert.equal((usage.res.body?.data as { totalSessions: number }).totalSessions, 2);
    assert.equal((usage.res.body?.data as { totalLoginEvents: number }).totalLoginEvents, 3);

    const digest = await invoke(getAccountActivityDigest, makeRequest());
    assert.equal((digest.res.body?.data as { totalEvents: number }).totalEvents, 3);

    const patterns = await invoke(getSignInPatternReport, makeRequest());
    assert.equal((patterns.res.body?.data as { loginsAnalyzed: number }).loginsAnalyzed, 3);

    const geo = await invoke(auditSessionGeoAnomalies, makeRequest());
    assert.equal(geo.nextCalled, false);
    assert.equal(
      (geo.res.body?.data as { homeLocation: string }).homeLocation,
      "San Francisco, CA",
    );

    const backup = await invoke(getBackupCodeUsageReport, makeRequest());
    assert.equal(
      (backup.res.body?.data as { totalCodes: number }).totalCodes,
      10,
    );

    const checklist = await invoke(getAccountSecurityChecklist, makeRequest());
    assert.equal(
      (checklist.res.body?.data as { checklistScore: number }).checklistScore,
      100,
    );
  });

  it("bounds the password expiry rotation window and rejects invalid query values", async () => {
    mockUser();

    const defaultWindow = await invoke(getPasswordExpiryReminder, makeRequest());
    assert.equal(
      (defaultWindow.res.body?.data as { rotationDays: number }).rotationDays,
      90,
    );

    const clamped = await invoke(
      getPasswordExpiryReminder,
      makeRequest({ query: { rotationDays: "9999" } }),
    );
    assert.equal((clamped.res.body?.data as { rotationDays: number }).rotationDays, 365);

    const invalid = await invoke(
      getPasswordExpiryReminder,
      makeRequest({ query: { rotationDays: "0" } }),
    );
    assert.ok(invalid.nextErr instanceof ApiError);
    assert.equal((invalid.nextErr as ApiError).statusCode, 400);
  });
});

describe("Auth controller administrative handlers", () => {
  it("forces a password reset for an existing target with a trimmed reason", async () => {
    mockUser();

    const ok = await invoke(
      requirePasswordReset,
      makeRequest({
        params: { targetUserId: "  target-1  " },
        body: { reason: "  Abuse report  " },
      }),
    );
    assert.equal(ok.nextCalled, false);
    assert.equal((ok.res.body?.data as { reason: string }).reason, "Abuse report");

    const missingTarget = await invoke(
      requirePasswordReset,
      makeRequest({ params: { targetUserId: "   " }, body: { reason: "Abuse" } }),
    );
    assert.ok(missingTarget.nextErr instanceof ApiError);
    assert.equal((missingTarget.nextErr as ApiError).statusCode, 400);
  });

  it("forces 2FA setup and triggers/enforces actions with validated target ids", async () => {
    mockUser();

    const setup = await invoke(
      requireTwoFactorSetup,
      makeRequest({
        params: { targetUserId: "target-1" },
        body: { reason: "  Policy  " },
      }),
    );
    assert.equal(setup.nextCalled, false);
    assert.equal((setup.res.body?.data as { reason: string }).reason, "Policy");

    const reset = await invoke(
      triggerPasswordReset,
      makeRequest({ body: { targetUserId: "  target-1  " } }),
    );
    assert.equal(reset.nextCalled, false);
    assert.equal((reset.res.body?.data as { success: boolean }).success, true);

    const timeout = await invoke(
      enforceSessionTimeout,
      makeRequest({ body: { targetUserId: "target-1" } }),
    );
    assert.equal(timeout.nextCalled, false);
    assert.equal((timeout.res.body?.data as { success: boolean }).success, true);

    for (const handler of [triggerPasswordReset, enforceSessionTimeout]) {
      const bad = await invoke(handler, makeRequest({ body: { targetUserId: "  " } }));
      assert.ok(bad.nextErr instanceof ApiError);
      assert.equal((bad.nextErr as ApiError).statusCode, 400);
    }
  });
});
