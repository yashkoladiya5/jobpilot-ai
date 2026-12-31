import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";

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

const captureNotes = (notes: string[]) => {
  delegate.update = async (args) => {
    notes.push((args as { data: { notes: string } }).data.notes);
    return { id: "job-1" };
  };
};

const ownedJob = (notes: string | null, status = "INTERVIEW") => ({
  id: "job-1",
  userId: "user-1",
  status,
  notes,
});

describe("JobService appended note formatting", () => {
  it("separates a scheduled interview from existing notes with exactly one newline", async () => {
    const notes: string[] = [];
    delegate.findFirst = async () => ownedJob("Original note");
    captureNotes(notes);

    const service = new JobService();
    await service.scheduleInterview("user-1", "job-1", {
      date: "2026-01-15",
      type: "phone",
    });

    assert.ok(notes[0].startsWith("Original note\n[INTERVIEW SCHEDULED]\n"));
    assert.ok(!notes[0].includes("\n\n"));
  });

  it("starts cleanly when the job has no existing notes", async () => {
    const notes: string[] = [];
    delegate.findFirst = async () => ownedJob(null, "APPLIED");
    captureNotes(notes);

    const service = new JobService();
    await service.addJobContact("user-1", "job-1", {
      name: "Ada",
      email: "",
      role: "Recruiter",
    });

    assert.ok(notes[0].startsWith("[CONTACT ADDED]\n"));
    assert.match(notes[0], /\nEmail: N\/A\n/);
    assert.match(notes[0], /\nLinkedIn: N\/A$/);
    assert.ok(!notes[0].startsWith("\n"));
  });

  it("separates feedback from existing notes without stacking blank lines", async () => {
    const notes: string[] = [];
    delegate.findFirst = async () => ownedJob("Earlier entry");
    captureNotes(notes);

    const service = new JobService();
    await service.submitInterviewFeedback("user-1", "job-1", {
      rating: 5,
      notes: "Great conversation",
    });

    assert.ok(notes[0].startsWith("Earlier entry\n[INTERVIEW FEEDBACK - Rating: 5/5]\n"));
    assert.ok(!notes[0].includes("\n\n"));
  });

  it("separates contact entries from existing notes without stacking blank lines", async () => {
    const notes: string[] = [];
    delegate.findFirst = async () => ownedJob("Earlier entry");
    captureNotes(notes);

    const service = new JobService();
    await service.addJobContact("user-1", "job-1", {
      name: "Ada",
      email: "ada@example.com",
      role: "Recruiter",
      linkedin: "https://linkedin.com/in/ada",
    });

    assert.ok(notes[0].startsWith("Earlier entry\n[CONTACT ADDED]\n"));
    assert.ok(!notes[0].includes("\n\n"));
  });
});
