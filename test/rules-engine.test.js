"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createTelemetrySummary, stats } = require("../src/main/telemetry/rules-engine");

test("creates rule findings for repeated understeer and gearing patterns", () => {
  const samples = [];

  for (let index = 0; index < 100; index += 1) {
    samples.push(
      sample({
        receivedAt: new Date(Date.parse("2026-07-08T00:00:00.000Z") + index * 600).toISOString(),
        speedKph: 95,
        throttlePct: index < 20 ? 50 : 80,
        brakePct: index > 85 ? 80 : 0,
        steerPct: index < 20 ? 55 : 8,
        rpmPct: index > 60 ? 99 : 72,
        frontSlip: index < 20 ? 0.65 : 0.25,
        rearSlip: index < 20 ? 0.25 : 0.35,
        maxSlip: index > 85 ? 1.4 : 0.45
      })
    );
  }

  const summary = createTelemetrySummary(samples, {
    startedAt: "2026-07-08T00:00:00.000Z",
    endedAt: "2026-07-08T00:01:00.000Z"
  });

  assert.equal(summary.sampleCount, 100);
  assert.equal(summary.durationMs, 60000);
  assert.ok(summary.findings.some((finding) => finding.code === "understeer-mid-corner"));
  assert.ok(summary.findings.some((finding) => finding.code === "gear-too-short"));
  assert.ok(summary.findings.some((finding) => finding.code === "brake-lockup"));
  assert.ok(summary.findings.every((finding) => Array.isArray(finding.evidence)));
  assert.equal(summary.replay.sourceSampleCount, 100);
  assert.equal(summary.replay.channels.wheelSlip, true);
});

test("does not report high confidence when a long recording barely moves", () => {
  const samples = Array.from({ length: 1000 }, (_value, index) => sample({
    receivedAt: new Date(Date.parse("2026-07-08T00:00:00.000Z") + index * 600).toISOString(),
    speedKph: index < 5 ? 20 : 0,
    throttlePct: 0,
    brakePct: 0,
    steerPct: 0,
    rpmPct: 20,
    frontSlip: 0,
    rearSlip: 0
  }));
  const summary = createTelemetrySummary(samples, {
    startedAt: "2026-07-08T00:00:00.000Z",
    endedAt: "2026-07-08T00:10:00.000Z"
  });

  assert.equal(summary.quality.analysisStatus, "insufficient-data");
  assert.equal(summary.quality.confidenceScore <= 25, true);
  assert.equal(summary.findings.length, 0);
});

test("computes large telemetry stats without exhausting the call stack", () => {
  const values = Array.from({ length: 200000 }, (_value, index) => index % 101);
  const result = stats(values);

  assert.equal(result.min, 0);
  assert.equal(result.max, 100);
  assert.equal(Number.isFinite(result.average), true);
});

function sample(values) {
  return {
    receivedAt: values.receivedAt ?? "2026-07-08T00:00:00.000Z",
    motion: { speedKph: values.speedKph },
    engine: { rpm: 6000, rpmPct: values.rpmPct },
    inputs: {
      throttlePct: values.throttlePct,
      brakePct: values.brakePct,
      steerPct: values.steerPct,
      gear: 3
    },
    wheels: {
      frontLeft: { combinedSlip: values.frontSlip, tireTempC: 82 },
      frontRight: { combinedSlip: values.frontSlip, tireTempC: 82 },
      rearLeft: { combinedSlip: values.rearSlip, tireTempC: 76 },
      rearRight: { combinedSlip: values.maxSlip ?? values.rearSlip, tireTempC: 76 }
    }
  };
}
