import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalUpdate = delegate.update;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.update = originalUpdate;
});

const ownedJob = (status = "INTERVIEW") => ({
  id: "job-1",
  userId: "user-1",
  status,
  notes: "",
});

const expectBadRequest = async (run: () => Promise<unknown>): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    return true;
  });
};

type FeedbackInput = Parameters<JobService["submitInterviewFeedback"]>[2];
type ContactInput = Parameters<JobService["addJobContact"]>[2];
type ScheduleInput = Parameters<JobService["scheduleInterview"]>[2];

describe("JobService raw-body guards", () => {
  it("rejects a non-numeric interview rating with a 400", async () => {
    let updated = false;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async () => {
      updated = true;
      return {};
    };

    const service = new JobService();
    // A numeric string used to slip past the truthiness check and land in
    // the notes as "Rating: 4/5".
    await expectBadRequest(() =>
      service.submitInterviewFeedback(
        "user-1",
        "job-1",
        { rating: "4", notes: "ok" } as unknown as FeedbackInput,
      ),
    );
    assert.equal(updated, false);
  });

  it("rejects non-string feedback notes instead of crashing on trim", async () => {
    delegate.findFirst = async () => ownedJob();
    delegate.update = async () => ({});

    const service = new JobService();
    // A number payload used to throw a TypeError on .trim() and surface as
    // an unhandled 500.
    await expectBadRequest(() =>
      service.submitInterviewFeedback(
        "user-1",
        "job-1",
        { rating: 4, notes: 123 } as unknown as FeedbackInput,
      ),
    );
  });

  it("rejects fractional interview ratings that bypass the route schema", async () => {
    let updated = false;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async () => {
      updated = true;
      return {};
    };

    const service = new JobService();
    await expectBadRequest(() =>
      service.submitInterviewFeedback("user-1", "job-1", {
        rating: 4.5,
        notes: "Almost perfect",
      }),
    );
    assert.equal(updated, false);
  });

  it("appends a valid feedback entry to the job notes", async () => {
    let args: { data: { notes: string } } | undefined;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      args = a as { data: { notes: string } };
      return {};
    };

    const service = new JobService();
    await service.submitInterviewFeedback("user-1", "job-1", {
      rating: 5,
      notes: "Great conversation",
    });

    assert.match(args?.data.notes ?? "", /Rating: 5\/5/);
    assert.match(args?.data.notes ?? "", /Great conversation/);
  });

  it("rejects non-string contact fields before appending to notes", async () => {
    let updated = false;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async () => {
      updated = true;
      return {};
    };

    const service = new JobService();
    const badPayloads: ContactInput[] = [
      { name: 123, email: "a@b.co", role: "Recruiter" } as unknown as ContactInput,
      { name: "Ada", email: "a@b.co", role: null } as unknown as ContactInput,
      {
        name: "Ada",
        email: { address: "a@b.co" },
        role: "Recruiter",
      } as unknown as ContactInput,
      {
        name: "Ada",
        email: "a@b.co",
        role: "Recruiter",
        linkedin: 7,
      } as unknown as ContactInput,
    ];
    for (const payload of badPayloads) {
      await expectBadRequest(() =>
        service.addJobContact("user-1", "job-1", payload),
      );
    }
    assert.equal(updated, false);
  });

  it("appends a valid contact to the job notes", async () => {
    let args: { data: { notes: string } } | undefined;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      args = a as { data: { notes: string } };
      return {};
    };

    const service = new JobService();
    await service.addJobContact("user-1", "job-1", {
      name: "Ada",
      email: "ada@example.com",
      role: "Recruiter",
      linkedin: "https://linkedin.com/in/ada",
    });

    assert.match(args?.data.notes ?? "", /Name: Ada/);
    assert.match(args?.data.notes ?? "", /Role: Recruiter/);
    assert.match(args?.data.notes ?? "", /Email: ada@example.com/);
  });

  it("rejects non-string interviewer or link when scheduling", async () => {
    delegate.findFirst = async () => ownedJob();
    delegate.update = async () => ({});

    const service = new JobService();
    await expectBadRequest(() =>
      service.scheduleInterview("user-1", "job-1", {
        date: "2026-01-15",
        type: "phone",
        interviewer: 42,
      } as unknown as ScheduleInput),
    );
    await expectBadRequest(() =>
      service.scheduleInterview("user-1", "job-1", {
        date: "2026-01-15",
        type: "phone",
        link: {},
      } as unknown as ScheduleInput),
    );
  });

  it("rejects loose dates and blank interview types before updating", async () => {
    let updated = false;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async () => {
      updated = true;
      return {};
    };

    const service = new JobService();
    await expectBadRequest(() =>
      service.scheduleInterview("user-1", "job-1", {
        date: "March 5",
        type: "phone",
      }),
    );
    await expectBadRequest(() =>
      service.scheduleInterview("user-1", "job-1", {
        date: "2026-02-30",
        type: "phone",
      }),
    );
    await expectBadRequest(() =>
      service.scheduleInterview("user-1", "job-1", {
        date: "2026-01-15",
        type: "   ",
      }),
    );
    assert.equal(updated, false);
  });

  it("trims padded feedback notes and contact fields before appending", async () => {
    const notes: string[] = [];
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      notes.push((a as { data: { notes: string } }).data.notes);
      return {};
    };

    const service = new JobService();
    await service.submitInterviewFeedback("user-1", "job-1", {
      rating: 4,
      notes: "  strong systems answer  ",
    });
    await service.addJobContact("user-1", "job-1", {
      name: "  Ada Lovelace  ",
      email: "  ada@example.com  ",
      role: "  Recruiter  ",
      linkedin: "  https://linkedin.com/in/ada  ",
    });

    assert.match(notes[0], /\nNotes: strong systems answer$/);
    assert.doesNotMatch(notes[0], /strong systems answer\s+$/);
    assert.match(notes[1], /\nName: Ada Lovelace\n/);
    assert.match(notes[1], /\nRole: Recruiter\n/);
    assert.match(notes[1], /\nEmail: ada@example\.com\n/);
    assert.match(notes[1], /\nLinkedIn: https:\/\/linkedin\.com\/in\/ada$/);
  });

  it("schedules a valid interview with trimmed details appended to notes", async () => {
    let args: { data: { status: string; notes: string } } | undefined;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      args = a as { data: { status: string; notes: string } };
      return {};
    };

    const service = new JobService();
    await service.scheduleInterview("user-1", "job-1", {
      date: " 2026-01-15 ",
      type: "  onsite  ",
      interviewer: "  Ada  ",
      link: "  https://meet.example.com/room  ",
    });

    assert.equal(args?.data.status, "INTERVIEW");
    assert.match(args?.data.notes ?? "", /\[INTERVIEW SCHEDULED\]/);
    assert.match(args?.data.notes ?? "", /Type: onsite/);
    assert.match(args?.data.notes ?? "", /Interviewer: Ada/);
    assert.match(args?.data.notes ?? "", /Link: https:\/\/meet\.example\.com\/room/);
  });
});