import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
import { ApiError } from "../src/utils/ApiError";
import { MS_PER_DAY } from "../src/utils/dates";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = delegate.findUnique;
const originalCreate = delegate.create;
const originalUpdate = delegate.update;
const originalDelete = delegate.delete;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
  delegate.create = originalCreate;
  delegate.update = originalUpdate;
  delegate.delete = originalDelete;
});

const userRow = (overrides: Record<string, unknown> = {}) => ({
  id: "user-1",
  email: "user@example.com",
  name: "User One",
  passwordHash: bcrypt.hashSync("OldPass123!", 4),
  createdAt: new Date(Date.now() - 10 * MS_PER_DAY),
  updatedAt: new Date(Date.now() - MS_PER_DAY),
  ...overrides,
});

/**
 * Mocks prisma.user.findUnique with the two call shapes the service uses:
 * the id lookup (requireUser / verifySessionHealth) and the email lookup
 * (updateEmail's already-in-use check).
 */
const mockFindUnique = (
  user: Record<string, unknown> | null,
  options: { emailInUse?: boolean } = {},
) => {
  delegate.findUnique = async (args) => {
    const where = (args as { where: Record<string, unknown> }).where;
    if (where.id) return user;
    if (where.email) return options.emailInUse ? { id: "other", email: where.email } : null;
    return user;
  };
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

describe("AuthService.verifySessionHealth", () => {
  it("reports HEALTHY for a recent login on a verified account", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    const result = await service.verifySessionHealth("user-1");

    assert.equal(result.healthStatus, "HEALTHY");
    assert.equal(result.requiresAction, false);
    assert.equal(result.daysSinceLogin, 1);
  });

  it("warns when the last login is older than 14 days", async () => {
    mockFindUnique(userRow({ updatedAt: new Date(Date.now() - 20 * MS_PER_DAY) }));

    const service = new AuthService();
    const result = await service.verifySessionHealth("user-1");

    assert.equal(result.healthStatus, "WARNING");
    assert.ok(result.daysSinceLogin >= 20);
    assert.equal(result.requiresAction, false);
  });

  it("flags an unverified brand-new account as AT_RISK", async () => {
    // An account younger than a day counts as email-unverified in the mock.
    mockFindUnique(userRow({ createdAt: new Date(Date.now() - MS_PER_DAY / 4) }));

    const service = new AuthService();
    const result = await service.verifySessionHealth("user-1");

    // The unverified-email branch overrides the healthy/warning status.
    assert.equal(result.healthStatus, "AT_RISK");
    assert.equal(result.requiresAction, true);
  });

  it("rejects a session whose user no longer exists", async () => {
    mockFindUnique(null);

    const service = new AuthService();
    await assert.rejects(
      () => service.verifySessionHealth("missing"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 401);
        return true;
      },
    );
  });
});

describe("AuthService session management", () => {
  it("revokes other sessions but keeps the current one", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    await expectApiError(
      () => service.revokeOtherSessions("user-1", ""),
      400,
    );

    const result = await service.revokeOtherSessions("user-1", "sess_2");
    assert.equal(result.retainedSessionId, "sess_2");
    assert.match(result.message, /revoked successfully/i);
  });

  it("revokes all sessions with a mock count", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    const result = await service.revokeAllSessions("user-1");

    assert.ok(result.revokedCount >= 1 && result.revokedCount <= 5);
    assert.match(result.message, /revoked all/);
  });

  it("lists the mocked active sessions with the caller IP", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    const withIp = await service.getActiveSessions("user-1", "10.0.0.8");
    assert.equal(withIp.length, 2);
    assert.equal(withIp[0].ipAddress, "10.0.0.8");
    assert.equal(withIp[0].isCurrent, true);

    const withoutIp = await service.getActiveSessions("user-1");
    assert.equal(withoutIp[0].ipAddress, "192.168.1.1");
  });

  it("returns the mocked login history", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    const history = await service.getLoginHistory("user-1");

    assert.equal(history.length, 3);
    assert.deepEqual(
      history.map((entry) => entry.status),
      ["SUCCESS", "SUCCESS", "FAILED_ATTEMPT"],
    );
  });
});

