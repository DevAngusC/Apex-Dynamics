"use strict";

const SAMPLE_SPACING_M = 5;
const CURVATURE_WINDOW_M = 20;
const MIN_ANALYSIS_DISTANCE_M = 250;
const CORNER_TYPES = ["large", "medium", "small"];

function analyzeTrack(frames, laps = []) {
  const safeFrames = Array.isArray(frames) ? frames : [];
  const scopes = laps.length
    ? laps.map((lap, lapIndex) => ({
        startFrame: lap.startFrame,
        endFrame: lap.endFrame,
        lapIndex,
        label: lap.label ?? `Lap ${lapIndex + 1}`
      }))
    : [{ startFrame: 0, endFrame: safeFrames.length - 1, lapIndex: null, label: "全場" }];

  const candidates = scopes
    .map((scope) => analyzeScope(safeFrames, scope))
    .filter((analysis) => analysis.analyzedDistanceM >= MIN_ANALYSIS_DISTANCE_M);

  if (!candidates.length) {
    return insufficientAnalysis();
  }

  const longestDistance = Math.max(...candidates.map((candidate) => candidate.analyzedDistanceM));
  const representative = candidates
    .filter((candidate) => candidate.analyzedDistanceM >= longestDistance * 0.85)
    .sort((a, b) => b.coverageRatio - a.coverageRatio || b.analyzedDistanceM - a.analyzedDistanceM)[0];

  return finalizeAnalysis(representative);
}

function analyzeScope(frames, scope) {
  const polylines = extractPolylines(frames, scope.startFrame, scope.endFrame);
  const distances = polylines.map(polylineDistance);
  const totalContinuousDistanceM = sum(distances);
  const longestIndex = distances.indexOf(Math.max(0, ...distances));
  const route = longestIndex >= 0 ? polylines[longestIndex] : [];
  const analyzedDistanceM = longestIndex >= 0 ? distances[longestIndex] : 0;
  const coverageRatio = totalContinuousDistanceM > 0 ? analyzedDistanceM / totalContinuousDistanceM : 0;
  const sampled = resampleRoute(route, SAMPLE_SPACING_M);
  const classified = classifyRoute(sampled);

  return {
    scope,
    analyzedDistanceM,
    coverageRatio,
    sampledPointCount: sampled.length,
    ...summarizeClassifications(classified)
  };
}

function extractPolylines(frames, startFrame, endFrame) {
  const polylines = [];
  let current = [];
  const start = Math.max(0, Number(startFrame) || 0);
  const end = Math.min(frames.length - 1, Number.isFinite(endFrame) ? endFrame : frames.length - 1);

  for (let index = start; index <= end; index += 1) {
    const frame = frames[index];
    if (!hasPosition(frame?.position)) {
      closePolyline(polylines, current);
      current = [];
      continue;
    }

    const point = {
      x: frame.position.x,
      z: frame.position.z,
      elapsedMs: numberOrNull(frame.elapsedMs),
      speedKph: numberOrNull(frame.motion?.speedKph)
    };
    if (current.length && isDiscontinuity(current.at(-1), point)) {
      closePolyline(polylines, current);
      current = [];
    }
    if (!current.length || pointDistance(current.at(-1), point) >= 0.35) {
      current.push(point);
    }
  }
  closePolyline(polylines, current);
  return polylines;
}

function closePolyline(polylines, polyline) {
  if (polyline.length >= 3 && polylineDistance(polyline) >= 20) {
    polylines.push(polyline);
  }
}

function isDiscontinuity(previous, current) {
  const distance = pointDistance(previous, current);
  const elapsedMs = current.elapsedMs - previous.elapsedMs;
  if (Number.isFinite(elapsedMs) && elapsedMs > 3500) return true;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return distance > 500;
  const seconds = elapsedMs / 1000;
  const reportedMps = Math.max(previous.speedKph ?? 0, current.speedKph ?? 0) / 3.6;
  return distance / seconds > Math.max(120, reportedMps * 2.5 + 35);
}

function resampleRoute(points, spacingM) {
  if (points.length < 2) return [];
  const sampled = [{ x: points[0].x, z: points[0].z }];
  let remainder = spacingM;

  for (let index = 1; index < points.length; index += 1) {
    let start = { x: points[index - 1].x, z: points[index - 1].z };
    const end = points[index];
    let segmentDistance = pointDistance(start, end);
    while (segmentDistance >= remainder) {
      const ratio = remainder / segmentDistance;
      start = {
        x: start.x + (end.x - start.x) * ratio,
        z: start.z + (end.z - start.z) * ratio
      };
      sampled.push(start);
      segmentDistance = pointDistance(start, end);
      remainder = spacingM;
    }
    remainder -= segmentDistance;
  }
  return sampled;
}

