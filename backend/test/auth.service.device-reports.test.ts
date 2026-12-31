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

const userRow = () => ({
  id: "user-1",
  email: "user@example.com",
  name: "User One",
  createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
  updatedAt: new Date(),
});

const mockUser = () => {
  userDelegate.findUnique = async () => userRow();
};

describe("AuthService device and session map reports", () => {
  it("lists mocked trusted devices and map coordinates for an existing user", async () => {
    mockUser();
    const service = new AuthService();

    const trusted = await service.getTrustedDevices("user-1");
    assert.equal(trusted.totalTrustedDevices, 2);
    assert.equal(trusted.devices.length, 2);
    assert.equal(trusted.devices[0].isCurrentDevice, true);
    assert.equal(trusted.devices[1].isCurrentDevice, false);

    const map = await service.getSessionMapCoordinates("user-1");
    assert.equal(map.coordinates.length, 2);
    assert.equal(map.coordinates[0].location, "San Francisco, CA");
    assert.equal(map.coordinates[1].location, "New York, NY");
  });

  it("rejects missing users for trusted devices and session coordinates", async () => {
    userDelegate.findUnique = async () => null;
    const service = new AuthService();

    for (const run of [
      () => service.getTrustedDevices("missing"),
      () => service.getSessionMapCoordinates("missing"),
    ]) {
      await assert.rejects(run, (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      });
    }
  });

  it("classifies mobile, tablet, desktop, and unknown devices in usage reports", async () => {
    let lookups = 0;
    userDelegate.findUnique = async () => {
      lookups += 1;
      return userRow();
    };
    const service = new AuthService();
    service.getActiveSessions = async () => [
      {
        id: "sess_1",
        device: "iPhone 14 - Safari",
        ipAddress: "127.0.0.1",
        lastActive: new Date(),
        isCurrent: true,
        location: "San Francisco, CA",
      },
      {
        id: "sess_2",
        device: "iPad - Safari",
        ipAddress: "127.0.0.2",
        lastActive: new Date(),
        isCurrent: false,
        location: "San Francisco, CA",
      },
    ];
    service.getLoginHistory = async () => [
      {
        id: "log_1",
        timestamp: new Date(),
        status: "SUCCESS",
        ipAddress: "127.0.0.1",
        device: "MacBook Pro - Chrome",
        location: "San Francisco, CA",
      },
      {
        id: "log_2",
        timestamp: new Date(),
        status: "SUCCESS",
        ipAddress: "127.0.0.1",
        device: "Pixel 8 - Chrome",
        location: "San Francisco, CA",
      },
      {
        id: "log_3",
        timestamp: new Date(),
        status: "FAILED_ATTEMPT",
        ipAddress: "127.0.0.3",
        device: "Unknown Device - Firefox",
        location: "London, UK",
      },
    ];

    const report = await service.getDeviceUsageReport("user-1");
    assert.equal(report.totalSessions, 2);
    assert.equal(report.totalLoginEvents, 3);
    assert.equal(report.uniqueDevices, 5);
    assert.deepEqual(report.devicesByCategory, {
      mobile: 2,
      desktop: 1,
      tablet: 1,
      unknown: 1,
    });
    assert.equal(report.primaryCategory, "mobile");
    assert.match(report.message, /Most of your 5 recorded sign-ins come from mobile devices/);
    assert.equal(lookups, 0);
  });
});
