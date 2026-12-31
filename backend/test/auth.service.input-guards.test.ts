import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
import { ApiError } from "../src/utils/ApiError";
import { MS_PER_DAY } from "../src/utils/dates";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;
const originalCreate = userDelegate.create;
const originalUpdate = userDelegate.update;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
  userDelegate.create = originalCreate;
  userDelegate.update = originalUpdate;
});

const userRow = (overrides: Record<string, unknown> = {}) => ({
  id: "user-1",
  email: "user@example.com",
  name: "User One",
  createdAt: new Date(Date.now() - 30 * MS_PER_DAY),
  updatedAt: new Date(Date.now() - 10 * MS_PER_DAY),
  ...overrides,
});

const mockFindUnique = (user: Record<string, unknown> | null) => {
  userDelegate.findUnique = async () => user;
};

const expectBadRequest = async (run: () => Promise<unknown>) => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    return true;
  });
};

describe("AuthService input hardening", () => {
  it("rejects control characters in registered and updated names", async () => {
    let creates = 0;
    let updates = 0;
    userDelegate.findUnique = async () => null;
    userDelegate.create = async () => {
      creates += 1;
      return userRow();
    };
    userDelegate.update = async () => {
      updates += 1;
      return userRow();
    };

    const service = new AuthService();
    await expectBadRequest(() =>
      service.register("new@example.com", "Password123!", "Bad\u0000Name"),
    );
    await expectBadRequest(() =>
      service.register("new@example.com", "Password123!", "Line\nBreak"),
    );
    assert.equal(creates, 0);

    mockFindUnique(userRow());
    await expectBadRequest(() => service.updateName("user-1", "Bad\tName"));
    await expectBadRequest(() => service.updateName("user-1", "Bell\u0007"));
    assert.equal(updates, 0);
  });

  it("trims session ids before revoking and rejects blank trimmed ids", async () => {
    mockFindUnique(userRow());
    const service = new AuthService();

    await expectBadRequest(() => service.revokeSession("user-1", "   "));
    await expectBadRequest(() =>
      service.revokeSession("user-1", null as unknown as string),
    );
    await assert.rejects(
      () => service.revokeSession("user-1", "  sess_99  "),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );

    const result = await service.revokeSession("user-1", "  sess_2  ");
    assert.equal(result.revokedSessionId, "sess_2");
  });

  it("rejects non-integer rotation windows before querying the user", async () => {
    let lookups = 0;
    userDelegate.findUnique = async () => {
      lookups += 1;
      return userRow();
    };
    const service = new AuthService();

    for (const days of [0, -10, 30.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expectBadRequest(() =>
        service.getPasswordExpiryReminder("user-1", days),
      );
    }
    assert.equal(lookups, 0);
  });

  it("reports due-soon and expired password rotation windows", async () => {
    userDelegate.findUnique = async () =>
      userRow({ updatedAt: new Date(Date.now() - 80 * MS_PER_DAY) });
    const service = new AuthService();

    const dueSoon = await service.getPasswordExpiryReminder("user-1", 90);
    assert.equal(dueSoon.dueSoon, true);
    assert.equal(dueSoon.expired, false);
    assert.equal(dueSoon.daysRemaining, 10);
    assert.match(dueSoon.message, /due in 10 day/);

    userDelegate.findUnique = async () =>
      userRow({ updatedAt: new Date(Date.now() - 100 * MS_PER_DAY) });
    const expired = await service.getPasswordExpiryReminder("user-1", 90);
    assert.equal(expired.expired, true);
    assert.equal(expired.dueSoon, true);
    assert.equal(expired.daysRemaining, 0);
    assert.match(expired.message, /past the rotation window/);
  });
});
