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

  it("updateJobSchema accepts blank clearable fields but still validates required ones", () => {
    const cleared = updateJobSchema.safeParse({
      body: { jobUrl: "", salaryRange: "  ", location: "", notes: " ", resumeId: "" },
    });
    assert.equal(cleared.success, true);
    if (cleared.success) {
      assert.equal(cleared.data.body.jobUrl, "");
      assert.equal(cleared.data.body.location, "");
      assert.equal(cleared.data.body.resumeId, "");
    }
    assert.equal(
      updateJobSchema.safeParse({ body: { companyName: "  " } }).success,
      false,
    );
    assert.equal(
      updateJobSchema.safeParse({ body: { jobUrl: "ftp://example.com" } }).success,
      false,
    );
    assert.equal(
      updateJobSchema.safeParse({ body: { resumeId: "../bad" } }).success,
      false,
    );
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

  it("jobListQuerySchema normalizes enum filter casing and whitespace", () => {
    const parsed = jobListQuerySchema.safeParse({
      query: {
        remoteOnly: " TRUE ",
        sortBy: " AppliedDate ",
        sortOrder: " DESC ",
      },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.remoteOnly, "true");
      assert.equal(parsed.data.query.sortBy, "appliedDate");
      assert.equal(parsed.data.query.sortOrder, "desc");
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

  it("accepts either date bound on its own", () => {
    const fromOnly = jobListQuerySchema.safeParse({
      query: { dateFrom: "2026-01-01" },
    });
    assert.equal(fromOnly.success, true);
    if (fromOnly.success) {
      assert.equal(fromOnly.data.query.dateFrom, "2026-01-01");
      assert.equal(fromOnly.data.query.dateTo, undefined);
    }

    const toOnly = jobListQuerySchema.safeParse({
      query: { dateTo: "2026-02-01" },
    });
    assert.equal(toOnly.success, true);
    if (toOnly.success) {
      assert.equal(toOnly.data.query.dateFrom, undefined);
      assert.equal(toOnly.data.query.dateTo, "2026-02-01");
    }
  });

  it("rejects unparseable dates, impossible calendar dates, and inverted ranges", () => {
    assert.equal(
      jobListQuerySchema.safeParse({ query: { dateFrom: "not-a-date" } })
        .success,
      false
    );
    assert.equal(
      jobListQuerySchema.safeParse({ query: { dateTo: "2026-02-31" } })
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

  it("normalizes status casing and whitespace in list queries", () => {
    const parsed = jobListQuerySchema.safeParse({
      query: { status: "  interview  " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.status, ApplicationStatus.INTERVIEW);
    }
  });

  it("enforces the page and limit bounds", () => {
    const maxed = jobListQuerySchema.safeParse({
      query: { page: "500", limit: "100" },
    });
    assert.equal(maxed.success, true);
    if (maxed.success) {
      assert.equal(maxed.data.query.page, 500);
      assert.equal(maxed.data.query.limit, 100);
    }
    assert.equal(
      jobListQuerySchema.safeParse({ query: { page: "0" } }).success,
      false
    );
    assert.equal(
      jobListQuerySchema.safeParse({ query: { page: "501" } }).success,
      false
    );
    assert.equal(
      jobListQuerySchema.safeParse({ query: { limit: "101" } }).success,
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
