import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { z, ZodError } from "zod";
import { formatZodIssues, validate } from "../src/middleware/validate";

class FakeResponse {
  statusCode = 200;
  headers: Record<string, string> = {};
  body: unknown = null;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  getHeader(name: string): string | undefined {
    return this.headers[name.toLowerCase()];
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
  let nextErr: unknown;
  validate(schema)(request, response as unknown as Response, ((err?: unknown) => {
    nextCalled = true;
    nextErr = err;
  }) as NextFunction);
  return { request, response, nextCalled, nextErr };
};

describe("validate middleware non-object outputs and root issues", () => {
  it("accepts null, primitive, and array outputs without writing sections", () => {
    for (const schema of [
      z.preprocess(() => null, z.null()),
      z.preprocess(() => "ok", z.string()),
      z.preprocess(() => [1, 2], z.array(z.number())),
    ]) {
      const result = run(schema, { body: { raw: true }, query: { q: "1" } });
      assert.equal(result.nextCalled, true);
      assert.equal(result.nextErr, undefined);
      assert.deepEqual(result.request.body, { raw: true });
      assert.deepEqual(result.request.query, { q: "1" });
    }
  });

  it("formats root-level custom issues without a location in the summary", () => {
    const schema = z
      .object({ body: z.object({ name: z.string() }) })
      .superRefine((_value, ctx) => {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Root failure",
          path: [],
        });
      });

    const result = run(schema, { body: { name: "ok" } });
    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 400);
    assert.match(String((result.response.body as { message: string }).message), /request: Root failure/);
    const errors = (result.response.body as { errors: Array<{ field: string; location?: string }> }).errors;
    assert.equal(errors[0].field, "request");
    assert.equal(errors[0].location, undefined);
  });

  it("sends full no-store headers including Vary on validation failures", () => {
    const schema = z.object({ body: z.object({ name: z.string().min(1) }) });
    const result = run(schema, { body: { name: "" } });
    assert.equal(result.response.statusCode, 400);
    assert.match(result.response.headers["cache-control"] ?? "", /no-store/);
    assert.equal(result.response.headers["pragma"], "no-cache");
    assert.equal(result.response.headers["expires"], "0");
    assert.equal(result.response.headers["vary"], "Authorization");
  });

  it("passes through schemas that accept any input without a section wrapper", () => {
    const result = run(z.any(), { body: "text", query: { page: "2" }, params: { id: "x" } });
    assert.equal(result.nextCalled, true);
    assert.deepEqual(result.request.query, { page: "2" });
  });

  it("floors fractional formatZodIssues caps and ignores non-finite caps", () => {
    const schema = z.object(
      Object.fromEntries(
        Array.from({ length: 10 }, (_, index) => [`f${index}`, z.string().min(1)]),
      ),
    );
    const error = schema.safeParse({}).error as ZodError;
    assert.equal(formatZodIssues(error, 2.9).errors.length, 2);
    assert.equal(formatZodIssues(error, Number.POSITIVE_INFINITY).errors.length, 10);
  });

  it("merges declared sections from nested intersections", () => {
    const schema = z.intersection(
      z.intersection(
        z.object({ body: z.object({ a: z.string() }) }),
        z.object({ query: z.object({ q: z.string() }) }),
      ),
      z.object({ query: z.object({ page: z.coerce.number().int().min(1) }) }),
    );
    const result = run(schema, {
      body: { a: "ok" },
      query: { q: "react", page: "2" },
      params: { id: "untouched" },
    });
    assert.equal(result.nextCalled, true);
    assert.deepEqual(result.request.query, { q: "react", page: 2 });
    assert.deepEqual(result.request.params, { id: "untouched" });
  });
});
