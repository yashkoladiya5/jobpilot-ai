import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import prisma from "../src/config/prisma";
import {
  getActiveSessions,
  initiateSmsTwoFactor,
  login,
  register,
  registerDevice,
  requirePasswordReset,
  revokeSession,
  trustDevice,
  updateEmail,
  verifyEmailDomain,
  verifyMfaSetup,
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

const mockUser = () => {
  userDelegate.findUnique = async () => ({
    id: "user-1",
    email: "user@example.com",
    name: "User One",
    passwordHash: "hash",
    createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
    updatedAt: new Date(),
  });
};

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
  headers?: Record<string, string | string[]>;
  socketIp?: string;
} = {}) =>
  ({
    user: { id: "user-1" },
    body: options.body ?? {},
    params: options.params ?? {},
    query: options.query ?? {},
    headers: options.headers ?? {},
    socket: { remoteAddress: options.socketIp ?? "127.0.0.1" },
  }) as unknown as Request;

const invoke = async (
  handler: Handler,
  request: Request,
): Promise<{ res: FakeResponse; nextCalled: boolean; nextErr: unknown }> => {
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

const expectBadRequest = async (handler: Handler, request: Request) => {
  const result = await invoke(handler, request);
  assert.equal(result.nextCalled, true);
  assert.ok(result.nextErr instanceof ApiError);
  assert.equal((result.nextErr as ApiError).statusCode, 400);
  assert.equal(result.res.body, null);
};

const dataOf = (res: FakeResponse) => res.body?.data as Record<string, unknown>;

describe("Auth controller device registration", () => {
  it("registers a device without an optional name using a fallback", async () => {
    mockUser();

    const result = await invoke(
      registerDevice,
      makeRequest({ body: { fingerprint: "abcdef123456" } }),
    );

    assert.equal(result.nextCalled, false);
    assert.equal(result.res.statusCode, 200);
    assert.match(result.res.headers["cache-control"] ?? "", /no-store/);
    assert.equal(dataOf(result.res).deviceId, "dev_abcdef12");
    assert.equal(dataOf(result.res).deviceName, "Unknown Device");
  });

  it("trims fingerprint and device name and falls back for blank names", async () => {
    mockUser();

    const result = await invoke(
      registerDevice,
      makeRequest({
        body: { fingerprint: "  abcdef123456  ", deviceName: "   " },
      }),
    );

    assert.equal(result.nextCalled, false);
    assert.equal(dataOf(result.res).deviceId, "dev_abcdef12");
    assert.equal(dataOf(result.res).deviceName, "Unknown Device");
  });

  it("rejects blank fingerprints and malformed device names", async () => {
    mockUser();

    await expectBadRequest(
      registerDevice,
      makeRequest({ body: { fingerprint: "   " } }),
    );
    await expectBadRequest(
      registerDevice,
      makeRequest({ body: { fingerprint: "abc", deviceName: 42 } }),
    );
    await expectBadRequest(
      registerDevice,
      makeRequest({
        body: { fingerprint: "abc", deviceName: "n".repeat(121) },
      }),
    );
  });

  it("trims trusted device values and validates their bounds", async () => {
    mockUser();
    const ok = await invoke(
      trustDevice,
      makeRequest({
        body: { deviceId: "  device-42  ", deviceName: "  Work laptop  " },
      }),
    );
    assert.equal(ok.nextCalled, false);
    assert.equal(dataOf(ok.res).deviceId, "device-42");
    assert.equal(dataOf(ok.res).deviceName, "Work laptop");

    const blankName = await invoke(
      trustDevice,
      makeRequest({ body: { deviceId: "device-43", deviceName: "   " } }),
    );
    assert.equal(dataOf(blankName.res).deviceName, "Unknown Device");

    await expectBadRequest(
      trustDevice,
      makeRequest({ body: { deviceId: "   " } }),
    );
    await expectBadRequest(
      trustDevice,
      makeRequest({ body: { deviceId: "d".repeat(65) } }),
    );
    await expectBadRequest(
      trustDevice,
      makeRequest({ body: { deviceId: "device-42", deviceName: 42 } }),
    );
  });
});

describe("Auth controller MFA flows", () => {
  it("verifies a six-digit code and rejects non-digit codes", async () => {
    mockUser();

    const ok = await invoke(
      verifyMfaSetup,
      makeRequest({ body: { code: "123456" } }),
    );
    assert.equal(ok.nextCalled, false);
    assert.equal(dataOf(ok.res).mfaEnabled, true);

    await expectBadRequest(
      verifyMfaSetup,
      makeRequest({ body: { code: "abcdef" } }),
    );
    await expectBadRequest(
      verifyMfaSetup,
      makeRequest({ body: { code: 123456 } }),
    );
  });

  it("initiates SMS 2FA with a trimmed valid phone and rejects junk", async () => {
    mockUser();

    const ok = await invoke(
      initiateSmsTwoFactor,
      makeRequest({ body: { phoneNumber: "  +1 555 123 4567  " } }),
    );
    assert.equal(ok.nextCalled, false);
    assert.equal(dataOf(ok.res).phoneNumberPreview, "+** *******4567");

    await expectBadRequest(
      initiateSmsTwoFactor,
      makeRequest({ body: { phoneNumber: "----------" } }),
    );
    await expectBadRequest(
      initiateSmsTwoFactor,
      makeRequest({ body: { phoneNumber: "1".repeat(16) } }),
    );
    await expectBadRequest(
      initiateSmsTwoFactor,
      makeRequest({ body: { phoneNumber: 5551234567 } }),
    );
  });
});

describe("Auth controller active session metadata", () => {
  it("uses the first forwarded hop and falls back to the socket address", async () => {
    mockUser();

    const forwarded = await invoke(
      getActiveSessions,
      makeRequest({
        headers: { "x-forwarded-for": [" 203.0.113.9, 10.0.0.1", "ignored"] },
        socketIp: "127.0.0.1",
      }),
    );
    assert.equal(forwarded.nextCalled, false);
    assert.equal(
      (dataOf(forwarded.res) as unknown as Array<{ ipAddress: string }>)[0].ipAddress,
      "203.0.113.9",
    );

    const socket = await invoke(
      getActiveSessions,
      makeRequest({ socketIp: "198.51.100.7" }),
    );
    assert.equal(
      (dataOf(socket.res) as unknown as Array<{ ipAddress: string }>)[0].ipAddress,
      "198.51.100.7",
    );
  });
});

describe("Auth controller input normalization and identifier guards", () => {
  it("rejects control characters in normalized email inputs", async () => {
    const badEmail = "user\u0000@example.com";

    await expectBadRequest(
      register,
      makeRequest({
        body: { email: badEmail, password: "Password123!", name: "User One" },
      }),
    );
    await expectBadRequest(
      login,
      makeRequest({ body: { email: badEmail, password: "Password123!" } }),
    );
    await expectBadRequest(
      updateEmail,
      makeRequest({ body: { newEmail: badEmail } }),
    );
    await expectBadRequest(
      verifyEmailDomain,
      makeRequest({ body: { email: badEmail } }),
    );
  });

  it("rejects weak passwords sent directly to the register controller", async () => {
    mockUser();

    await expectBadRequest(
      register,
      makeRequest({
        body: { email: "new@example.com", password: "abcdef", name: "User One" },
      }),
    );
  });

  it("trims valid session ids and rejects whitespace or control characters", async () => {
    mockUser();

    const ok = await invoke(
      revokeSession,
      makeRequest({ params: { sessionId: "  sess_2  " } }),
    );
    assert.equal(ok.nextCalled, false);
    assert.equal(dataOf(ok.res).revokedSessionId, "sess_2");

    await expectBadRequest(
      revokeSession,
      makeRequest({ params: { sessionId: "sess 2" } }),
    );
    await expectBadRequest(
      revokeSession,
      makeRequest({ params: { sessionId: "sess\u00002" } }),
    );
  });

  it("rejects non-string admin reasons without crashing the service", async () => {
    mockUser();

    await expectBadRequest(
      requirePasswordReset,
      makeRequest({
        params: { targetUserId: "user-1" },
        body: { reason: 123 },
      }),
    );
  });
});
