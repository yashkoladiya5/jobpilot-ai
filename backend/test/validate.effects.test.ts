import { describe, it } from "node:test";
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

const run = (
  schema: z.ZodTypeAny,
  req: { body?: unknown; query?: unknown; params?: unknown },
) => {
  const request = {
    body: req.body,
    query: req.query,
    params: req.params,
  } as unknown as Request;
  const response = new FakeResponse();
  let nextCalled = false;
  let error: unknown;
  validate(schema)(request, response as unknown as Response, ((err?: unknown) => {
    nextCalled = true;
    error = err;
  }) as NextFunction);
  return { request, response, nextCalled, error };
};

describe("validate middleware with effects-wrapped schemas", () => {
  it("unwraps refined strict objects so undeclared query and params are not parsed", () => {
    const schema = z
      .object({
        body: z.object({ name: z.string().trim().min(1) }),
      })
      .strict()
      .refine((value) => value.body.name !== "blocked", {
        message: "Name is blocked",
        path: ["body", "name"],
      });

    const result = run(schema, {
      body: { name: "  Alice  " },
      query: { unexpected: "kept" },
      params: { unexpected: "kept" },
    });

    assert.equal(result.nextCalled, true);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.request.body, { name: "Alice" });
    assert.deepEqual(result.request.query, { unexpected: "kept" });
    assert.deepEqual(result.request.params, { unexpected: "kept" });
  });

  it("still validates and reports pinned errors from strict refined schemas", () => {
    const schema = z
      .object({
        body: z.object({ name: z.string().trim().min(1) }),
      })
      .strict()
      .refine((value) => value.body.name !== "blocked", {
        message: "Name is blocked",
        path: ["body", "name"],
      });

    const result = run(schema, {
      body: { name: "blocked" },
      query: { unexpected: "ignored" },
    });

    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 400);
    const envelope = result.response.body as {
      errors: Array<{ field: string; location?: string; message: string }>;
    };
    assert.equal(envelope.errors[0].field, "name");
    assert.equal(envelope.errors[0].location, "body");
    assert.equal(envelope.errors[0].message, "Name is blocked");
  });

  it("handles multiple chained transformations on an object schema", () => {
    const schema = z
      .object({
        params: z.object({ id: z.string().trim().min(1) }),
      })
      .transform((value) => ({
        params: { id: value.params.id.toUpperCase() },
      }))
      .refine((value) => value.params.id !== "BAD", {
        message: "Bad id",
        path: ["params", "id"],
      });

    const ok = run(schema, {
      params: { id: "  abc  " },
      query: { untouched: true },
    });
    assert.equal(ok.nextCalled, true);
    assert.deepEqual(ok.request.params, { id: "ABC" });
    assert.deepEqual(ok.request.query, { untouched: true });

    const bad = run(schema, { params: { id: " bad " } });
    assert.equal(bad.nextCalled, false);
    assert.equal(bad.response.statusCode, 400);
  });

  it("keeps validating schemas that are not effect-wrapped", () => {
    const schema = z.object({
      body: z.object({ count: z.coerce.number().int().min(1) }),
    });
    const result = run(schema, { body: { count: "0" }, query: {} });
    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 400);
  });

  it("unwraps refined intersections and writes both declared sections", () => {
    const schema = z
      .intersection(
        z.object({ body: z.object({ name: z.string().trim().min(1) }) }),
        z.object({ params: z.object({ id: z.string().trim().min(1) }) }),
      )
      .refine((value) => value.body.name !== value.params.id, {
        message: "Name must differ from id",
      });

    const ok = run(schema, {
      body: { name: " Alice " },
      params: { id: "  p1 " },
      query: { untouched: true },
    });
    assert.equal(ok.nextCalled, true);
    assert.deepEqual(ok.request.body, { name: "Alice" });
    assert.deepEqual(ok.request.params, { id: "p1" });
    assert.deepEqual(ok.request.query, { untouched: true });

    const bad = run(schema, { body: { name: "dup" }, params: { id: "dup" } });
    assert.equal(bad.nextCalled, false);
    assert.equal(bad.response.statusCode, 400);
  });
});
