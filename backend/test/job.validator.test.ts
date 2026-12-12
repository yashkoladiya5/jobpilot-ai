import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  bulkUpdateJobStatusSchema,
  createJobSchema,
  jobListQuerySchema,
  updateJobSchema,
} from "../src/validators/job.validator";
import { ApplicationStatus } from "@prisma/client";

describe("Job Validators Unit Tests", () => {
  it("createJobSchema validates a complete job application payload", () => {
    const valid = {
      body: {
        companyName: "Google",
        role: "Senior Flutter Engineer",
        jobUrl: "https://careers.google.com/jobs/123",
        salaryRange: "$150k - $180k",
        location: "Mountain View, CA",
        status: ApplicationStatus.APPLIED,
        notes: "Referral via LinkedIn",
      },
    };
    const result = createJobSchema.safeParse(valid);
    assert.equal(result.success, true);
  });

  it("createJobSchema rejects empty companyName or missing role", () => {
    const invalid = {
      body: {
        companyName: "",
        role: "",
      },
    };
    const result = createJobSchema.safeParse(invalid);
    assert.equal(result.success, false);
  });

  it("updateJobSchema allows partial updates", () => {
    const partialUpdate = {
      body: {
        status: ApplicationStatus.INTERVIEW,
        notes: "Phone screen scheduled for next Tuesday",
      },
    };
    const result = updateJobSchema.safeParse(partialUpdate);
    assert.equal(result.success, true);
  });

  it("jobStatusEnum rejects invalid application status strings", () => {
    const invalidStatus = {
      body: {
        status: "INVALID_STATUS_NAME",
      },
    };
    const result = updateJobSchema.safeParse(invalidStatus);
    assert.equal(result.success, false);
  });

  it("updateJobSchema rejects an empty patch body", () => {
    assert.equal(updateJobSchema.safeParse({ body: {} }).success, false);
  });

  it("jobListQuerySchema accepts the filters the controller reads", () => {
    const parsed = jobListQuerySchema.safeParse({
      query: {
        search: "flutter",
        location: "remote",
        remoteOnly: "true",
        dateFrom: "2025-01-01",
        dateTo: "2025-02-01",
        sortBy: "appliedDate",
        sortOrder: "desc",
        limit: "25",
      },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.limit, 25);
    }
  });

  it("jobListQuerySchema rejects oversized limits and unknown sort keys", () => {
    assert.equal(
      jobListQuerySchema.safeParse({ query: { limit: "5000" } }).success,
      false
    );
    assert.equal(
      jobListQuerySchema.safeParse({ query: { sortBy: "random" } }).success,
      false
    );
  });
});

describe("Job List Date Filter Validation", () => {
  it("accepts empty or ordered ISO dates", () => {
    assert.equal(
      jobListQuerySchema.safeParse({ query: { dateFrom: "", dateTo: "" } })
        .success,
      true
    );
    assert.equal(
      jobListQuerySchema.safeParse({
        query: { dateFrom: "2026-01-01", dateTo: "2026-02-01" },
      }).success,
      true
    );
  });

  it("rejects unparseable dates and inverted ranges", () => {
    assert.equal(
      jobListQuerySchema.safeParse({ query: { dateFrom: "not-a-date" } })
        .success,
      false
    );
    assert.equal(
      jobListQuerySchema.safeParse({
        query: { dateFrom: "2026-02-01", dateTo: "2026-01-01" },
      }).success,
      false
    );
  });
});

describe("Bulk Job Status Validation", () => {
  it("accepts a bounded id list with a known status", () => {
    assert.equal(
      bulkUpdateJobStatusSchema.safeParse({
        body: {
          jobIds: ["job-1", "job-2"],
          status: ApplicationStatus.INTERVIEW,
        },
      }).success,
      true
    );
  });

  it("rejects empty id lists and unknown statuses", () => {
    assert.equal(
      bulkUpdateJobStatusSchema.safeParse({
        body: { jobIds: [], status: ApplicationStatus.APPLIED },
      }).success,
      false
    );
    assert.equal(
      bulkUpdateJobStatusSchema.safeParse({
        body: { jobIds: ["job-1"], status: "not-a-status" },
      }).success,
      false
    );
  });
});
