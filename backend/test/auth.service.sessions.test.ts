import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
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
  });
};

const expectApiError = async (
  run: () => Promise<unknown>,
  statusCode: number,
): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("AuthService session and device guards", () => {
  it("returns the mocked login history for an existing user", async () => {
    mockUser();

    const service = new AuthService();
    const history = await service.getLoginHistory("user-1");

    assert.equal(history.length, 3);
    assert.deepEqual(
      history.map((entry) => entry.status),
      ["SUCCESS", "SUCCESS", "FAILED_ATTEMPT"],
    );
  });

  it("revokes only known active sessions", async () => {
    mockUser();

    const service = new AuthService();
    // A blank id is rejected before the session lookup.
    await expectApiError(() => service.revokeSession("user-1", ""), 400);
    // An unknown session id is a 404, not a silent success.
    await expectApiError(() => service.revokeSession("user-1", "sess_99"), 404);

    const result = await service.revokeSession("user-1", "sess_2");
    assert.equal(result.revokedSessionId, "sess_2");
    assert.match(result.message, /revoked successfully/i);
  });

  it("trusts a device for 30 days with a bounded name fallback", async () => {
    const service = new AuthService();
    await expectApiError(() => service.trustDevice("user-1", "  ", "name"), 400);

    const named = await service.trustDevice("user-1", "device-42", "Work laptop");
    assert.equal(named.deviceName, "Work laptop");
    assert.match(named.message, /trusted for 30 days/);

    const anonymous = await service.trustDevice("user-1", "device-43", "");
    assert.equal(anonymous.deviceName, "Unknown Device");
    // The expiry sits roughly 30 days out.
    const expiry = new Date(anonymous.expiresAt).getTime();
    const now = Date.now();
    assert.ok(expiry > now + 29 * 24 * 60 * 60 * 1000);
    assert.ok(expiry < now + 31 * 24 * 60 * 60 * 1000);
  });

  it("toggles two-factor auth with matching messages", async () => {
    mockUser();

    const service = new AuthService();
    const on = await service.toggleTwoFactorAuth("user-1", true);
    assert.equal(on.is2FAEnabled, true);
    assert.match(on.message, /enabled/i);

    const off = await service.toggleTwoFactorAuth("user-1", false);
    assert.equal(off.is2FAEnabled, false);
    assert.match(off.message, /disabled/i);
  });
});