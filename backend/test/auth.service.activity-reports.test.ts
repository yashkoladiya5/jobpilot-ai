import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
});

const event = (overrides: Partial<{
  id: string;
  timestamp: Date;
  status: string;
  ipAddress: string;
  device: string;
  location: string;
}>) => ({
  id: "log",
  timestamp: new Date(2026, 0, 5, 10, 0, 0),
  status: "SUCCESS",
  ipAddress: "203.0.113.1",
  device: "MacBook Pro - Chrome",
  location: "San Francisco, CA",
  ...overrides,
});

const makeService = (history: ReturnType<typeof event>[]) => {
  const service = new AuthService();
  service.getLoginHistory = async () => history;
  service.getActiveSessions = async () => [
    {
      id: "sess_1",
      device: "MacBook Pro - Chrome",
      ipAddress: "203.0.113.1",
      lastActive: new Date(),
      isCurrent: true,
      location: "San Francisco, CA",
    },
  ];
  return service;
};

describe("AuthService.getAccountActivityDigest", () => {
  it("summarizes successful and failed logins by weekday", async () => {
    const service = makeService([
      event({ id: "1", timestamp: new Date(2026, 0, 5, 9, 0, 0), status: "SUCCESS" }),
      event({ id: "2", timestamp: new Date(2026, 0, 5, 10, 0, 0), status: "FAILED_ATTEMPT" }),
      event({ id: "3", timestamp: new Date(2026, 0, 6, 11, 0, 0), status: "SUCCESS" }),
    ]);

    const digest = await service.getAccountActivityDigest("user-1");
    assert.equal(digest.totalEvents, 3);
    assert.equal(digest.successfulLogins, 2);
    assert.equal(digest.failedLogins, 1);
    assert.equal(digest.successRate, 67);
    assert.match(digest.message, /1 failed login attempt/);
    assert.equal(digest.activityByDay.Monday.total, 2);
    assert.equal(digest.activityByDay.Tuesday.successful, 1);
  });

  it("reports a fully successful history with a busiest day", async () => {
    const service = makeService([
      event({ id: "1", timestamp: new Date(2026, 0, 5, 9, 0, 0) }),
      event({ id: "2", timestamp: new Date(2026, 0, 6, 9, 0, 0) }),
    ]);

    const digest = await service.getAccountActivityDigest("user-1");
    assert.equal(digest.failedLogins, 0);
    assert.equal(digest.successRate, 100);
    assert.match(digest.message, /All 2 recorded sign-ins succeeded/);
  });
});

describe("AuthService.getSignInPatternReport", () => {
  it("buckets logins by time band and flags late failures", async () => {
    const service = makeService([
      event({ id: "1", timestamp: new Date(2026, 0, 5, 3, 0, 0) }),
      event({ id: "2", timestamp: new Date(2026, 0, 5, 8, 0, 0) }),
      event({ id: "3", timestamp: new Date(2026, 0, 5, 14, 0, 0) }),
      event({ id: "4", timestamp: new Date(2026, 0, 5, 20, 0, 0) }),
      event({ id: "5", timestamp: new Date(2026, 0, 5, 23, 0, 0), status: "FAILED_ATTEMPT" }),
    ]);

    const report = await service.getSignInPatternReport("user-1");
    assert.deepEqual(report.bandCounts, {
      early_morning: 1,
      morning: 1,
      afternoon: 1,
      evening: 2,
    });
    assert.equal(report.suspiciousLateNightFailures, 1);
    assert.match(report.message, /1 failed sign-in\(s\) after 22:00/);
    assert.equal(report.loginsAnalyzed, 5);
  });

  it("adds a late-night tail note when early-morning logins dominate", async () => {
    const service = makeService([
      event({ id: "1", timestamp: new Date(2026, 0, 5, 1, 0, 0) }),
      event({ id: "2", timestamp: new Date(2026, 0, 5, 2, 0, 0) }),
      event({ id: "3", timestamp: new Date(2026, 0, 5, 12, 0, 0) }),
    ]);

    const report = await service.getSignInPatternReport("user-1");
    assert.equal(report.dominantBand, "early_morning");
    assert.equal(report.nightOwlSharePercent, 67);
    assert.match(report.message, /notable late-night tail/);
  });
});

describe("AuthService.auditSessionGeoAnomalies", () => {
  it("flags logins outside the most common location and risky failed IPs", async () => {
    const service = makeService([
      event({ id: "1", location: "San Francisco, CA", ipAddress: "1.1.1.1" }),
      event({ id: "2", location: "San Francisco, CA", ipAddress: "1.1.1.1" }),
      event({
        id: "3",
        location: "London, UK",
        ipAddress: "9.9.9.9",
        status: "FAILED_ATTEMPT",
      }),
    ]);

    const audit = await service.auditSessionGeoAnomalies("user-1");
    assert.equal(audit.homeLocation, "San Francisco, CA");
    assert.equal(audit.anomalousLogins.length, 1);
    assert.deepEqual(audit.flaggedIpAddresses, ["9.9.9.9"]);
    assert.deepEqual(audit.activeSessionLocations, ["San Francisco, CA"]);
    assert.match(audit.message, /1 sign-in\(s\) came from locations other than San Francisco/);
  });

  it("reports no anomalies when every login shares the primary location", async () => {
    const service = makeService([
      event({ id: "1", location: "Berlin, DE" }),
      event({ id: "2", location: "Berlin, DE" }),
    ]);

    const audit = await service.auditSessionGeoAnomalies("user-1");
    assert.equal(audit.homeLocation, "Berlin, DE");
    assert.equal(audit.anomalousLogins.length, 0);
    assert.deepEqual(audit.flaggedIpAddresses, []);
    assert.match(audit.message, /nothing to flag/);
  });
});
