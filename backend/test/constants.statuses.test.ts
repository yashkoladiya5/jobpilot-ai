import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApplicationStatus } from "@prisma/client";
import {
  ACTIVE_APPLICATION_STATUSES,
  ALL_APPLICATION_STATUSES,
  FOLLOW_UP_APPLICATION_STATUSES,
  STATUS_LABELS,
  TERMINAL_APPLICATION_STATUSES,
  isActiveStatus,
  isTerminalStatus,
} from "../src/constants";

describe("Application status groupings", () => {
  it("lists every enum value exactly once", () => {
    const enumValues = Object.values(ApplicationStatus);
    assert.deepEqual([...ALL_APPLICATION_STATUSES].sort(), [...enumValues].sort());
    assert.equal(new Set(ALL_APPLICATION_STATUSES).size, enumValues.length);
  });

  it("keeps active and terminal groups disjoint", () => {
    for (const status of ACTIVE_APPLICATION_STATUSES) {
      assert.ok(!TERMINAL_APPLICATION_STATUSES.includes(status));
    }
    for (const status of FOLLOW_UP_APPLICATION_STATUSES) {
      assert.ok(ACTIVE_APPLICATION_STATUSES.includes(status));
    }
  });

  it("labels every status with a non-empty string", () => {
    for (const status of ALL_APPLICATION_STATUSES) {
      const label = STATUS_LABELS[status];
      assert.equal(typeof label, "string");
      assert.ok(label.length > 0);
    }
    assert.equal(Object.keys(STATUS_LABELS).length, ALL_APPLICATION_STATUSES.length);
  });

  it("classifies each status through the predicates", () => {
    assert.equal(isActiveStatus("APPLIED"), true);
    assert.equal(isActiveStatus("INTERVIEW"), true);
    assert.equal(isActiveStatus("SAVED"), false);
    assert.equal(isActiveStatus("OFFER"), false);
    assert.equal(isTerminalStatus("REJECTED"), true);
    assert.equal(isTerminalStatus("WITHDRAWN"), true);
    assert.equal(isTerminalStatus("APPLIED"), false);
    assert.equal(isTerminalStatus("OFFER"), false);
  });
});