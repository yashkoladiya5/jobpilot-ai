import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";

interface Delegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

const job = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  companyName: "Acme",
  role: "Engineer",
  status: "APPLIED",
  notes: "",
  ...overrides,
});

describe("JobService.getDeadlineReminders", () => {
  it("classifies assessment deadlines from the notes", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [job({ notes: "Complete the take-home assignment by Friday" })];
    };

    const service = new JobService();
    const result = await service.getDeadlineReminders("user-1");

    // The scan stays narrow and bounded.
    assert.equal(args?.take, 10);
    assert.equal(result.totalReminders, 1);
    assert.equal(result.reminders[0].type, "Assessment Deadline");
    assert.equal(result.reminders[0].urgency, "High");
    assert.equal(result.reminders[0].jobId, "job-1");
  });

  it("flags interviews as upcoming even without deadline notes", async () => {
    delegate.findMany = async () => [job({ status: "INTERVIEW", notes: "" })];

    const service = new JobService();
    const result = await service.getDeadlineReminders("user-1");

    assert.equal(result.reminders[0].type, "Upcoming Interview");
    assert.equal(result.reminders[0].urgency, "High");
  });

  it("falls back to a general follow-up reminder", async () => {
    delegate.findMany = async () => [job({ status: "APPLIED", notes: "nothing special" })];

    const service = new JobService();
    const result = await service.getDeadlineReminders("user-1");

    assert.equal(result.reminders[0].type, "General Follow Up");
    assert.equal(result.reminders[0].urgency, "Low");
    // daysLeft is a mock value within the 1-10 window.
    assert.ok(result.reminders[0].daysLeft >= 1);
    assert.ok(result.reminders[0].daysLeft <= 10);
  });

  it("returns an empty list with a message when nothing is active", async () => {
    delegate.findMany = async () => [];

    const service = new JobService();
    const result = await service.getDeadlineReminders("user-1");

    assert.deepEqual(result.reminders, []);
    assert.match(result.message, /No impending deadlines/);
  });

  it("caps the reminders at the five most urgent", async () => {
    delegate.findMany = async () =>
      Array.from({ length: 8 }, (_, i) =>
        job({ id: `job-${i}`, notes: `assignment number ${i}` }),
      );

    const service = new JobService();
    const result = await service.getDeadlineReminders("user-1");

    assert.equal(result.totalReminders, 8);
    assert.equal(result.reminders.length, 5);
    // Sorted by daysLeft ascending.
    const days = result.reminders.map((r) => r.daysLeft);
    const sorted = [...days].sort((a, b) => a - b);
    assert.deepEqual(days, sorted);
  });
});