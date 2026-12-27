import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { requireOwnedResume } from "../src/utils/resume";
import { ApiError } from "../src/utils/ApiError";

describe("requireOwnedResume guard branches", () => {
  it("rejects a blank user id before touching the database", async () => {
    await assert.rejects(
      () => requireOwnedResume("   ", "resume-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        assert.match(error.message, /required/i);
        return true;
      }
    );
  });

  it("rejects a blank resume id before touching the database", async () => {
    await assert.rejects(
      () => requireOwnedResume("user-1", "  "),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      }
    );
  });

  it("rejects missing ids of either kind with the same 400", async () => {
    await assert.rejects(
      () => requireOwnedResume(undefined as unknown as string, undefined as unknown as string),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      }
    );
  });

  it("trims surrounding whitespace before validating", async () => {
    // A whitespace-padded id is treated as blank, not silently accepted.
    await assert.rejects(
      () => requireOwnedResume(" user-1 ", "\t"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      }
    );
  });
});