import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { DashboardService } from "../src/services/dashboard.service";

const originalRandom = Math.random;

afterEach(() => {
  Math.random = originalRandom;
});

describe("DashboardService.suggestNetworkingAction", () => {
  it("maps every random index to its suggestion and description", async () => {
    const expected = [
      "Connect with a Recruiter",
      "Request an Informational Interview",
      "Engage with Industry Content",
      "Update Your Profile Headline",
    ];

    for (let index = 0; index < expected.length; index += 1) {
      // Pick a value inside the index's bucket rather than a boundary.
      Math.random = () => (index + 0.5) / expected.length;
      const result = await new DashboardService().suggestNetworkingAction("user-1");
      assert.equal(result.action, expected[index]);
      assert.ok(result.description.length > 0);
      assert.ok(["Easy", "Medium", "Hard"].includes(result.difficulty));
      assert.ok(!Number.isNaN(Date.parse(result.generatedAt)));
    }
  });
});

describe("DashboardService.suggestUpskillingResource", () => {
  it("cycles deterministically through each available resource", async () => {
    const titles = [] as string[];

    for (let index = 0; index < 3; index += 1) {
      Math.random = () => (index + 0.5) / 3;
      const result = await new DashboardService().suggestUpskillingResource("user-1");
      assert.equal(result.userId, "user-1");
      assert.ok(result.resource.estimatedHours > 0);
      assert.match(result.message, /upskilling resource/);
      titles.push(result.resource.title);
    }

    assert.deepEqual(titles, [
      "AWS Certified Cloud Practitioner",
      "Advanced React Patterns",
      "System Design Interview Prep",
    ]);
  });
});

describe("DashboardService.suggestPortfolioUpdate", () => {
  it("suggests three refreshes above the half-way random threshold", async () => {
    Math.random = () => 0.51;
    const result = await new DashboardService().suggestPortfolioUpdate("user-1");

    assert.equal(result.needsUpdate, true);
    assert.equal(result.suggestions.length, 3);
    assert.match(result.message, /freshen up/);
  });

  it("treats an exact half as up to date", async () => {
    Math.random = () => 0.5;
    const result = await new DashboardService().suggestPortfolioUpdate("user-1");

    assert.equal(result.needsUpdate, false);
    assert.equal(result.suggestions.length, 1);
    assert.match(result.message, /looking good/);
  });
});
