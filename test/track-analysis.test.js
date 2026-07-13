"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { analyzeTrack, radiusType } = require("../src/main/telemetry/track-analysis");

test("classifies geometric radius thresholds", () => {
  assert.equal(radiusType(400), "straight");
  assert.equal(radiusType(200), "large");
  assert.equal(radiusType(100), "medium");
  assert.equal(radiusType(45), "small");
});

test("uses route distance for straight and corner proportions", () => {
  const straight = lineFrames(0, 600, 10);
  const curve = arcFrames({
    startIndex: straight.length,
    centerX: 600,
    centerZ: 50,
    radiusM: 50,
    startAngle: -Math.PI / 2,
    endAngle: Math.PI / 2,
    points: 80
  });
  const frames = [...straight, ...curve];
  const analysis = analyzeTrack(frames, [lap(0, frames.length - 1, "Lap 1")]);

  assert.equal(analysis.status, "ready");
  assert.equal(analysis.scope.label, "Lap 1");
  assert.equal(analysis.straight.ratio > 0.6 && analysis.straight.ratio < 0.9, true);
  assert.equal(analysis.corners.ratio > 0.1 && analysis.corners.ratio < 0.4, true);
  assert.equal(analysis.corners.types.small.count >= 1, true);
  assert.equal(analysis.corners.dominantType, "small");
});

test("selects a complete representative lap instead of counting every lap", () => {
  const shortLap = lineFrames(0, 350, 10);
  const completeLap = arcFrames({
    startIndex: shortLap.length,
    centerX: 1000,
    centerZ: 1000,
    radiusM: 100,
    startAngle: 0,
    endAngle: Math.PI * 2,
    points: 180
  });
  const frames = [...shortLap, ...completeLap];
  const analysis = analyzeTrack(frames, [
    lap(0, shortLap.length - 1, "Lap 1"),
    lap(shortLap.length, frames.length - 1, "Lap 2")
  ]);

  assert.equal(analysis.status, "ready");
  assert.equal(analysis.scope.label, "Lap 2");
  assert.equal(analysis.corners.dominantType, "medium");
  assert.equal(analysis.analyzedDistanceM > 550 && analysis.analyzedDistanceM < 700, true);
});

test("reports insufficient data for short or disconnected movement", () => {
  const analysis = analyzeTrack(lineFrames(0, 120, 10));
  assert.equal(analysis.status, "insufficient");
  assert.match(analysis.reason, /250/);
});

function lineFrames(startX, endX, step) {
  const frames = [];
  for (let x = startX; x <= endX; x += step) {
    frames.push(frame(frames.length, x, 0));
  }
  return frames;
}

function arcFrames({ startIndex, centerX, centerZ, radiusM, startAngle, endAngle, points }) {
  return Array.from({ length: points }, (_, offset) => {
    const angle = startAngle + ((endAngle - startAngle) * offset) / (points - 1);
    return frame(
      startIndex + offset,
      centerX + Math.cos(angle) * radiusM,
      centerZ + Math.sin(angle) * radiusM
    );
  });
}

function frame(index, x, z) {
  return {
    elapsedMs: index * 500,
    position: { x, y: 0, z },
    motion: { speedKph: 90 }
  };
}

function lap(startFrame, endFrame, label) {
  return { startFrame, endFrame, label };
}
