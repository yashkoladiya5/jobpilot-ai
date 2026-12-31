import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addJobContactSchema,
  checkDuplicationSchema,
  demandedSkillsQuerySchema,
  detectRedFlagsSchema,
  followUpDigestQuerySchema,
  interviewFeedbackSchema,
  salaryCompetitivenessSchema,
  salaryEstimatesQuerySchema,
  scheduleInterviewSchema,
  updateJobSchema,
} from "../src/validators/job.validator";

describe("Job endpoint query schemas", () => {
  it("salaryEstimatesQuerySchema requires a bounded role", () => {
    assert.equal(
      salaryEstimatesQuerySchema.safeParse({ query: { role: "Staff Engineer" } }).success,
      true,
    );
    assert.equal(salaryEstimatesQuerySchema.safeParse({ query: {} }).success, false);
    assert.equal(
      salaryEstimatesQuerySchema.safeParse({ query: { role: "  " } }).success,
      false,
    );
    assert.equal(
      salaryEstimatesQuerySchema.safeParse({ query: { role: "r".repeat(121) } }).success,
      false,
    );
  });

  it("demandedSkillsQuerySchema bounds limit to the controller cap", () => {
    assert.equal(demandedSkillsQuerySchema.safeParse({ query: {} }).success, true);
    const parsed = demandedSkillsQuerySchema.safeParse({ query: { limit: "25" } });
    assert.equal(parsed.success, true);
    if (parsed.success) assert.equal(parsed.data.query.limit, 25);
    assert.equal(
      demandedSkillsQuerySchema.safeParse({ query: { limit: "51" } }).success,
      false,
    );
    assert.equal(
      demandedSkillsQuerySchema.safeParse({ query: { limit: "0" } }).success,
      false,
    );
    assert.equal(
      demandedSkillsQuerySchema.safeParse({ query: { limit: "abc" } }).success,
      false,
    );
  });

  it("followUpDigestQuerySchema bounds quietDays to one year", () => {
    assert.equal(followUpDigestQuerySchema.safeParse({ query: {} }).success, true);
    const parsed = followUpDigestQuerySchema.safeParse({ query: { quietDays: "30" } });
    assert.equal(parsed.success, true);
    if (parsed.success) assert.equal(parsed.data.query.quietDays, 30);
    assert.equal(
      followUpDigestQuerySchema.safeParse({ query: { quietDays: "366" } }).success,
      false,
    );
    assert.equal(
      followUpDigestQuerySchema.safeParse({ query: { quietDays: "-1" } }).success,
      false,
    );
  });
});

