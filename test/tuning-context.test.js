"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createTuningSessionMetadata } = require("../src/main/tuning-context");

test("creates an independent tuning snapshot for telemetry metadata", () => {
  const draft = {
    savedAt: "2026-07-11T01:00:00.000Z",
    payload: {
      vehicle: { vehicleName: "Test Car", carWeight: 1337 },
      config: { race: "road" }
    }
  };
  const metadata = createTuningSessionMetadata(draft, new Date("2026-07-11T02:00:00.000Z"));

  draft.payload.vehicle.carWeight = 2000;
  assert.equal(metadata.tuningContext.snapshot.vehicle.carWeight, 1337);
  assert.equal(metadata.tuningContext.sourceDraftSavedAt, draft.savedAt);
  assert.equal(metadata.tuningContext.capturedAt, "2026-07-11T02:00:00.000Z");
});

test("omits tuning metadata when no valid desktop draft exists", () => {
  assert.deepEqual(createTuningSessionMetadata(null), {});
  assert.deepEqual(createTuningSessionMetadata({ payload: [] }), {});
});
