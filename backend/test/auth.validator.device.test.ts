import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  deviceIdParamSchema,
  registerDeviceSchema,
  trustDeviceSchema,
} from "../src/validators/auth.validator";

describe("Opaque device identifier validation", () => {
  it("accepts punctuation-bearing device ids in both path params and bodies", () => {
    for (const deviceId of [
      "dev_uuid.42:abc",
      "hash~with+chars=",
      "  device-42  ",
    ]) {
      assert.equal(
        trustDeviceSchema.safeParse({ body: { deviceId } }).success,
        true,
        `body should accept ${JSON.stringify(deviceId)}`,
      );
      assert.equal(
        deviceIdParamSchema.safeParse({ params: { deviceId } }).success,
        true,
        `param should accept ${JSON.stringify(deviceId)}`,
      );
    }

    const parsed = deviceIdParamSchema.safeParse({
      params: { deviceId: "  dev_uuid.42:abc  " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.params.deviceId, "dev_uuid.42:abc");
    }
  });

  it("rejects traversal sequences, path separators, whitespace, and controls", () => {
    for (const deviceId of [
      "../other",
      "a/b",
      "a\\b",
      "dev..1",
      "has space",
      "tab\there",
      "line\nbreak",
      "null\u0000byte",
      "c1\u0085control",
      "",
      "   ",
      "d".repeat(65),
    ]) {
      assert.equal(
        trustDeviceSchema.safeParse({ body: { deviceId } }).success,
        false,
        `body should reject ${JSON.stringify(deviceId)}`,
      );
      assert.equal(
        deviceIdParamSchema.safeParse({ params: { deviceId } }).success,
        false,
        `param should reject ${JSON.stringify(deviceId)}`,
      );
    }
  });

  it("rejects non-string device identifiers", () => {
    for (const value of [42, null, { id: "device-42" }, ["device-42"]]) {
      assert.equal(
        trustDeviceSchema.safeParse({ body: { deviceId: value } }).success,
        false,
      );
      assert.equal(
        deviceIdParamSchema.safeParse({ params: { deviceId: value } }).success,
        false,
      );
    }
  });
});

describe("Device fingerprint validation", () => {
  it("accepts trimmed opaque fingerprints without whitespace", () => {
    const parsed = registerDeviceSchema.safeParse({
      body: { fingerprint: "  abc-123_DEF.9  " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.fingerprint, "abc-123_DEF.9");
    }
  });

  it("rejects fingerprints containing whitespace or control characters", () => {
    for (const fingerprint of [
      "has space",
      "tab\there",
      "line\nbreak",
      "cr\rhere",
      "null\u0000byte",
      "bell\u0007",
      "del\u007f",
      "c1\u009fcontrol",
      "f".repeat(257),
    ]) {
      assert.equal(
        registerDeviceSchema.safeParse({ body: { fingerprint } }).success,
        false,
        `fingerprint ${JSON.stringify(fingerprint)} should be rejected`,
      );
    }
  });
});
