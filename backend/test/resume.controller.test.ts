import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import prisma from "../src/config/prisma";
import { ApiError } from "../src/utils/ApiError";
import {
  bulkDeleteResumes,
  generateShareableLink,
  getResumes,
  renameResume,
  uploadResume,
} from "../src/controllers/resume.controller";

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
  create: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as ResumeDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;
const originalCount = delegate.count;
const originalCreate = delegate.create;
const originalUpdate = delegate.update;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
  delegate.count = originalCount;
  delegate.create = originalCreate;
  delegate.update = originalUpdate;
});

class FakeResponse {
  statusCode = 0;
  headers: Record<string, string> = {};
  body: Record<string, unknown> | undefined;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  getHeader(name: string): string | undefined {
    return this.headers[name.toLowerCase()];
  }

  status(code: number): { json: (body: Record<string, unknown>) => void } {
    this.statusCode = code;
    return {
      json: (body: Record<string, unknown>) => {
        this.body = body;
      },
    };
  }
}

interface Invoked {
  response: FakeResponse;
  nextCalled: boolean;
  nextError: unknown;
}

const invoke = async (
  handler: RequestHandler,
  req: {
    body?: unknown;
    params?: Record<string, string>;
    query?: Record<string, unknown>;
    file?: Express.Multer.File;
  } = {},
): Promise<Invoked> => {
  const request = {
    body: req.body ?? {},
    params: req.params ?? {},
    query: req.query ?? {},
    file: req.file,
    user: { id: "user-1" },
  } as unknown as Request;
  const response = new FakeResponse();
  let nextCalled = false;
  let nextError: unknown;

  await new Promise<void>((resolve) => {
    handler(
      request,
      response as unknown as Response,
      ((err?: unknown) => {
        nextCalled = true;
        nextError = err;
        resolve();
      }) as NextFunction,
    );
    setImmediate(resolve);
  });

  return { response, nextCalled, nextError };
};

const expectBadRequest = async (
  handler: RequestHandler,
  req: Parameters<typeof invoke>[1],
  pattern?: RegExp,
): Promise<void> => {
  const result = await invoke(handler, req);
  assert.equal(result.nextCalled, true);
  assert.ok(result.nextError instanceof ApiError);
  assert.equal((result.nextError as ApiError).statusCode, 400);
  if (pattern) {
    assert.match((result.nextError as ApiError).message, pattern);
  }
  assert.equal(result.response.statusCode, 0);
};

const ownedResume = {
  id: "r-1",
  userId: "user-1",
  fileName: "resume.pdf",
  filePath: "/tmp/resume.pdf",
  fileSize: 1024,
  mimeType: "application/pdf",
};

describe("resume controller upload and listing", () => {
  it("rejects an upload request without a file", async () => {
    await expectBadRequest(uploadResume, {}, /No file uploaded/);
  });

  it("creates an upload and returns the 201 envelope", async () => {
    delegate.count = async () => 0;
    delegate.create = async (args) => ({
      id: "r-1",
      ...(args as { data: Record<string, unknown> }).data,
    });

    const result = await invoke(uploadResume, {
      file: {
        originalname: "resume.pdf",
        path: "/tmp/uploads/uuid.pdf",
        size: 2048,
        mimetype: "application/pdf",
      } as Express.Multer.File,
    });

    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 201);
    assert.equal((result.response.body?.data as { id: string }).id, "r-1");
  });

  it("slices the requested pagination window and reports meta counts", async () => {
    const findCalls: Record<string, unknown>[] = [];
    delegate.findMany = async (args) => {
      findCalls.push(args as Record<string, unknown>);
      return Array.from({ length: 5 }, (_, i) => ({ id: `r-${i}` }));
    };

    const page = await invoke(getResumes, { query: { limit: "2", offset: "1" } });

    assert.equal(page.nextCalled, false);
    assert.equal(page.response.statusCode, 200);
    assert.deepEqual(
      (page.response.body?.data as { id: string }[]).map((r) => r.id),
      ["r-1", "r-2"],
    );
    assert.deepEqual(page.response.body?.meta, {
      totalCount: 5,
      limit: 2,
      offset: 1,
    });
    assert.equal(findCalls[0].take, 100);
    assert.deepEqual(findCalls[0].where, { userId: "user-1" });
    assert.deepEqual(findCalls[0].orderBy, { createdAt: "desc" });

    const tail = await invoke(getResumes, { query: { offset: "3" } });
    assert.deepEqual(
      (tail.response.body?.data as { id: string }[]).map((r) => r.id),
      ["r-3", "r-4"],
    );
    assert.deepEqual(tail.response.body?.meta, {
      totalCount: 5,
      limit: 5,
      offset: 3,
    });
  });

  it("rejects malformed pagination values", async () => {
    delegate.findMany = async () => [];
    for (const query of [
      { limit: "abc" },
      { limit: "0" },
      { offset: "-1" },
      { offset: "1.5" },
    ]) {
      await expectBadRequest(getResumes, { query }, /Limit must be a positive integer/);
    }
  });
});

describe("resume controller rename, share and bulk delete guards", () => {
  it("rejects invalid rename names and trims a valid one", async () => {
    await expectBadRequest(
      renameResume,
      { params: { id: "r-1" }, body: { newName: "   " } },
      /New name is required/,
    );
    await expectBadRequest(
      renameResume,
      { params: { id: "r-1" }, body: { newName: 42 } },
      /New name is required/,
    );

    delegate.findFirst = async () => ownedResume;
    let updateArgs:
      | { where: { id: string }; data: Record<string, unknown> }
      | undefined;
    delegate.update = async (args) => {
      updateArgs = args as typeof updateArgs;
      return { ...ownedResume, fileName: "New Name.pdf" };
    };

    const renamed = await invoke(renameResume, {
      params: { id: "r-1" },
      body: { newName: "  New Name.pdf  " },
    });

    assert.equal(renamed.nextCalled, false);
    assert.equal(renamed.response.statusCode, 200);
    assert.equal(updateArgs?.data.fileName, "New Name.pdf");
  });

  it("validates share expiry input and clamps long lifetimes through the service", async () => {
    await expectBadRequest(
      generateShareableLink,
      { params: { id: "r-1" }, body: { expiresInDays: "14" } },
      /expiresInDays must be a number/,
    );
    await expectBadRequest(
      generateShareableLink,
      { params: { id: "r-1" }, body: { expiresInDays: Number.NaN } },
      /expiresInDays must be a number/,
    );

    delegate.findFirst = async () => ownedResume;
    const shared = await invoke(generateShareableLink, {
      params: { id: "r-1" },
      body: { expiresInDays: 999 },
    });
    assert.equal(shared.nextCalled, false);
    assert.equal(shared.response.statusCode, 200);
    assert.match(
      (shared.response.body?.data as { message: string }).message,
      /valid for 365 days/,
    );

    const defaulted = await invoke(generateShareableLink, {
      params: { id: "r-1" },
      body: {},
    });
    assert.match(
      (defaulted.response.body?.data as { message: string }).message,
      /valid for 7 days/,
    );
  });

  it("rejects non-array bulk delete ids", async () => {
    await expectBadRequest(
      bulkDeleteResumes,
      { body: { resumeIds: "r-1" } },
      /valid array of resume IDs/i,
    );
    await expectBadRequest(
      bulkDeleteResumes,
      { body: { resumeIds: ["r-1", 2] } },
      /valid array of resume IDs/i,
    );
  });
});
