import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { z, ZodError } from "zod";
import { formatZodIssues } from "../src/middleware/validate";

const manyIssuesError = () => {
  const schema = z.object(
    Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [`field${index}`, z.string().min(1)]),
    ),
  );
  const result = schema.safeParse({});
  assert.equal(result.success, false);
  return result.error as ZodError;
};

describe("formatZodIssues cap handling", () => {
  it("caps reported errors and reports the total issue count", () => {
    const { errors, totalIssues } = formatZodIssues(manyIssuesError(), 5);
    assert.equal(errors.length, 5);
    assert.equal(totalIssues, 40);
  });

  it("falls back to the default budget for NaN or negative caps", () => {
    const nanCap = formatZodIssues(manyIssuesError(), Number.NaN);
    assert.equal(nanCap.errors.length, 25);
    assert.equal(nanCap.totalIssues, 40);

    const negativeCap = formatZodIssues(manyIssuesError(), -3);
    assert.equal(negativeCap.errors.length, 25);
  });

  it("accepts a zero cap and reports no errors", () => {
    const { errors, totalIssues } = formatZodIssues(manyIssuesError(), 0);
    assert.equal(errors.length, 0);
    assert.equal(totalIssues, 40);
  });
});

describe("formatZodIssues path formatting and union flattening", () => {
  it("formats nested body paths and section-root issues", () => {
    const nested = z
      .object({
        body: z.object({
          user: z.object({ name: z.string().min(1, "Name is required") }),
        }),
      })
      .safeParse({ body: { user: {} } });
    assert.equal(nested.success, false);
    const nestedResult = formatZodIssues(nested.error as ZodError);
    assert.equal(nestedResult.errors[0].field, "user.name");
    assert.equal(nestedResult.errors[0].location, "body");

    const sectionRoot = z
      .object({ body: z.string().min(1, "Body is required") })
      .safeParse({ body: "" });
    assert.equal(sectionRoot.success, false);
    const rootResult = formatZodIssues(sectionRoot.error as ZodError);
    assert.equal(rootResult.errors[0].field, "request");
    assert.equal(rootResult.errors[0].location, "body");
  });

  it("flattens union issues and deduplicates identical field messages", () => {
    const alwaysFail = z.custom(() => false, { message: "Too short" });
    const sameMessage = z
      .object({
        body: z.object({
          value: z.union([alwaysFail, alwaysFail]),
        }),
      })
      .safeParse({ body: { value: "bb" } });
    assert.equal(sameMessage.success, false);
    const deduped = formatZodIssues(sameMessage.error as ZodError);
    assert.equal(deduped.totalIssues, 2);
    assert.equal(deduped.errors.length, 1);
    assert.equal(deduped.errors[0].field, "value");
    assert.equal(deduped.errors[0].message, "Too short");

    const distinct = z
      .object({
        body: z.object({
          value: z.union([z.string().min(3, "Too short"), z.number().int("Bad int")]),
        }),
      })
      .safeParse({ body: { value: true } });
    assert.equal(distinct.success, false);
    const flattened = formatZodIssues(distinct.error as ZodError);
    assert.equal(flattened.totalIssues, 2);
    assert.equal(flattened.errors.length, 2);
    assert.ok(flattened.errors.every((issue) => issue.location === "body"));
  });

  it("uses a generic field when the issue path is empty", () => {
    const result = z.string().min(1, "Required").safeParse("");
    assert.equal(result.success, false);
    const formatted = formatZodIssues(result.error as ZodError);
    assert.equal(formatted.errors[0].field, "request");
    assert.equal(formatted.errors[0].location, undefined);
  });
});
