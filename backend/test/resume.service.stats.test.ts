import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";

interface ResumeDelegate {
  count: (args: unknown) => Promise<number>;
  aggregate: (args: unknown) => Promise<{ _sum: { fileSize: number | null } }>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.resume as unknown as ResumeDelegate;
const originalCount = delegate.count;
const originalAggregate = delegate.aggregate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.count = originalCount;
  delegate.aggregate = originalAggregate;
  delegate.findMany = originalFindMany;
});

describe("ResumeService.getResumeStats", () => {
  it("summarises count, storage and recent uploads in one pass", async () => {
    const countArgs: Record<string, unknown>[] = [];
    delegate.count = async (a) => {
      countArgs.push(a as Record<string, unknown>);
      // First count is the total, second is the 30-day recent uploads.
      return countArgs.length === 1 ? 5 : 2;
    };
    delegate.aggregate = async () => ({ _sum: { fileSize: 3 * 1024 * 1024 } });

    const service = new ResumeService();
    const result = await service.getResumeStats("user-1");

    assert.equal(result.totalCount, 5);
    assert.equal(result.recentUploads, 2);
    assert.equal(result.totalStorageBytes, 3 * 1024 * 1024);
    assert.equal(result.storageUsedMb, 3);
    assert.ok(result.storageLimitMb > 0);
    // Both counts are scoped to the user.
    for (const args of countArgs) {
      assert.deepEqual((args.where as Record<string, unknown>).userId, "user-1");
    }
  });

  it("rounds fractional storage usage to two decimal places", async () => {
    delegate.count = async () => 1;
    delegate.aggregate = async () => ({ _sum: { fileSize: 1234567 } });

    const service = new ResumeService();
    const result = await service.getResumeStats("user-1");

    assert.equal(result.totalStorageBytes, 1234567);
    assert.equal(result.storageUsedMb, 1.18);
  });

  it("reports zero storage when no resume records exist", async () => {
    delegate.count = async () => 0;
    delegate.aggregate = async () => ({ _sum: { fileSize: null } });

    const service = new ResumeService();
    const result = await service.getResumeStats("user-1");

    assert.equal(result.totalCount, 0);
    assert.equal(result.totalStorageBytes, 0);
    assert.equal(result.storageUsedMb, 0);
  });
});

describe("ResumeService.getRecentResumeActivity", () => {
  const now = new Date("2026-06-01T12:00:00Z");

  it("classifies uploads, duplicates and updates", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        {
          id: "r-1",
          fileName: "resume.pdf",
          createdAt: now,
          updatedAt: now,
        },
        {
          id: "r-2",
          fileName: "Copy of resume.pdf",
          createdAt: new Date("2026-05-01T00:00:00Z"),
          updatedAt: new Date("2026-05-20T00:00:00Z"),
        },
        {
          id: "r-3",
          fileName: "resume.pdf",
          createdAt: new Date("2026-04-01T00:00:00Z"),
          updatedAt: new Date("2026-05-25T00:00:00Z"),
        },
      ];
    };

    const service = new ResumeService();
    const result = await service.getRecentResumeActivity("user-1");

    // The scan stays bounded and newest-first.
    assert.equal(args?.take, 10);
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });

    assert.equal(result.length, 3);
    assert.equal(result[0].activityType, "Uploaded");
    assert.equal(result[1].activityType, "Duplicated");
    assert.equal(result[2].activityType, "Updated");
  });

  it("returns an empty list for a user without resumes", async () => {
    delegate.findMany = async () => [];

    const service = new ResumeService();
    const result = await service.getRecentResumeActivity("user-1");

    assert.deepEqual(result, []);
  });

  it("classifies a freshly created clone as Duplicated, not Uploaded", async () => {
    const createdAt = new Date("2026-06-03T09:00:00Z");
    delegate.findMany = async () => [
      {
        id: "r-5",
        fileName: "resume.pdf (Clone)",
        createdAt,
        updatedAt: new Date(createdAt),
      },
    ];

    const service = new ResumeService();
    const result = await service.getRecentResumeActivity("user-1");

    assert.equal(result[0].activityType, "Duplicated");
  });

  it("classifies a freshly created duplicate as Duplicated, not Uploaded", async () => {
    const createdAt = new Date("2026-06-02T09:00:00Z");
    delegate.findMany = async () => [
      {
        id: "r-4",
        fileName: "Copy of resume.pdf",
        createdAt,
        updatedAt: new Date(createdAt),
      },
    ];

    const service = new ResumeService();
    const result = await service.getRecentResumeActivity("user-1");

    // Duplicate rows have matching created/updated timestamps until edited;
    // the duplicate prefix must win over the fresh-upload heuristic.
    assert.equal(result[0].activityType, "Duplicated");
  });
});