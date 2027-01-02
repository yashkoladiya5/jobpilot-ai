import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";
import { MS_PER_DAY } from "../src/utils/dates";

interface Delegate {
  count: (args: unknown) => Promise<number>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalCount = delegate.count;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.count = originalCount;
  delegate.findMany = originalFindMany;
});

describe("JobService.checkApplicationDuplication", () => {
  it("clamps future timestamps to zero days ago", async () => {
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    delegate.count = async () => 1;
    delegate.findMany = async () => [
      { id: "app-1", createdAt: future, status: "APPLIED" },
    ];

    const service = new JobService();
    const result = await service.checkApplicationDuplication(
      "user-1",
      "Acme",
      "Engineer",
    );

    assert.match(result.message, /0 days ago/);
    assert.equal(result.warningLevel, "High");
  });
  it("rejects a missing company or role before querying", async () => {
    let queried = false;
    delegate.count = async () => {
      queried = true;
      return 0;
    };
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new JobService();
    await assert.rejects(
      () => service.checkApplicationDuplication("user-1", "", "Engineer"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      }
    );
    assert.equal(queried, false);
  });

  it("rejects whitespace-only company or role before querying", async () => {
    let queried = false;
    delegate.count = async () => {
      queried = true;
      return 0;
    };
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new JobService();
    for (const [companyName, role] of [
      ["   ", "Engineer"],
      ["Acme", "   "],
    ]) {
      await assert.rejects(
        () => service.checkApplicationDuplication("user-1", companyName, role),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
      );
    }
    assert.equal(queried, false);
  });

  it("trims company and role before querying and reporting", async () => {
    let countArgs: Record<string, unknown> | undefined;
    let findArgs: Record<string, unknown> | undefined;
    delegate.count = async (args) => {
      countArgs = args as Record<string, unknown>;
      return 1;
    };
    delegate.findMany = async (args) => {
      findArgs = args as Record<string, unknown>;
      return [
        {
          id: "job-dup",
          createdAt: new Date(Date.now() - 5 * MS_PER_DAY),
          status: "APPLIED",
        },
      ];
    };

    const service = new JobService();
    const result = await service.checkApplicationDuplication(
      "user-1",
      "  Acme  ",
      "  Engineer  ",
    );

    const countWhere = countArgs?.where as {
      companyName?: { equals?: string };
      role?: { equals?: string };
    };
    const findWhere = findArgs?.where as {
      companyName?: { equals?: string };
      role?: { equals?: string };
    };
    assert.equal(countWhere.companyName?.equals, "Acme");
    assert.equal(countWhere.role?.equals, "Engineer");
    assert.equal(findWhere.companyName?.equals, "Acme");
    assert.equal(findWhere.role?.equals, "Engineer");
    assert.match(result.message, /You already applied for Engineer at Acme/);
  });

  it("reports a clean result when no recent duplicate exists", async () => {
    let countArgs: Record<string, unknown> | undefined;
    let findArgs: Record<string, unknown> | undefined;
    delegate.count = async (args) => {
      countArgs = args as Record<string, unknown>;
      return 0;
    };
    delegate.findMany = async (args) => {
      findArgs = args as Record<string, unknown>;
      return [];
    };

    const service = new JobService();
    const result = await service.checkApplicationDuplication(
      "user-1",
      "Acme",
      "Engineer"
    );

    assert.equal(result.hasDuplicate, false);
    assert.equal(result.warningLevel, "None");
    assert.equal(result.duplicateApplicationsCount, 0);
    assert.equal(result.recentDuplicate, null);
    assert.deepEqual(countArgs?.where, findArgs?.where);
  });

  it("scans a single narrow row instead of every full duplicate", async () => {
    let findArgs: Record<string, unknown> | undefined;
    delegate.count = async () => 3;
    delegate.findMany = async (args) => {
      findArgs = args as Record<string, unknown>;
      return [
        {
          id: "job-dup",
          createdAt: new Date(Date.now() - 10 * MS_PER_DAY),
          status: "APPLIED",
        },
      ];
    };

    const service = new JobService();
    const result = await service.checkApplicationDuplication(
      "user-1",
      "Acme",
      "Engineer"
    );

    assert.equal(findArgs?.take, 1);
    assert.deepEqual(findArgs?.select, {
      id: true,
      createdAt: true,
      status: true,
    });
    assert.equal(result.duplicateApplicationsCount, 3);
    assert.equal(result.hasDuplicate, true);
    assert.equal(result.warningLevel, "High");
    assert.equal(result.recentDuplicate?.id, "job-dup");
    assert.match(result.message, /Acme/);
    assert.match(result.message, /Status: APPLIED/);
  });

  it("downgrades the warning to Medium for older duplicates", async () => {
    delegate.count = async () => 1;
    delegate.findMany = async () => [
      {
        id: "job-old",
        createdAt: new Date(Date.now() - 45 * MS_PER_DAY),
        status: "REJECTED",
      },
    ];

    const service = new JobService();
    const result = await service.checkApplicationDuplication(
      "user-1",
      "Acme",
      "Engineer"
    );

    assert.equal(result.warningLevel, "Medium");
    assert.equal(result.recentDuplicate?.status, "REJECTED");
  });
});