describe("AuthService.getAccountSecurityAudit", () => {
  it("scores a recent-password account with the MFA gap", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    const result = await service.getAccountSecurityAudit("user-1");

    // MFA is mocked off: one HIGH issue, recent password and safe sessions pass.
    assert.equal(result.issuesCount, 1);
    assert.equal(result.issues[0].severity, "HIGH");
    assert.equal(result.passed.length, 2);
    assert.equal(result.auditScore, 60);
  });

  it("adds a MEDIUM password-age issue for stale passwords", async () => {
    mockFindUnique(userRow({ updatedAt: new Date(Date.now() - 200 * MS_PER_DAY) }));

    const service = new AuthService();
    const result = await service.getAccountSecurityAudit("user-1");

    assert.equal(result.issuesCount, 2);
    const severities = result.issues.map((issue) => issue.severity);
    assert.ok(severities.includes("HIGH"));
    assert.ok(severities.includes("MEDIUM"));
    // 100 - 40 (HIGH) - 20 (MEDIUM) = 40.
    assert.equal(result.auditScore, 40);
  });
});

describe("AuthService device and MFA setup", () => {
  it("registers a device fingerprint with a derived device id", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    await expectApiError(
      () => service.registerDeviceFingerprint("user-1", "", "Phone"),
      400,
    );
    await expectApiError(
      () => service.registerDeviceFingerprint("user-1", "abcdef123456", ""),
      400,
    );

    const result = await service.registerDeviceFingerprint(
      "user-1",
      "abcdef123456",
      "Work phone",
    );
    assert.equal(result.deviceId, "dev_abcdef12");
    assert.equal(result.deviceName, "Work phone");
    assert.equal(result.isNewDevice, true);
  });

  it("trims device registration inputs and rejects blank or oversized values", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    await expectApiError(
      () => service.registerDeviceFingerprint("user-1", "   ", "Phone"),
      400,
    );
    await expectApiError(
      () => service.registerDeviceFingerprint("user-1", "   ", "   "),
      400,
    );
    await expectApiError(
      () => service.registerDeviceFingerprint("user-1", "f".repeat(257), "Phone"),
      400,
    );
    await expectApiError(
      () => service.registerDeviceFingerprint("user-1", "abcdef123456", "n".repeat(121)),
      400,
    );

    const result = await service.registerDeviceFingerprint(
      "user-1",
      "  abcdef123456  ",
      "  Work phone  ",
    );
    assert.equal(result.deviceId, "dev_abcdef12");
    assert.equal(result.deviceName, "Work phone");
  });

  it("builds the TOTP provisioning URI for MFA setup", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    const result = await service.initiateMfaSetup("user-1");

    assert.equal(result.mfaSecret, "JBSWY3DPEHPK3PXP");
    assert.match(result.provisioningUri, /otpauth:\/\/totp\/JobPilotAI:user@example.com\?secret=JBSWY3DPEHPK3PXP/);
    assert.equal(result.status, "PENDING_VERIFICATION");
  });

  it("verifies MFA codes with format and placeholder guards", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    await expectApiError(() => service.verifyMfaSetup("user-1", ""), 400);
    await expectApiError(() => service.verifyMfaSetup("user-1", "12345"), 400);
    await expectApiError(() => service.verifyMfaSetup("user-1", "000000"), 400);

    const result = await service.verifyMfaSetup("user-1", "123456");
    assert.equal(result.mfaEnabled, true);
    assert.match(result.message, /successfully enabled/);
  });

  it("rejects MFA codes containing non-digits even at the right length", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    await expectApiError(() => service.verifyMfaSetup("user-1", "abcdef"), 400);
    await expectApiError(() => service.verifyMfaSetup("user-1", "12345a"), 400);
  });

  it("sanitizes SMS phone numbers and rejects digitless input", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    await expectApiError(() => service.initiateSmsTwoFactor("user-1", ""), 400);
    await expectApiError(
      () => service.initiateSmsTwoFactor("user-1", "----------"),
      400,
    );
    await expectApiError(
      () => service.initiateSmsTwoFactor("user-1", "1".repeat(16)),
      400,
    );
    await expectApiError(
      () => service.initiateSmsTwoFactor("user-1", "+1 555"),
      400,
    );

    const result = await service.initiateSmsTwoFactor(
      "user-1",
      "  +1 555 123 4567  ",
    );
    assert.equal(result.userId, "user-1");
    assert.equal(result.phoneNumberPreview, "+** *******4567");
    assert.match(result.mockSmsCodeSent, /^\d{6}$/);
  });

  it("generates ten cryptographically formatted backup codes", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    const result = await service.generateBackupCodes("user-1");

    assert.equal(result.codes.length, 10);
    for (const code of result.codes) {
      assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
    }
  });
});