function classifyRoute(points) {
  const windowPoints = Math.max(2, Math.round(CURVATURE_WINDOW_M / SAMPLE_SPACING_M));
  const rawCurvature = points.map((_, index) => {
    if (index < windowPoints || index + windowPoints >= points.length) return 0;
    const before = points[index - windowPoints];
    const current = points[index];
    const after = points[index + windowPoints];
    const firstHeading = Math.atan2(current.x - before.x, current.z - before.z);
    const secondHeading = Math.atan2(after.x - current.x, after.z - current.z);
    const angle = normalizeAngle(secondHeading - firstHeading);
    const baseline = (pointDistance(before, current) + pointDistance(current, after)) / 2;
    return baseline > 0 ? angle / baseline : 0;
  });

  return rawCurvature.map((_, index) => {
    const from = Math.max(0, index - 2);
    const to = Math.min(rawCurvature.length - 1, index + 2);
    const curvature = Math.abs(sum(rawCurvature.slice(from, to + 1)) / (to - from + 1));
    const radiusM = curvature > 0 ? 1 / curvature : Infinity;
    return { type: radiusType(radiusM), distanceM: SAMPLE_SPACING_M, radiusM };
  });
}

function radiusType(radiusM) {
  if (radiusM >= 285) return "straight";
  if (radiusM >= 130) return "large";
  if (radiusM >= 65) return "medium";
  return "small";
}

function summarizeClassifications(classified) {
  const distanceByType = { straight: 0, large: 0, medium: 0, small: 0 };
  for (const item of classified) distanceByType[item.type] += item.distanceM;

  const cornerCounts = { large: 0, medium: 0, small: 0 };
  const cornerRuns = contiguousCornerRuns(classified);
  for (const run of cornerRuns) {
    const dominant = [...CORNER_TYPES].sort(
      (a, b) => run.distanceByType[b] - run.distanceByType[a]
    )[0];
    if (run.distanceM >= 15) cornerCounts[dominant] += 1;
  }

  return { distanceByType, cornerCounts };
}

function contiguousCornerRuns(classified) {
  const runs = [];
  let active = null;
  let straightGapM = 0;
  for (const item of classified) {
    if (item.type !== "straight") {
      if (!active) {
        active = { distanceM: 0, distanceByType: { large: 0, medium: 0, small: 0 } };
      }
      active.distanceM += item.distanceM + straightGapM;
      active.distanceByType[item.type] += item.distanceM;
      straightGapM = 0;
    } else if (active) {
      straightGapM += item.distanceM;
      if (straightGapM > 15) {
        runs.push(active);
        active = null;
        straightGapM = 0;
      }
    }
  }
  if (active) runs.push(active);
  return runs;
}

function finalizeAnalysis(candidate) {
  const straightDistanceM = candidate.distanceByType.straight;
  const cornerDistanceM = sum(CORNER_TYPES.map((type) => candidate.distanceByType[type]));
  const classifiedDistanceM = straightDistanceM + cornerDistanceM;
  const dominantCornerType = cornerDistanceM > 0
    ? [...CORNER_TYPES].sort((a, b) => {
        return (
          candidate.cornerCounts[b] - candidate.cornerCounts[a] ||
          candidate.distanceByType[b] - candidate.distanceByType[a]
        );
      })[0]
    : null;
  const confidence =
    candidate.coverageRatio >= 0.9 && candidate.analyzedDistanceM >= 1000 && candidate.sampledPointCount >= 150
      ? "high"
      : candidate.coverageRatio >= 0.7 && candidate.analyzedDistanceM >= 500
        ? "medium"
        : "low";

  return {
    status: "ready",
    method: "distance-weighted-curvature-v1",
    scope: {
      lapIndex: candidate.scope.lapIndex,
      label: candidate.scope.label
    },
    analyzedDistanceM: round(candidate.analyzedDistanceM, 1),
    coverageRatio: round(candidate.coverageRatio, 3),
    confidence,
    straight: {
      distanceM: round(straightDistanceM, 1),
      ratio: ratio(straightDistanceM, classifiedDistanceM)
    },
    corners: {
      distanceM: round(cornerDistanceM, 1),
      ratio: ratio(cornerDistanceM, classifiedDistanceM),
      dominantType: dominantCornerType,
      types: Object.fromEntries(
        CORNER_TYPES.map((type) => [
          type,
          {
            count: candidate.cornerCounts[type],
            distanceM: round(candidate.distanceByType[type], 1),
            ratio: ratio(candidate.distanceByType[type], cornerDistanceM)
          }
        ])
      )
    }
  };
}

function insufficientAnalysis() {
  return {
    status: "insufficient",
    method: "distance-weighted-curvature-v1",
    reason: "有效且連續的賽道路徑不足 250 公尺"
  };
}

function hasPosition(position) {
  return Number.isFinite(position?.x) && Number.isFinite(position?.z);
}

function pointDistance(first, second) {
  return Math.hypot(second.x - first.x, second.z - first.z);
}

function polylineDistance(points) {
  let distance = 0;
  for (let index = 1; index < points.length; index += 1) {
    distance += pointDistance(points[index - 1], points[index]);
  }
  return distance;
}

function normalizeAngle(angle) {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function numberOrNull(value) {
  return Number.isFinite(value) ? value : null;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function ratio(value, total) {
  return total > 0 ? round(value / total, 3) : 0;
}

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

module.exports = {
  analyzeTrack,
  radiusType
};
