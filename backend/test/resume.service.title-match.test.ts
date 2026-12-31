import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalRandom = Math.random;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  Math.random = originalRandom;
});

const mockOwnedResume = () => {
  delegate.findFirst = async () => ({
    id: "resume-1",
    userId: "user-1",
    fileName: "resume.pdf",
  });
};

const expectApiError = async (
  run: () => Promise<unknown>,
  statusCode: number,
): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("ResumeService.generateJobTitleMatchReport", () => {
  it("adds role-family skills and uses the low-score recommendation", async () => {
    mockOwnedResume();
    Math.random = () => 0;

    const service = new ResumeService();

    const engineer = await service.generateJobTitleMatchReport(
      "user-1",
      "resume-1",
      "Senior Engineer",
    );
    assert.equal(engineer.overallMatchScore, 50);
    assert.deepEqual(engineer.keySkillsExpected, [
      "Communication",
      "Problem Solving",
      "Coding",
      "System Design",
      "Version Control",
    ]);
    assert.match(engineer.recommendation, /Consider tailoring/);

    const manager = await service.generateJobTitleMatchReport(
      "user-1",
      "resume-1",
      "Engineering Manager",
    );
    assert.deepEqual(manager.keySkillsExpected, [
      "Communication",
      "Problem Solving",
      "Leadership",
      "Project Management",
      "Agile",
    ]);

    const other = await service.generateJobTitleMatchReport(
      "user-1",
      "resume-1",
      "Product Designer",
    );
    assert.deepEqual(other.keySkillsExpected, ["Communication", "Problem Solving"]);
  });

  it("uses the high-score recommendation at the top of the mocked range", async () => {
    mockOwnedResume();
    Math.random = () => 0.9999;

    const service = new ResumeService();
    const result = await service.generateJobTitleMatchReport(
      "user-1",
      "resume-1",
      "Backend Developer",
    );

    assert.equal(result.overallMatchScore, 94);
    assert.match(result.recommendation, /highly targeted/);
  });

  it("rejects blank titles and foreign resumes", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.generateJobTitleMatchReport("user-1", "resume-1", "   "),
      400,
    );

    delegate.findFirst = async () => null;
    await expectApiError(
      () => service.generateJobTitleMatchReport("user-1", "resume-1", "Engineer"),
      404,
    );
  });
});