describe("AuthService account mutations", () => {
  it("updates the display name when it changes", async () => {
    mockFindUnique(userRow());
    let args: { where: { id: string }; data: { name: string } } | undefined;
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "user-1", name: "New Name" };
    };

    const service = new AuthService();
    await expectApiError(
      () => service.updateName("user-1", "User One"),
      400,
    );

    const result = await service.updateName("user-1", "New Name");
    assert.deepEqual(args?.where, { id: "user-1" });
    assert.equal(args?.data.name, "New Name");
    assert.equal(result.name, "New Name");
  });

  it("updates the email when it is new and unused", async () => {
    mockFindUnique(userRow());
    let args: { data: { email: string } } | undefined;
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "user-1", email: "new@example.com" };
    };

    const service = new AuthService();
    // Same email is rejected.
    await expectApiError(
      () => service.updateEmail("user-1", "USER@example.com "),
      400,
    );

    const result = await service.updateEmail("user-1", "  New@Example.COM ");
    assert.equal(args?.data.email, "new@example.com");
    assert.equal(result.email, "new@example.com");
  });

  it("rejects an email already in use", async () => {
    mockFindUnique(userRow(), { emailInUse: true });

    const service = new AuthService();
    await expectApiError(
      () => service.updateEmail("user-1", "taken@example.com"),
      400,
    );
  });

  it("changes the password after verifying the old one", async () => {
    mockFindUnique(userRow());
    let hashUpdated = false;
    delegate.update = async (a) => {
      hashUpdated = Boolean(
        (a as { data: { passwordHash?: string } }).data.passwordHash,
      );
      return { id: "user-1" };
    };

    const service = new AuthService();
    // Wrong old password.
    await expectApiError(
      () => service.updatePassword("user-1", "WrongOld1!", "NewPass123!"),
      400,
    );
    // Weak new password.
    await expectApiError(
      () => service.updatePassword("user-1", "OldPass123!", "short1!"),
      400,
    );
    // New password identical to the old one.
    await expectApiError(
      () => service.updatePassword("user-1", "OldPass123!", "OldPass123!"),
      400,
    );

    const result = await service.updatePassword("user-1", "OldPass123!", "NewPass123!");
    assert.deepEqual(result, { success: true });
    assert.equal(hashUpdated, true);
  });

  it("deletes the account record", async () => {
    mockFindUnique(userRow());
    let deletedId: string | undefined;
    delegate.delete = async (a) => {
      deletedId = (a as { where: { id: string } }).where.id;
      return { id: "user-1" };
    };

    const service = new AuthService();
    const result = await service.deleteAccount("user-1");

    assert.equal(deletedId, "user-1");
    assert.deepEqual(result, { deletedId: "user-1" });
  });

  it("rejects deletion of a missing account", async () => {
    mockFindUnique(null);
    const service = new AuthService();
    await expectApiError(() => service.deleteAccount("missing"), 404);
  });
});

