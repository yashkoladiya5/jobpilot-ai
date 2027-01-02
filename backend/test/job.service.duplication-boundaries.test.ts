import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}
interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originals = {
  findMany: jobDelegate.findMany,
  userFindUnique: userDelegate.findUnique,
};

afterEach(() => {
  jobDelegate.findMany = originals.findMany;
  userDelegate.findUnique = originals.userFindUnique;
});

const detect = async (rows: Array<Record<string, unknown>>) => {
  userDelegate.findUnique = async () => ({ id: "user-1", email: "u@example.com" });
  jobDelegate.findMany = async () => rows;
  return new JobService().detectDuplicateApplications("user-1");
};

const row = (id: string, company: string, role: string, day: number) => ({
  id,
  companyName: company,
  role,
  status: "APPLIED",
  appliedDate: new Date(Date.UTC(2026, 0, day)),
});

describe("JobService duplicate detection boundaries", () => {
  it("treats punctuation differences in company suffix as the same company", async () => {
    const result = await detect([
      row("b", "Acme, Inc.", "Engineer", 4),
      row("a", "Acme Inc", "Engineer", 1),
    ]);
    assert.equal(result.duplicateGroups, 1);
    assert.deepEqual(result.duplicates[0].applicationIds, ["a", "b"]);
  });

  it("does not merge abbreviated and full company names", async () => {
    const result = await detect([
      row("b", "Acme", "Engineer", 4),
      row("a", "Acme Inc", "Engineer", 1),
    ]);
    assert.equal(result.duplicateGroups, 0);
  });

  it("groups three duplicates and preserves status order oldest-first", async () => {
    const result = await detect([
      row("c", "ACME", "ENGINEER", 9),
      row("b", "acme", "engineer", 5),
      row("a", "Acme", "Engineer", 2),
    ]);
    assert.equal(result.duplicateGroups, 1);
    assert.deepEqual(result.duplicates[0].applicationIds, ["a", "b", "c"]);
    assert.deepEqual(result.duplicates[0].statuses, [
      "APPLIED",
      "APPLIED",
      "APPLIED",
    ]);
  });

  it("keeps the newest-applied boundary when dates tie", async () => {
    const result = await detect([
      row("b", "Acme", "Engineer", 3),
      row("a", "Acme", "Engineer", 3),
    ]);
    // Reverse order preserves the input grouping for equal dates.
    assert.equal(result.duplicateGroups, 1);
    assert.equal(result.duplicates[0].applicationIds.length, 2);
  });
});
