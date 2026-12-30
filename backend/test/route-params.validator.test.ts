import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { jobIdParamSchema } from "../src/validators/job.validator";
import { resumeIdParamSchema } from "../src/validators/resume.validator";
import { alertIdParamSchema } from "../src/validators/dashboard.validator";
import {
  deviceIdParamSchema,
  sessionIdParamSchema,
  targetUserIdParamSchema,
} from "../src/validators/auth.validator";
import { coverLetterIdParamSchema } from "../src/validators/cover-letter.validator";
import {
  aiMatchIdParamSchema,
  aiResumeIdParamSchema,
  aiSessionIdParamSchema,
} from "../src/validators/ai.validator";
import aiRoutes from "../src/routes/ai.routes";
import authRoutes from "../src/routes/auth.routes";

describe("Route Parameter Validators Unit Tests", () => {
  const cases = [
    { name: "job id", schema: jobIdParamSchema, key: "id" },
    { name: "resume id", schema: resumeIdParamSchema, key: "id" },
    { name: "alert id", schema: alertIdParamSchema, key: "alertId" },
    { name: "session id", schema: sessionIdParamSchema, key: "sessionId" },
    { name: "device id", schema: deviceIdParamSchema, key: "deviceId" },
    { name: "target user id", schema: targetUserIdParamSchema, key: "targetUserId" },
    { name: "cover letter id", schema: coverLetterIdParamSchema, key: "id" },
    { name: "ai resume id", schema: aiResumeIdParamSchema, key: "resumeId" },
    { name: "ai session id", schema: aiSessionIdParamSchema, key: "sessionId" },
    { name: "ai match id", schema: aiMatchIdParamSchema, key: "matchId" },
  ] as const;

  for (const { name, schema, key } of cases) {
    it(`${name} schema accepts a trimmed valid id`, () => {
      const parsed = schema.safeParse({ params: { [key]: "  abc-123  " } });
      assert.equal(parsed.success, true);
      if (parsed.success) {
        assert.equal((parsed.data.params as Record<string, string>)[key], "abc-123");
      }
    });

    it(`${name} schema rejects blank and oversized ids`, () => {
      assert.equal(
        schema.safeParse({ params: { [key]: "   " } }).success,
        false,
        `${name} should reject a blank id`
      );
      assert.equal(
        schema.safeParse({ params: { [key]: "x".repeat(65) } }).success,
        false,
        `${name} should reject an oversized id`
      );
    });
  }

  it("auth param schemas reject traversal, control characters, and embedded spaces", () => {
    for (const [schema, key] of [
      [sessionIdParamSchema, "sessionId"],
      [deviceIdParamSchema, "deviceId"],
      [targetUserIdParamSchema, "targetUserId"],
    ] as const) {
      for (const value of ["../other", "abc\u0000", "has space", "a/b"]) {
        assert.equal(
          schema.safeParse({ params: { [key]: value } }).success,
          false,
          `${key}=${JSON.stringify(value)} should be rejected`,
        );
      }
    }
  });

  it("param schemas do not declare body or query replacements", () => {
    const parsed = resumeIdParamSchema.safeParse({
      params: { id: "resume-1" },
      body: { notes: "keep me" },
      query: { page: "2" },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.params.id, "resume-1");
      // The validate middleware only writes keys the schema declared, so
      // request bodies and query strings are left intact.
      assert.equal("body" in parsed.data, false);
      assert.equal("query" in parsed.data, false);
    }
  });
});

describe("AI route parameter wiring", () => {
  // The AI router validates path ids through router.param so the schemas
  // above are actually mounted on every endpoint that uses them. This guard
  // fails if a param registration is dropped and ids silently reach Prisma.
  it("registers param validation for every AI path id", () => {
    // Express keeps registered param callbacks on `router.params` at runtime
    // but the type definitions do not expose it, so read it through a cast.
    const params = (aiRoutes as unknown as { params: Record<string, unknown> })
      .params;
    for (const name of ["resumeId", "sessionId", "matchId", "analysisId", "jobId"]) {
      assert.ok(
        name in params,
        `ai.routes must register param validation for :${name}`,
      );
    }
  });
});

describe("Auth route parameter wiring", () => {
  it("registers param validation for every dynamic auth path id", () => {
    const params = (authRoutes as unknown as { params: Record<string, unknown> })
      .params;
    for (const name of ["sessionId", "deviceId", "targetUserId"]) {
      assert.ok(
        name in params,
        `auth.routes must register param validation for :${name}`,
      );
    }
  });
});
