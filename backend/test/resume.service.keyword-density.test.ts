import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindUnique = delegate.findUnique;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
});

const ownedResume = () => ({ id: "resume-1", userId: "user-1" });

describe("ResumeService.calculateKeywordDensity", () => {
  it("rejects a non-array keyword list with a 400 instead of crashing", async () => {
    delegate.findUnique = async () => ownedResume();

    const service = new ResumeService();
    // A string payload used to reach `targetKeywords.map` and throw a
    // TypeError, surfacing as an unhandled 500.
    for (const bad of ["leadership", 42, { keyword: "x" }, null]) {
      await assert.rejects(
        () =>
          service.calculateKeywordDensity(
            "user-1",
            "resume-1",
            "Built pipelines for customers",
            bad as unknown as string[],
          ),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
      );
    }
  });

  it("computes per-keyword density over the document words", async () => {
    delegate.findUnique = async () => ownedResume();

    const service = new ResumeService();
    const result = await service.calculateKeywordDensity(
      "user-1",
      "resume-1",
      "Built pipelines and data pipelines for many customers",
      ["pipelines", "data"],
    ) as {
      resumeId: string;
      totalWords: number;
      averageDensityPercent: number;
      densityReport: { keyword: string; count: number; densityPercent: number }[];
    };

    assert.equal(result.resumeId, "resume-1");
    assert.equal(result.totalWords, 8);
    const pipelines = result.densityReport.find((row) => row.keyword === "pipelines");
    const data = result.densityReport.find((row) => row.keyword === "data");
    assert.equal(pipelines?.count, 2);
    assert.equal(pipelines?.densityPercent, 25);
    assert.equal(data?.count, 1);
    assert.equal(data?.densityPercent, 12.5);
    assert.equal(result.averageDensityPercent, 18.75);
  });

  it("trims padded keywords, ignores blank ones and flags keyword stuffing", async () => {
    delegate.findUnique = async () => ownedResume();

    const service = new ResumeService();
    const result = await service.calculateKeywordDensity(
      "user-1",
      "resume-1",
      "react react react build app with react",
      [" React ", "   "],
    ) as {
      densityReport: { keyword: string; count: number; densityPercent: number }[];
      averageDensityPercent: number;
      advice: string;
    };

    const react = result.densityReport[0];
    assert.equal(react.keyword, "React");
    assert.equal(react.count, 4);
    assert.equal(react.densityPercent, 57.14);

    const blank = result.densityReport[1];
    assert.equal(blank.keyword, "");
    assert.equal(blank.count, 0);
    assert.equal(blank.densityPercent, 0);

    assert.equal(result.averageDensityPercent, 28.57);
    assert.match(result.advice, /keyword stuffing/);
  });

  it("returns not found for a resume owned by someone else", async () => {
    delegate.findUnique = async () => ({ id: "resume-1", userId: "other-user" });

    const service = new ResumeService();
    await assert.rejects(
      () =>
        service.calculateKeywordDensity(
          "user-1",
          "resume-1",
          "Some document text",
          ["keyword"],
        ),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});