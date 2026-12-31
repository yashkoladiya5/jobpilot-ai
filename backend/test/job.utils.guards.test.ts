import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { jobExistsForUser, requireOwnedJob } from "../src/utils/job";
import { ApiError } from "../src/utils/ApiError";

describe("requireOwnedJob guard branches", () => {
  it("rejects a blank user id before touching the database", async () => {
    await assert.rejects(
      () => requireOwnedJob("   ", "job-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        assert.match(error.message, /required/i);
        return true;
      }
    );
  });

  it("rejects a blank job id before touching the database", async () => {
    await assert.rejects(
      () => requireOwnedJob("user-1", "  "),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      }
    );
  });

  it("rejects missing ids of either kind with the same 400", async () => {
    await assert.rejects(
      () => requireOwnedJob(undefined as unknown as string, undefined as unknown as string),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      }
    );
  });
});

describe("jobExistsForUser guard branches", () => {
  it("reports a blank user id as absent without querying", async () => {
    assert.equal(await jobExistsForUser("", "job-1"), false);
  });

  it("reports a blank job id as absent without querying", async () => {
    assert.equal(await jobExistsForUser("user-1", "   "), false);
  });

  it("reports both-blank ids as absent", async () => {
    assert.equal(await jobExistsForUser("  ", "  "), false);
  });
});
describe("job ownership helpers reject non-string ids", () => {
  it("requireOwnedJob rejects non-string ids with a 400 instead of throwing", async () => {
    const cases: [unknown, unknown][] = [
      [42, "job-1"],
      ["user-1", { id: "job-1" }],
      [true, "job-1"],
      ["user-1", ["job-1"]],
    ];
    for (const [userId, jobId] of cases) {
      await assert.rejects(
        () => requireOwnedJob(userId as string, jobId as string),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
      );
    }
  });

  it("jobExistsForUser reports non-string ids as absent", async () => {
    assert.equal(await jobExistsForUser(42 as unknown as string, "job-1"), false);
    assert.equal(await jobExistsForUser("user-1", { id: "job-1" } as unknown as string), false);
    assert.equal(await jobExistsForUser(true as unknown as string, "job-1"), false);
  });
});
