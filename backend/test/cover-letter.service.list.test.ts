import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CoverLetterService } from "../src/services/ai/cover-letter.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.coverLetter as unknown as Delegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

describe("CoverLetterService.getUserCoverLetters", () => {
  it("lists newest first with the default bound when no filters are given", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [];
    };

    const service = new CoverLetterService();
    await service.getUserCoverLetters("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.equal(args?.take, 100);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
  });

  it("filters by tone and honours the requested limit", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [];
    };

    const service = new CoverLetterService();
    await service.getUserCoverLetters("user-1", {
      tone: "  Professional ",
      limit: 25,
    });

    // The service normalizes case like the route schema does, so mixed-case
    // callers get the same filtered result.
    assert.deepEqual(args?.where, { userId: "user-1", tone: "professional" });
    assert.equal(args?.take, 25);
  });

  it("rejects an unsupported tone before querying", async () => {
    let queried = false;
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new CoverLetterService();
    await assert.rejects(
      () => service.getUserCoverLetters("user-1", { tone: "sarcastic" }),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      },
    );
    assert.equal(queried, false);
  });

  it("keeps the default bound when only a tone filter is supplied", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [];
    };

    const service = new CoverLetterService();
    await service.getUserCoverLetters("user-1", { tone: "confident" });

    assert.deepEqual(args?.where, { userId: "user-1", tone: "confident" });
    assert.equal(args?.take, 100);
  });
});