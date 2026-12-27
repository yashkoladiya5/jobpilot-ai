import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { requireOwnedResume } from "../src/utils/resume";
import { ApiError } from "../src/utils/ApiError";

interface FindFirstArgs {
  where: { id: string; userId: string };
  include?: unknown;
}

const delegate = prisma.resume as unknown as {
  findFirst: (args: FindFirstArgs) => Promise<unknown>;
};
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

describe("requireOwnedResume lookup", () => {
  it("returns the owned row and trims the ids for the query", async () => {
    const calls: FindFirstArgs[] = [];
    delegate.findFirst = async (args) => {
      calls.push(args);
      return { id: "resume-1", userId: "user-1" };
    };

    const resume = (await requireOwnedResume(" user-1 ", " resume-1 ")) as {
      id: string;
    };

    assert.equal(resume.id, "resume-1");
    assert.deepEqual(calls[0].where, { id: "resume-1", userId: "user-1" });
  });

  it("throws a 404 when no owned row exists", async () => {
    delegate.findFirst = async () => null;

    await assert.rejects(
      () => requireOwnedResume("user-1", "resume-404"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, "Resume not found");
        return true;
      }
    );
  });

  it("does not leak a foreign resume: a mismatched owner surfaces as 404", async () => {
    // The query is scoped by both id and userId, so another user's row can
    // never be returned; simulate the database finding nothing for the pair.
    let received: FindFirstArgs | undefined;
    delegate.findFirst = async (args) => {
      received = args;
      return null;
    };

    await assert.rejects(
      () => requireOwnedResume("intruder", "resume-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      }
    );
    assert.deepEqual(received?.where, { id: "resume-1", userId: "intruder" });
  });

  it("forwards the include clause to the lookup", async () => {
    let received: FindFirstArgs | undefined;
    delegate.findFirst = async (args) => {
      received = args;
      return { id: "resume-1", resumeAnalyses: [] };
    };

    await requireOwnedResume("user-1", "resume-1", { resumeAnalyses: true });

    assert.deepEqual(received?.include, { resumeAnalyses: true });
  });
});