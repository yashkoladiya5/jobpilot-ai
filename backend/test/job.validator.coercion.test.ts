import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  archiveOldApplicationsSchema,
  demandedSkillsQuerySchema,
  followUpDigestQuerySchema,
  interviewFeedbackSchema,
  jobListQuerySchema,
} from "../src/validators/job.validator";

describe("Job validator strict integer coercion", () => {
  it("interviewFeedbackSchema rejects booleans, arrays and non-decimal strings", () => {
    for (const rating of [true, false, [4], ["4"], "0x10", "1e2", "4.5", null]) {
      assert.equal(
        interviewFeedbackSchema.safeParse({
          body: { rating, notes: "ok" },
        }).success,
        false,
        `rating=${JSON.stringify(rating)} should be rejected`,
      );
    }

    const padded = interviewFeedbackSchema.safeParse({
      body: { rating: " 4 ", notes: "ok" },
    });
    assert.equal(padded.success, true);
    if (padded.success) assert.equal(padded.data.body.rating, 4);
  });

  it("archiveOldApplicationsSchema rejects malformed coercions and accepts padded digits", () => {
    for (const olderThanDays of [true, [30], ["30"], "0x10", "1e2", "1.5", null]) {
      assert.equal(
        archiveOldApplicationsSchema.safeParse({ body: { olderThanDays } }).success,
        false,
        `olderThanDays=${JSON.stringify(olderThanDays)} should be rejected`,
      );
    }
    const padded = archiveOldApplicationsSchema.safeParse({
      body: { olderThanDays: " 30 " },
    });
    assert.equal(padded.success, true);
    if (padded.success) assert.equal(padded.data.body.olderThanDays, 30);
    assert.equal(archiveOldApplicationsSchema.safeParse({ body: {} }).success, true);
  });

  it("jobListQuerySchema rejects non-decimal page and limit values", () => {
    for (const field of ["page", "limit"] as const) {
      for (const value of [true, [2], ["2"], "0x10", "1e2", "2.5", "0"]) {
        assert.equal(
          jobListQuerySchema.safeParse({ query: { [field]: value } }).success,
          false,
          `${field}=${JSON.stringify(value)} should be rejected`,
        );
      }
    }
    const padded = jobListQuerySchema.safeParse({
      query: { page: " 2 ", limit: " 25 " },
    });
    assert.equal(padded.success, true);
    if (padded.success) {
      assert.equal(padded.data.query.page, 2);
      assert.equal(padded.data.query.limit, 25);
    }
  });

  it("demandedSkillsQuerySchema and followUpDigestQuerySchema reject malformed coercions", () => {
    for (const value of [true, [5], ["5"], "0x10", "1e2", "2.5"]) {
      assert.equal(
        demandedSkillsQuerySchema.safeParse({ query: { limit: value } }).success,
        false,
        `limit=${JSON.stringify(value)} should be rejected`,
      );
      assert.equal(
        followUpDigestQuerySchema.safeParse({ query: { quietDays: value } }).success,
        false,
        `quietDays=${JSON.stringify(value)} should be rejected`,
      );
    }
    const demanded = demandedSkillsQuerySchema.safeParse({ query: { limit: " 20 " } });
    assert.equal(demanded.success, true);
    if (demanded.success) assert.equal(demanded.data.query.limit, 20);
    const digest = followUpDigestQuerySchema.safeParse({ query: { quietDays: " 30 " } });
    assert.equal(digest.success, true);
    if (digest.success) assert.equal(digest.data.query.quietDays, 30);
  });
});

describe("jobListQuerySchema enum normalization edge cases", () => {
  it("rejects unknown values after normalization", () => {
    for (const query of [
      { remoteOnly: "TRUE!" },
      { remoteOnly: "yes" },
      { sortBy: "updatedAt" },
      { sortBy: "applied_date" },
      { sortOrder: "up" },
      { sortOrder: "ascending" },
    ]) {
      assert.equal(
        jobListQuerySchema.safeParse({ query }).success,
        false,
        JSON.stringify(query),
      );
    }
  });

  it("rejects blank enum strings instead of silently dropping them", () => {
    for (const key of ["remoteOnly", "sortBy", "sortOrder"] as const) {
      assert.equal(
        jobListQuerySchema.safeParse({ query: { [key]: "   " } }).success,
        false,
        key,
      );
    }
  });
});
