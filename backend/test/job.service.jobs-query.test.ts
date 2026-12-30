import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

const captureFindMany = (rows: unknown[] = []) => {
  let received: Record<string, unknown> | undefined;
  delegate.findMany = async (args) => {
    received = args as Record<string, unknown>;
    return rows;
  };
  return () => received;
};

const expectBadRequest = async (run: () => Promise<unknown>): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    return true;
  });
};

describe("JobService.getJobs date filters", () => {
  it("applies only a lower bound when dateFrom is provided", async () => {
    const getArgs = captureFindMany();

    const service = new JobService();
    await service.getJobs("user-1", { dateFrom: "2025-01-15" });

    const where = getArgs()?.where as {
      appliedDate?: { gte?: Date; lte?: Date };
    };
    assert.equal(where.appliedDate?.gte?.toISOString(), "2025-01-15T00:00:00.000Z");
    assert.equal(where.appliedDate?.lte, undefined);
  });

  it("applies an inclusive UTC end-of-day bound when only dateTo is provided", async () => {
    const getArgs = captureFindMany();

    const service = new JobService();
    await service.getJobs("user-1", { dateTo: "2025-02-01" });

    const where = getArgs()?.where as {
      appliedDate?: { gte?: Date; lte?: Date };
    };
    assert.equal(where.appliedDate?.gte, undefined);
    assert.equal(
      where.appliedDate?.lte?.toISOString(),
      "2025-02-01T23:59:59.999Z",
    );
  });

  it("combines both bounds when dateFrom and dateTo are provided", async () => {
    const getArgs = captureFindMany();

    const service = new JobService();
    await service.getJobs("user-1", {
      dateFrom: "2025-01-01",
      dateTo: "2025-01-31",
    });

    const where = getArgs()?.where as {
      appliedDate?: { gte?: Date; lte?: Date };
    };
    assert.equal(where.appliedDate?.gte?.toISOString(), "2025-01-01T00:00:00.000Z");
    assert.equal(
      where.appliedDate?.lte?.toISOString(),
      "2025-01-31T23:59:59.999Z",
    );
  });

  it("rejects an unparseable date on either side before querying", async () => {
    let queried = false;
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new JobService();
    await expectBadRequest(() =>
      service.getJobs("user-1", { dateFrom: "not-a-date" }),
    );
    await expectBadRequest(() =>
      service.getJobs("user-1", { dateTo: "2025-13-40" }),
    );
    assert.equal(queried, false);
  });
});

describe("JobService.getJobs filter composition", () => {
  it("rejects an unknown status before querying", async () => {
    let queried = false;
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new JobService();
    await expectBadRequest(() =>
      service.getJobs("user-1", { status: "NOT_A_STATUS" }),
    );
    assert.equal(queried, false);
  });

  it("composes search, status, location and remote filters with AND", async () => {
    const getArgs = captureFindMany();

    const service = new JobService();
    await service.getJobs("user-1", {
      search: "engineer",
      status: "APPLIED",
      location: "New York",
      remoteOnly: true,
      sortBy: "companyName",
      sortOrder: "asc",
    });

    const args = getArgs();
    const where = args?.where as Record<string, unknown>;
    assert.equal(where.userId, "user-1");
    assert.equal(where.status, "APPLIED");
    assert.equal(where.location, undefined);
    const andFilters = where.AND as Array<Record<string, unknown>>;
    assert.equal(andFilters.length, 2);
    assert.deepEqual(andFilters[0].location, {
      contains: "New York",
      mode: "insensitive",
    });
    assert.deepEqual(andFilters[1].location, {
      contains: "remote",
      mode: "insensitive",
    });
    const orFilters = where.OR as Array<Record<string, unknown>>;
    assert.equal(orFilters.length, 4);
    assert.deepEqual(args?.orderBy, { companyName: "asc" });
  });

  it("keeps a single location constraint on where.location", async () => {
    const getArgs = captureFindMany();

    const service = new JobService();
    await service.getJobs("user-1", { remoteOnly: true });

    const where = getArgs()?.where as Record<string, unknown>;
    assert.deepEqual(where.location, {
      contains: "remote",
      mode: "insensitive",
    });
    assert.equal(where.AND, undefined);
  });

  it("defaults to newest first and ignores unknown sort keys", async () => {
    const getArgs = captureFindMany();

    const service = new JobService();
    await service.getJobs("user-1", { sortBy: "notes" });
    assert.deepEqual(getArgs()?.orderBy, { appliedDate: "desc" });

    await service.getJobs("user-1", { sortBy: "createdAt", sortOrder: "asc" });
    assert.deepEqual(getArgs()?.orderBy, { createdAt: "asc" });
  });
});
