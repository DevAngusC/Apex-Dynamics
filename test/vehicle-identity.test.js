"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildKey,
  createVehicleSignature,
  describeVehicle,
  signatureMatch
} = require("../src/main/vehicle-identity");

test("creates a stable model and build signature from telemetry", () => {
  const signature = createVehicleSignature({
    car: { ordinal: 1234, class: 4, performanceIndex: 900, drivetrainType: 2, numCylinders: 6 },
    engine: { maxRpm: 8126 }
  }, new Date("2026-07-11T00:00:00.000Z"));
  assert.equal(signature.ordinal, 1234);
  assert.equal(signature.maxRpmBand, 8100);
  assert.match(buildKey(signature), /car:1234\|4\|900\|2\|6\|8100/);
  assert.equal(describeVehicle(signature), "#1234 · S1 900 · AWD");
});

test("distinguishes a different build from a different vehicle model", () => {
  const base = { ordinal: 1234, class: 4, performanceIndex: 900, drivetrainType: 2, numCylinders: 6, maxRpmBand: 8100 };
  assert.equal(signatureMatch(base, { ...base }), "exact");
  assert.equal(signatureMatch(base, { ...base, performanceIndex: 850 }), "build-mismatch");
  assert.equal(signatureMatch(base, { ...base, ordinal: 4321 }), "different-model");
});