describe("AuthService email aliases", () => {
  it("lists the primary email with mock aliases", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    const result = await service.getEmailAliases("user-1");

    assert.equal(result.primaryEmail, "user@example.com");
    assert.equal(result.aliases.length, 2);
    assert.equal(result.aliases[0].isVerified, true);
    assert.equal(result.aliases[1].isVerified, false);
  });

  it("adds and removes aliases with validation", async () => {
    mockFindUnique(userRow());

    const service = new AuthService();
    await expectApiError(
      () => service.addEmailAlias("user-1", "not-an-email"),
      400,
    );

    const added = await service.addEmailAlias("user-1", "alt@example.com");
    assert.equal(added.addedAlias, "alt@example.com");
    assert.equal(added.isVerified, false);
    assert.match(added.message, /Verification email sent/);

    await expectApiError(() => service.removeEmailAlias("user-1", ""), 400);

    const removed = await service.removeEmailAlias("user-1", "alt@example.com");
    assert.equal(removed.removedAlias, "alt@example.com");
    assert.match(removed.message, /successfully removed/);
  });
});
describe("AuthService registration and login", () => {
  it("registers normalized accounts with a strong password", async () => {
    mockFindUnique(null);
    let createArgs: { data: { email: string; passwordHash: string; name: string } } | undefined;
    delegate.create = async (args) => {
      createArgs = args as typeof createArgs;
      return { id: "new-1", email: "new@example.com", name: "New User" };
    };

    const service = new AuthService();
    const result = await service.register(
      "  New@Example.COM  ",
      "Password123!",
      "  New User  ",
    );

    assert.equal(createArgs?.data.email, "new@example.com");
    assert.equal(createArgs?.data.name, "New User");
    assert.notEqual(createArgs?.data.passwordHash, "Password123!");
    assert.match(String(createArgs?.data.passwordHash), /^\$2/);
    assert.equal(result.id, "new-1");
  });

  it("rejects duplicate, malformed, and weak registrations", async () => {
    mockFindUnique(userRow(), { emailInUse: true });
    const service = new AuthService();
    await expectApiError(
      () => service.register("user@example.com", "Password123!", "User One"),
      400,
    );

    mockFindUnique(null);
    await expectApiError(
      () => service.register("not-an-email", "Password123!", "User One"),
      400,
    );
    await expectApiError(
      () => service.register("new@example.com", "Password123!", "   "),
      400,
    );
    await expectApiError(
      () => service.register("new@example.com", "Password123", "User One"),
      400,
    );
  });

  it("translates a concurrent registration unique violation into a 400", async () => {
    mockFindUnique(null);
    delegate.create = async () => {
      throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      });
    };

    const service = new AuthService();
    await expectApiError(
      () => service.register("new@example.com", "Password123!", "User One"),
      400,
    );
  });

  it("logs in an existing account without returning its password hash", async () => {
    const user = userRow({ passwordHash: bcrypt.hashSync("Secret123!", 4) });
    delegate.findUnique = async () => user;
    const service = new AuthService();
    const result = await service.login("  USER@example.com ", "Secret123!");

    assert.equal(result.id, "user-1");
    assert.equal(result.email, "user@example.com");
    assert.equal(Object.prototype.hasOwnProperty.call(result, "passwordHash"), false);
  });

  it("rejects wrong credentials and malformed login payloads", async () => {
    delegate.findUnique = async () => userRow();
    const service = new AuthService();
    await expectApiError(
      () => service.login("user@example.com", "WrongPassword1!"),
      401,
    );
    await expectApiError(
      () => service.login("not-an-email", "OldPass123!"),
      400,
    );
    await expectApiError(
      () => service.login("user@example.com", ""),
      400,
    );

    mockFindUnique(null);
    await expectApiError(
      () => service.login("missing@example.com", "OldPass123!"),
      401,
    );
    await expectApiError(
      () => service.login("user@example.com", "A".repeat(129)),
      400,
    );
    await expectApiError(
      () => service.login("user@example.com", "Secret\u0000Pass1!"),
      400,
    );
  });
});

