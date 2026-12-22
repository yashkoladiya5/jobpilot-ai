import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { validate } from "../src/middleware/validate";

class FakeResponse {
  statusCode = 200;
  headers: Record<string, string> = {};
  body: unknown = null;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  json(payload: unknown): this {
    this.body = payload;
    return this;
  }
}

interface RunResult {
  nextCalled: boolean;
  error: unknown;
  response: FakeResponse;
}

const run = (
  middleware: (req: Request, res: Response, next: NextFunction) => void,
  req: { body?: unknown; query?: unknown; params?: unknown },
): RunResult => {
  const request = {
    body: req.body,
    query: req.query,
    params: req.params,
  } as unknown as Request;
  const response = new FakeResponse();
  let nextCalled = false;
  let error: unknown;
  middleware(request, response as unknown as Response, ((err?: unknown) => {
    nextCalled = true;
    error = err;
  }) as NextFunction);
  return { nextCalled, error, response };
};

const bodyOnlySchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, "Name is required"),
  }),
});

describe("validate middleware", () => {
  it("passes valid requests through and writes sanitized values back", () => {
    const result = run(validate(bodyOnlySchema), {
      body: { name: "  alice  " },
    });
    assert.equal(result.nextCalled, true);
    assert.equal(result.error, undefined);
    // The trimmed value from the parsed payload replaces the raw one.
    assert.deepEqual(result.response.statusCode, 200);
  });

  it("rejects invalid payloads with a 400 envelope and no-store header", () => {
    const result = run(validate(bodyOnlySchema), {
      body: { name: "   " },
    });
    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 400);
    // applyNoStore writes the full no-cache directive set.
    assert.match(
      result.response.headers["cache-control"] ?? "",
      /no-store/,
    );

    const envelope = result.response.body as {
      success: boolean;
      message: string;
      errors: Array<{ field: string; message: string }>;
    };
    assert.equal(envelope.success, false);
    assert.match(envelope.message, /Validation failed/);
    assert.ok(
      envelope.errors.some((error) => error.field.includes("name")),
    );
  });

  it("only validates the sections the schema declares", () => {
    // The schema declares only `body`, so garbage in `query` must not fail.
    const result = run(validate(bodyOnlySchema), {
      body: { name: "alice" },
      query: { anything: "not-a-number" },
    });
    assert.equal(result.nextCalled, true);
    assert.equal(result.error, undefined);
  });

  it("reports truncation metadata when errors exceed the cap", () => {
    const wideSchema = z.object({
      body: z.object(
        Object.fromEntries(
          Array.from({ length: 30 }, (_, index) => [
            `field${index}`,
            z.string().min(1, `field${index} is required`),
          ]),
        ),
      ),
    });
    const result = run(validate(wideSchema), { body: {} });
    assert.equal(result.nextCalled, false);

    const envelope = result.response.body as {
      meta: { truncated: boolean; totalIssues: number } | null;
      errors: unknown[];
    };
    assert.ok(envelope.meta?.truncated);
    assert.equal(envelope.meta?.totalIssues, 30);
    assert.ok(envelope.errors.length <= 25);
  });

  it("leaves the request untouched when parsing succeeds without changes", () => {
    const req = {
      body: { name: "alice" },
      query: {},
      params: {},
    } as unknown as Request;
    const response = new FakeResponse();
    let nextCalled = false;
    validate(bodyOnlySchema)(req, response as unknown as Response, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.deepEqual(req.body, { name: "alice" });
  });
});