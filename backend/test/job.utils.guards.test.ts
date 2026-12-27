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