describe("AuthService profile mutation guards", () => {
  it("trims names and rejects blank or oversized ones", async () => {
    mockFindUnique(userRow());
    let updateArgs: { data: { name: string } } | undefined;
    delegate.update = async (args) => {
      updateArgs = args as typeof updateArgs;
      return { id: "user-1", name: "New Name" };
    };

    const service = new AuthService();
    await expectApiError(() => service.updateName("user-1", "   "), 400);
    await expectApiError(() => service.updateName("user-1", "n".repeat(81)), 400);
    await expectApiError(() => service.updateName("user-1", "  User One  "), 400);

    const result = await service.updateName("user-1", "  New Name  ");
    assert.equal(updateArgs?.data.name, "New Name");
    assert.equal(result.name, "New Name");
  });

  it("rejects malformed direct email updates and translates unique races", async () => {
    mockFindUnique(userRow());
    const service = new AuthService();
    await expectApiError(
      () => service.updateEmail("user-1", "not-an-email"),
      400,
    );
    await expectApiError(
      () => service.updateEmail("user-1", "bad\u0000@example.com"),
      400,
    );

    delegate.update = async () => {
      throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      });
    };
    await expectApiError(
      () => service.updateEmail("user-1", "free@example.com"),
      400,
    );
  });

  it("blocks deactivated accounts and returns active profiles", async () => {
    mockFindUnique(userRow({ email: "gone@Deactivated.Local" }));
    const service = new AuthService();
    await expectApiError(() => service.getMe("user-1"), 403);

    mockFindUnique(userRow());
    const active = await service.getMe("user-1");
    assert.equal(active.id, "user-1");
  });

  it("normalizes aliases and rejects malformed alias operations", async () => {
    mockFindUnique(userRow());
    const service = new AuthService();

    await expectApiError(
      () => service.addEmailAlias("user-1", "a@"),
      400,
    );
    await expectApiError(
      () => service.removeEmailAlias("user-1", "   "),
      400,
    );

    const added = await service.addEmailAlias("user-1", "  Work+Jobs@Example.COM ");
    assert.equal(added.addedAlias, "work+jobs@example.com");
    assert.match(added.message, /work\+jobs@example\.com/);

    const removed = await service.removeEmailAlias("user-1", "  Work+Jobs@Example.COM ");
    assert.equal(removed.removedAlias, "work+jobs@example.com");
  });

  it("validates device locations and trims device renames", async () => {
    mockFindUnique(userRow());
    const service = new AuthService();

    await expectApiError(
      () => service.registerDeviceLocation("user-1", "   ", { lat: 0, lng: 0, name: "HQ" }),
      400,
    );
    await expectApiError(
      () => service.registerDeviceLocation("user-1", "dev-1", { lat: 95, lng: 0, name: "HQ" }),
      400,
    );
    await expectApiError(
      () => service.registerDeviceLocation("user-1", "dev-1", { lat: 0, lng: 0, name: "   " }),
      400,
    );

    const location = await service.registerDeviceLocation(
      "user-1",
      "  dev-1  ",
      { lat: 48.1, lng: 11.5, name: "  Munich HQ  " },
    );
    assert.equal(location.deviceId, "dev-1");
    assert.equal(location.location, "Munich HQ");
    assert.deepEqual(location.coordinates, { lat: 48.1, lng: 11.5 });

    await expectApiError(() => service.renameTrustedDevice("user-1", " ", "Laptop"), 400);
    await expectApiError(
      () => service.renameTrustedDevice("user-1", "dev-1", "   "),
      400,
    );
    await expectApiError(
      () => service.renameTrustedDevice("user-1", "dev-1", "n".repeat(81)),
      400,
    );
    const renamed = await service.renameTrustedDevice(
      "user-1",
      "  dev-1  ",
      "  Work laptop  ",
    );
    assert.equal(renamed.deviceId, "dev-1");
    assert.equal(renamed.newName, "Work laptop");
  });

  it("requires typed, bounded reasons for admin actions", async () => {
    mockFindUnique(userRow());
    const service = new AuthService();

    await expectApiError(
      () => service.requirePasswordReset("admin-1", "user-1", 123 as unknown as string),
      400,
    );
    await expectApiError(
      () => service.requirePasswordReset("admin-1", "user-1", "r".repeat(501)),
      400,
    );
    const reset = await service.requirePasswordReset("admin-1", "user-1", "  Abuse report  ");
    assert.equal(reset.reason, "Abuse report");

    await expectApiError(
      () => service.requireTwoFactorSetup("admin-1", "user-1", null as unknown as string),
      400,
    );
    await expectApiError(
      () => service.requireTwoFactorSetup("admin-1", "user-1", "r".repeat(501)),
      400,
    );
    const setup = await service.requireTwoFactorSetup("admin-1", "user-1", "  Policy  ");
    assert.equal(setup.reason, "Policy");
  });
});
