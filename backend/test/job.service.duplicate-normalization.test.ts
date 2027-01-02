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

const call = async (rows: Array<Record<string, unknown>>) => {
  userDelegate.findUnique = async () => ({ id: "user-1", email: "u@example.com" });
  jobDelegate.findMany = async () => rows;
  return new JobService().detectDuplicateApplications("user-1");
};

const row = (
  id: string,
  companyName: string,
  role: string,
  day: number,
  status = "APPLIED",
) => ({
  id,
  companyName,
  role,
  status,
  appliedDate: new Date(Date.UTC(2026, 0, day)),
});

describe("JobService duplicate grouping normalization", () => {
  it("groups names differing only by punctuation and case", async () => {
    const result = await call([
      row("b", "ACME-CORP", "software_engineer", 2),
      row("a", "Acme Corp", "Software Engineer", 1),
    ]);
    assert.equal(result.duplicateGroups, 1);
    assert.deepEqual(result.duplicates[0].applicationIds, ["a", "b"]);
  });

  it("keeps different roles at the same company separate", async () => {
    const result = await call([
      row("a", "Acme", "Engineer", 1),
      row("b", "Acme", "Designer", 2),
    ]);
    assert.equal(result.duplicateGroups, 0);
  });

  it("distinguishes punctuation-only names with a raw fallback", async () => {
    const result = await call([
      row("c", "+++", "Engineer", 3),
      row("b", "---", "Engineer", 2),
      row("a", "+++", "Engineer", 1),
    ]);
    assert.equal(result.duplicateGroups, 1);
    assert.deepEqual(result.duplicates[0].applicationIds, ["a", "c"]);
  });

  it("orders ids oldest-first even when rows arrive newest-first", async () => {
    const result = await call([
      row("newer", "Acme", "Engineer", 5),
      row("older", "Acme", "Engineer", 2),
    ]);
    assert.deepEqual(result.duplicates[0].applicationIds, ["older", "newer"]);
    assert.equal(
      result.duplicates[0].earliestApplied,
      "2026-01-02T00:00:00.000Z",
    );
  });
});
