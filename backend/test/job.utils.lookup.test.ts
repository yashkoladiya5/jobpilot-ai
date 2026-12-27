import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { jobExistsForUser, requireOwnedJob } from "../src/utils/job";
import { ApiError } from "../src/utils/ApiError";

interface FindFirstArgs {
  where: { id: string; userId: string };
  include?: unknown;
  select?: unknown;
}

const delegate = prisma.jobApplication as unknown as {
  findFirst: (args: FindFirstArgs) => Promise<unknown>;
};
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

describe("requireOwnedJob lookup", () => {
  it("returns the owned row and trims the ids for the query", async () => {
    const calls: FindFirstArgs[] = [];
    delegate.findFirst = async (args) => {
      calls.push(args);
      return { id: "job-1", userId: "user-1" };
    };

    const job = (await requireOwnedJob(" user-1 ", " job-1 ")) as {
      id: string;
    };

    assert.equal(job.id, "job-1");
    assert.deepEqual(calls[0].where, { id: "job-1", userId: "user-1" });
  });

  it("throws a 404 when no owned row exists", async () => {
    delegate.findFirst = async () => null;

    await assert.rejects(
      () => requireOwnedJob("user-1", "job-404"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, "Job application not found");
        return true;
      }
    );
  });

  it("uses the caller-supplied not-found message", async () => {
    delegate.findFirst = async () => null;

    await assert.rejects(
      () => requireOwnedJob("user-1", "job-404", undefined, "Custom missing"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.message, "Custom missing");
        return true;
      }
    );
  });

  it("forwards the include clause to the lookup", async () => {
    let received: FindFirstArgs | undefined;
    delegate.findFirst = async (args) => {
      received = args;
      return { id: "job-1", resume: { id: "res-1" } };
    };

    await requireOwnedJob("user-1", "job-1", { resume: true });

    assert.deepEqual(received?.include, { resume: true });
  });
});

describe("jobExistsForUser lookup", () => {
  it("returns true when the owned row is found", async () => {
    delegate.findFirst = async () => ({ id: "job-1" });

    assert.equal(await jobExistsForUser("user-1", "job-1"), true);
  });

  it("returns false when no owned row exists", async () => {
    delegate.findFirst = async () => null;

    assert.equal(await jobExistsForUser("user-1", "job-404"), false);
  });

  it("selects only the id column and trims the ids", async () => {
    let received: FindFirstArgs | undefined;
    delegate.findFirst = async (args) => {
      received = args;
      return { id: "job-1" };
    };

    await jobExistsForUser(" user-1 ", " job-1 ");

    assert.deepEqual(received?.where, { id: "job-1", userId: "user-1" });
    assert.deepEqual(received?.select, { id: true });
  });
});