describe("Job endpoint body schemas", () => {
  it("checkDuplicationSchema requires bounded company and role", () => {
    assert.equal(
      checkDuplicationSchema.safeParse({
        body: { companyName: "Acme", role: "Engineer" },
      }).success,
      true,
    );
    assert.equal(
      checkDuplicationSchema.safeParse({ body: { companyName: "Acme" } }).success,
      false,
    );
    assert.equal(
      checkDuplicationSchema.safeParse({
        body: { companyName: "c".repeat(201), role: "Engineer" },
      }).success,
      false,
    );
  });

  it("scheduleInterviewSchema requires an ISO date and bounded extras", () => {
    assert.equal(
      scheduleInterviewSchema.safeParse({
        body: { date: "2026-01-15", type: "phone" },
      }).success,
      true,
    );
    assert.equal(
      scheduleInterviewSchema.safeParse({
        body: {
          date: "2026-01-15T10:00:00Z",
          type: "video",
          interviewer: "Ada",
          link: "https://meet.example.com/room",
        },
      }).success,
      true,
    );
    // "March 5" parses to a year-dependent date in the service's Date
    // parser, so the route rejects it instead.
    assert.equal(
      scheduleInterviewSchema.safeParse({
        body: { date: "March 5", type: "phone" },
      }).success,
      false,
    );
    assert.equal(
      scheduleInterviewSchema.safeParse({
        body: { date: "2026-02-30", type: "phone" },
      }).success,
      false,
    );
    assert.equal(
      scheduleInterviewSchema.safeParse({ body: { date: "2026-01-15" } }).success,
      false,
    );
    assert.equal(
      scheduleInterviewSchema.safeParse({
        body: { date: "2026-01-15", type: "phone", link: "javascript:alert(1)" },
      }).success,
      false,
    );
    assert.equal(
      scheduleInterviewSchema.safeParse({
        body: { date: "2026-01-15", type: "phone", interviewer: "i".repeat(121) },
      }).success,
      false,
    );
  });

  it("interviewFeedbackSchema requires a 1-5 integer rating and bounded notes", () => {
    assert.equal(
      interviewFeedbackSchema.safeParse({
        body: { rating: 4, notes: "Went well" },
      }).success,
      true,
    );
    // Numeric strings coerce, matching the service's historical tolerance.
    assert.equal(
      interviewFeedbackSchema.safeParse({
        body: { rating: "4", notes: "Went well" },
      }).success,
      true,
    );
    for (const bad of [0, 6, 4.5, -1, "abc"]) {
      assert.equal(
        interviewFeedbackSchema.safeParse({
          body: { rating: bad, notes: "x" },
        }).success,
        false,
        `rating=${String(bad)} should be rejected`,
      );
    }
    assert.equal(
      interviewFeedbackSchema.safeParse({
        body: { rating: 4, notes: "n".repeat(2001) },
      }).success,
      false,
    );
    assert.equal(
      interviewFeedbackSchema.safeParse({ body: { rating: 4 } }).success,
      false,
    );
  });

  it("addJobContactSchema bounds name and role and validates optional fields", () => {
    assert.equal(
      addJobContactSchema.safeParse({
        body: {
          name: "Ada",
          email: "ada@example.com",
          role: "Recruiter",
          linkedin: "https://linkedin.com/in/ada",
        },
      }).success,
      true,
    );
    assert.equal(
      addJobContactSchema.safeParse({ body: { name: "Ada", role: "Recruiter" } }).success,
      true,
    );
    assert.equal(
      addJobContactSchema.safeParse({
        body: { name: "Ada", role: "Recruiter", email: "not-an-email" },
      }).success,
      false,
    );
    assert.equal(
      addJobContactSchema.safeParse({
        body: { name: "Ada", role: "Recruiter", linkedin: "javascript:x" },
      }).success,
      false,
    );
    assert.equal(
      addJobContactSchema.safeParse({ body: { name: "", role: "Recruiter" } }).success,
      false,
    );
    assert.equal(
      addJobContactSchema.safeParse({
        body: { name: 123, role: "Recruiter" },
      }).success,
      false,
    );
  });

  it("detectRedFlagsSchema mirrors the service's 50-character minimum", () => {
    assert.equal(
      detectRedFlagsSchema.safeParse({
        body: { jobDescriptionText: "x".repeat(50) },
      }).success,
      true,
    );
    assert.equal(
      detectRedFlagsSchema.safeParse({
        body: { jobDescriptionText: "x".repeat(49) },
      }).success,
      false,
    );
    assert.equal(
      detectRedFlagsSchema.safeParse({
        body: { jobDescriptionText: "x".repeat(20001) },
      }).success,
      false,
    );
  });

  it("updateJobSchema clears blank nullable fields without accepting blank required ones", () => {
    const cleared = updateJobSchema.safeParse({
      body: { jobUrl: "  ", location: "", salaryRange: "", notes: "  ", resumeId: " " },
    });
    assert.equal(cleared.success, true);
    if (cleared.success) {
      assert.equal(cleared.data.body.jobUrl, "");
      assert.equal(cleared.data.body.salaryRange, "");
    }
    assert.equal(updateJobSchema.safeParse({ body: {} }).success, false);
    assert.equal(
      updateJobSchema.safeParse({ body: { companyName: "   " } }).success,
      false,
    );
    assert.equal(
      updateJobSchema.safeParse({ body: { location: "loc\u0007" } }).success,
      false,
    );
  });

  it("salaryCompetitivenessSchema requires a real positive number", () => {
    assert.equal(
      salaryCompetitivenessSchema.safeParse({ body: { offeredSalary: 120000 } }).success,
      true,
    );
    // No coercion: the service contract requires an actual JSON number.
    assert.equal(
      salaryCompetitivenessSchema.safeParse({ body: { offeredSalary: "120000" } }).success,
      false,
    );
    for (const bad of [0, -5, Number.POSITIVE_INFINITY]) {
      assert.equal(
        salaryCompetitivenessSchema.safeParse({ body: { offeredSalary: bad } }).success,
        false,
        `offeredSalary=${String(bad)} should be rejected`,
      );
    }
    assert.equal(
      salaryCompetitivenessSchema.safeParse({ body: {} }).success,
      false,
    );
  });
});