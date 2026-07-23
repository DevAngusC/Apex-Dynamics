"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createTelemetrySummary, stats } = require("../src/main/telemetry/rules-engine");

test("creates rule findings for repeated understeer and gearing patterns", () => {
  const samples = [];

  for (let index = 0; index < 600; index += 1) {
    const understeerEvent = [20, 80, 140].some((start) => index >= start && index < start + 10);
    const redlineEvent = [220, 280, 340].some((start) => index >= start && index < start + 10);
    const brakeEvent = [400, 460, 520].some((start) => index >= start && index < start + 10);
    samples.push(
      sample({
        receivedAt: new Date(Date.parse("2026-07-08T00:00:00.000Z") + index * 100).toISOString(),
        speedKph: 95,
        throttlePct: understeerEvent ? 50 : 80,
        brakePct: brakeEvent ? 80 : 0,
        steerPct: understeerEvent ? 55 : 8,
        rpmPct: redlineEvent ? 99 : 72,
        frontSlip: understeerEvent ? 0.65 : 0.25,
        rearSlip: understeerEvent ? 0.25 : 0.35,
        maxSlip: brakeEvent ? 1.4 : 0.45,
        lapNumber: Math.floor(index / 200) + 1
      })
    );
  }

  const summary = createTelemetrySummary(samples, {
    startedAt: "2026-07-08T00:00:00.000Z",
    endedAt: "2026-07-08T00:01:00.000Z"
  });

  assert.equal(summary.sampleCount, 600);
  assert.equal(summary.durationMs, 60000);
  assert.ok(summary.findings.some((finding) => finding.code === "understeer-mid-corner"));
  assert.ok(summary.findings.some((finding) => finding.code === "gear-too-short"));
  assert.ok(summary.findings.some((finding) => finding.code === "brake-lockup"));
  assert.ok(summary.findings.every((finding) => Array.isArray(finding.evidence)));
  assert.ok(summary.findings.every((finding) => finding.evidenceSummary));
  assert.ok(summary.findings.every((finding) => finding.recommendation?.status === "observation-only"));
  assert.equal(summary.replay.sourceSampleCount, 600);
  assert.equal(summary.replay.channels.wheelSlip, true);
});

test("only emits a numeric suggestion when the captured vehicle and tune revision are verifiable", () => {
  const samples = Array.from({ length: 600 }, (_value, index) => {
    const entryEvent = [40, 240, 440].some((start) => index >= start && index < start + 15);
    return sample({
      receivedAt: new Date(Date.parse("2026-07-08T00:00:00.000Z") + index * 100).toISOString(),
      speedKph: 105,
      throttlePct: entryEvent ? 10 : 80,
      brakePct: entryEvent ? 35 : 0,
      steerPct: entryEvent ? 58 : 8,
      rpmPct: 70,
      frontSlip: entryEvent ? 0.72 : 0.28,
      rearSlip: entryEvent ? 0.3 : 0.3,
      lapNumber: Math.floor(index / 200) + 1
    });
  });
  const summary = createTelemetrySummary(samples, {
    startedAt: "2026-07-08T00:00:00.000Z",
    endedAt: "2026-07-08T00:01:00.000Z",
    vehicleContext: { linkStatus: "manual-exact" },
    tuningContext: {
      linkOrigin: "manual-pre-race",
      appliedAtCapture: true,
      snapshot: {
        appliedTuneRevision: {
          revisionId: "tune-1",
          gameValues: { diffFrontDecel: 28, diffRearDecel: 18, toeFront: 0 }
        }
      }
    }
  });
  const finding = summary.findings.find((item) => item.code === "understeer-entry");

  assert.ok(finding);
  assert.equal(finding.dominantPhase, "entry");
  assert.equal(finding.recommendation.status, "ready");
  assert.deepEqual(finding.recommendation.changes[0], {
    key: "diffFrontDecel",
    label: "前差速器減速",
    unit: "%",
    current: 28,
    suggested: 25
  });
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
    dash: { lapNumber: values.lapNumber },
    wheels: {
      frontLeft: { combinedSlip: values.frontSlip, tireTempC: 82 },
      frontRight: { combinedSlip: values.frontSlip, tireTempC: 82 },
      rearLeft: { combinedSlip: values.rearSlip, tireTempC: 76 },
      rearRight: { combinedSlip: values.maxSlip ?? values.rearSlip, tireTempC: 76 }
    }
  };
}
