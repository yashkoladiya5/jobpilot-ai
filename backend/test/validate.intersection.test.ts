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

const run = (schema: z.ZodTypeAny, req: Record<string, unknown>) => {
  const request = {
    body: req.body,
    query: req.query ?? {},
    params: req.params ?? {},
  } as unknown as Request;
  const response = new FakeResponse();
  let nextCalled = false;
  validate(schema)(request, response as unknown as Response, (() => {
    nextCalled = true;
  }) as NextFunction);
  return { request, response, nextCalled };
};

describe("validate middleware intersected schemas", () => {
  it("rejects when either side of the intersection fails", () => {
    const schema = z.intersection(
      z.object({ body: z.object({ title: z.string().trim().min(2) }) }),
      z.object({ body: z.object({ url: z.string().url() }) }),
    );

    const result = run(schema, {
      body: { title: "Engineer", url: "not-a-url" },
    });

    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 400);
    const envelope = result.response.body as { errors: Array<{ field: string }> };
    assert.equal(envelope.errors[0].field, "url");
  });

  it("leaves undeclared sections untouched for body-only intersections", () => {
    const schema = z.intersection(
      z.object({ body: z.object({ first: z.string().trim() }) }),
      z.object({ body: z.object({ second: z.string().trim() }) }),
    );

    const result = run(schema, {
      body: { first: " a ", second: " b " },
      query: { page: "3" },
      params: { id: "x" },
    });

    assert.equal(result.nextCalled, true);
    assert.deepEqual(result.request.body, { first: "a", second: "b" });
    assert.deepEqual(result.request.query, { page: "3" });
    assert.deepEqual(result.request.params, { id: "x" });
  });
});
