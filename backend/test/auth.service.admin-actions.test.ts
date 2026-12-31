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

const userRow = (overrides: Record<string, unknown> = {}) => ({
  id: "user-1",
  email: "user@example.com",
  name: "User One",
  ...overrides,
});

const expectApiError = async (run: () => Promise<unknown>, statusCode: number) => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("AuthService.requirePasswordReset guards", () => {
  it("rejects missing admins and missing target users", async () => {
    const service = new AuthService();

    userDelegate.findUnique = async () => null;
    await expectApiError(
      () => service.requirePasswordReset("admin-1", "target-1", "Abuse"),
      404,
    );

    userDelegate.findUnique = async (args) => {
      const id = (args as { where: { id: string } }).where.id;
      return id === "admin-1" ? userRow({ id: "admin-1" }) : null;
    };
    await expectApiError(
      () => service.requirePasswordReset("admin-1", "target-1", "Abuse"),
      404,
    );
  });

  it("rejects blank or oversized reasons and flags a valid target", async () => {
    userDelegate.findUnique = async (args) => {
      const id = (args as { where: { id: string } }).where.id;
      return userRow({ id });
    };
    const service = new AuthService();

    await expectApiError(
      () => service.requirePasswordReset("admin-1", "target-1", "   "),
      400,
    );
    await expectApiError(
      () => service.requirePasswordReset("admin-1", "target-1", "r".repeat(501)),
      400,
    );

    const result = await service.requirePasswordReset("admin-1", "target-1", "  Abuse  ");
    assert.equal(result.targetUserId, "target-1");
    assert.equal(result.reason, "Abuse");
    assert.equal(result.resetTokenGenerated, true);
    assert.equal(result.action, "forced_password_reset");
  });
});

describe("AuthService.requireTwoFactorSetup guards", () => {
  it("rejects a missing administrator with 403", async () => {
    userDelegate.findUnique = async () => null;
    const service = new AuthService();

    await expectApiError(
      () => service.requireTwoFactorSetup("admin-1", "target-1", "Policy"),
      403,
    );
  });

  it("rejects a missing target user with 404 after the admin check", async () => {
    userDelegate.findUnique = async (args) => {
      const id = (args as { where: { id: string } }).where.id;
      return id === "admin-1" ? userRow({ id: "admin-1" }) : null;
    };
    const service = new AuthService();

    await expectApiError(
      () => service.requireTwoFactorSetup("admin-1", "target-1", "Policy"),
      404,
    );
  });

  it("validates the reason and includes the target email in the success message", async () => {
    userDelegate.findUnique = async (args) => {
      const id = (args as { where: { id: string } }).where.id;
      return id === "admin-1"
        ? userRow({ id: "admin-1", email: "admin@example.com" })
        : userRow({ id: "target-1", email: "target@example.com" });
    };
    const service = new AuthService();

    await expectApiError(
      () => service.requireTwoFactorSetup("admin-1", "target-1", ""),
      400,
    );
    await expectApiError(
      () => service.requireTwoFactorSetup("admin-1", "target-1", "r".repeat(501)),
      400,
    );

    const result = await service.requireTwoFactorSetup("admin-1", "target-1", "  Policy  ");
    assert.equal(result.reason, "Policy");
    assert.equal(result.action, "forced_2fa_setup");
    assert.match(result.message, /target@example\.com/);
  });
});

describe("AuthService.triggerPasswordReset and enforceSessionTimeout", () => {
  it("rejects missing targets and returns admin action summaries", async () => {
    const service = new AuthService();
    userDelegate.findUnique = async () => null;

    await expectApiError(
      () => service.triggerPasswordReset("admin-1", "target-1"),
      404,
    );
    await expectApiError(
      () => service.enforceSessionTimeout("admin-1", "target-1"),
      404,
    );

    userDelegate.findUnique = async (args) => {
      const id = (args as { where: { id: string } }).where.id;
      return userRow({ id, email: "target@example.com" });
    };

    const reset = await service.triggerPasswordReset("admin-1", "target-1");
    assert.equal(reset.adminId, "admin-1");
    assert.equal(reset.targetUserId, "target-1");
    assert.equal(reset.targetUserEmail, "target@example.com");
    assert.equal(reset.success, true);

    const timeout = await service.enforceSessionTimeout("admin-1", "target-1");
    assert.equal(timeout.adminId, "admin-1");
    assert.equal(timeout.success, true);
    assert.match(timeout.message, /target@example\.com/);
  });
});
