import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  deviceLocationSchema,
  registerDeviceSchema,
  renameDeviceSchema,
  trustDeviceSchema,
} from "../src/validators/auth.validator";

describe("Device body validators", () => {
  it("registerDeviceSchema requires a bounded fingerprint and optional name", () => {
    assert.equal(
      registerDeviceSchema.safeParse({
        body: { fingerprint: "abc-123_DEF", deviceName: "Yash's iPhone" },
      }).success,
      true,
    );
    // The name is optional; a blank name behaves as absent.
    assert.equal(
      registerDeviceSchema.safeParse({ body: { fingerprint: "abc-123" } }).success,
      true,
    );
    assert.equal(
      registerDeviceSchema.safeParse({ body: { fingerprint: "  ", deviceName: "x" } })
        .success,
      false,
    );
    assert.equal(
      registerDeviceSchema.safeParse({
        body: { fingerprint: "f".repeat(257) },
      }).success,
      false,
    );
    assert.equal(
      registerDeviceSchema.safeParse({
        body: { fingerprint: "abc", deviceName: "n".repeat(121) },
      }).success,
      false,
    );
    // Control characters never belong in a fingerprint or device name.
    assert.equal(
      registerDeviceSchema.safeParse({
        body: { fingerprint: "abc\u0000def" },
      }).success,
      false,
    );
  });

  it("trustDeviceSchema bounds the device id and rejects oversized names", () => {
    assert.equal(
      trustDeviceSchema.safeParse({
        body: { deviceId: "device-42", deviceName: "Work laptop" },
      }).success,
      true,
    );
    assert.equal(
      trustDeviceSchema.safeParse({ body: { deviceId: "device-42" } }).success,
      true,
    );
    assert.equal(
      trustDeviceSchema.safeParse({ body: { deviceId: "  " } }).success,
      false,
    );
    assert.equal(
      trustDeviceSchema.safeParse({ body: { deviceId: "d".repeat(65) } }).success,
      false,
    );
    assert.equal(
      trustDeviceSchema.safeParse({
        body: { deviceId: "device-42", deviceName: "n".repeat(121) },
      }).success,
      false,
    );
    // A non-string device id (object, array, number) must be rejected.
    assert.equal(
      trustDeviceSchema.safeParse({ body: { deviceId: { id: "x" } } }).success,
      false,
    );
  });

  it("renameDeviceSchema requires a trimmed name within 80 characters", () => {
    const parsed = renameDeviceSchema.safeParse({ body: { newName: "  Home PC " } });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.newName, "Home PC");
    }
    assert.equal(
      renameDeviceSchema.safeParse({ body: { newName: "n".repeat(81) } }).success,
      false,
    );
    assert.equal(renameDeviceSchema.safeParse({ body: {} }).success, false);
  });

  it("deviceLocationSchema validates the id and geo coordinates", () => {
    assert.equal(
      deviceLocationSchema.safeParse({
        body: {
          deviceId: "device-42",
          locationData: { lat: 48.1351, lng: 11.582, name: "Munich HQ" },
        },
      }).success,
      true,
    );
    // Out-of-range coordinates are rejected on both axes.
    assert.equal(
      deviceLocationSchema.safeParse({
        body: {
          deviceId: "device-42",
          locationData: { lat: 91, lng: 11.582, name: "Nowhere" },
        },
      }).success,
      false,
    );
    assert.equal(
      deviceLocationSchema.safeParse({
        body: {
          deviceId: "device-42",
          locationData: { lat: 48.1351, lng: -181, name: "Nowhere" },
        },
      }).success,
      false,
    );
    // Coordinate strings are not numbers; the controller contract requires
    // real JSON numbers.
    assert.equal(
      deviceLocationSchema.safeParse({
        body: {
          deviceId: "device-42",
          locationData: { lat: "48.1", lng: 11.5, name: "Munich" },
        },
      }).success,
      false,
    );
    assert.equal(
      deviceLocationSchema.safeParse({
        body: { deviceId: "device-42", locationData: { lat: 0, lng: 0 } },
      }).success,
      false,
    );
  });
});