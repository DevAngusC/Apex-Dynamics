"use strict";

const { createReplayModel } = require("./replay-model");

const WHEEL_GROUPS = {
  front: ["frontLeft", "frontRight"],
  rear: ["rearLeft", "rearRight"],
  all: ["frontLeft", "frontRight", "rearLeft", "rearRight"]
};

const FINDING_DETAILS = {
  understeer: {
    code: "understeer-mid-corner",
    title: "彎中轉向不足",
    detail: "有效彎道事件中，前輪滑移持續高於後輪。",
    suggestedArea: "前防傾桿、前輪外傾角、前差速器或前輪胎壓"
  },
  powerOversteer: {
    code: "power-oversteer-exit",
    title: "出彎動力過度轉向",
    detail: "高油門出彎事件中，後輪滑移持續高於前輪。",
    suggestedArea: "後防傾桿、後差速器加速鎖定或油門控制"
  },
  brakeLockup: {
    code: "brake-lockup",
    title: "重煞車輪胎滑移過高",
    detail: "有效重煞車事件中，輪胎滑移超過建議範圍。",
    suggestedArea: "煞車壓力、煞車平衡或輪胎抓地"
  },
  redline: {
    code: "gear-too-short",
    title: "加速時頻繁碰到紅線",
    detail: "高負載加速事件中，引擎長時間接近轉速上限。",
    suggestedArea: "終傳比或對應檔位齒比"
  },
  lowRpmExit: {
    code: "gear-too-long",
    title: "出彎轉速偏低",
    detail: "高油門加速事件中，引擎經常落在有效動力帶下方。",
    suggestedArea: "終傳比或低中檔齒比"
  }
};

class TelemetrySummaryAccumulator {
  constructor(metadata = {}, options = {}) {
    this.metadata = metadata;
    this.sourceSampleCount = options.sourceSampleCount ?? 0;
    this.maxFrames = options.maxFrames ?? 7200;
    this.stride = this.sourceSampleCount > this.maxFrames ? Math.ceil(this.sourceSampleCount / this.maxFrames) : 1;
    this.sampleCount = 0;
    this.sampledSamples = [];
    this.sampledIndexes = [];
    this.lastSample = null;
    this.firstReceivedAt = null;
    this.lastReceivedAt = null;
    this.previousTime = null;
    this.movingDurationMs = 0;
    this.validPositionSamples = 0;
    this.gapCount = 0;
    this.gapDurationMs = 0;
    this.raceTimeStart = null;
    this.raceTimeEnd = null;
    this.statsAccumulators = {
      speedKph: createStatsAccumulator(),
      rpm: createStatsAccumulator(),
      throttlePct: createStatsAccumulator(),
      brakePct: createStatsAccumulator(),
      absoluteSteerPct: createStatsAccumulator(),
      frontTireTempC: createStatsAccumulator(),
      rearTireTempC: createStatsAccumulator()
    };
    this.counters = createCounterMap();
    this.eligibleSamples = createCounterMap();
    this.eventCounts = createCounterMap();
    this.eventEvidence = Object.fromEntries(Object.keys(this.counters).map((key) => [key, []]));
    this.eventStates = Object.fromEntries(
      Object.keys(this.counters).map((key) => [key, { active: false, lastTime: null, evidence: null }])
    );
  }

  add(sample) {
    if (!sample) {
      return;
    }

    const sourceIndex = this.sampleCount;
    this.sampleCount += 1;
    this.lastSample = sample;
    if (sourceIndex % this.stride === 0) {
      this.sampledSamples.push(sample);
      this.sampledIndexes.push(sourceIndex);
    }

    const receivedAt = sample.receivedAt ?? null;
    const sampleTime = Date.parse(receivedAt ?? "");
    if (!this.firstReceivedAt && receivedAt) {
      this.firstReceivedAt = receivedAt;
    }
    if (receivedAt) {
      this.lastReceivedAt = receivedAt;
    }

    const speedKph = finiteNumber(sample.motion?.speedKph) ?? 0;
    if (Number.isFinite(sampleTime) && Number.isFinite(this.previousTime)) {
      const deltaMs = Math.max(0, sampleTime - this.previousTime);
      if (deltaMs > 250) {
        this.gapCount += 1;
        this.gapDurationMs += deltaMs - 250;
      }
      if (speedKph > 5) {
        this.movingDurationMs += Math.min(deltaMs, 250);
      }
    }
    if (Number.isFinite(sampleTime)) {
      this.previousTime = sampleTime;
    }

    if (hasPosition(sample.motion?.position)) {
      this.validPositionSamples += 1;
    }

    const raceTime = finiteNumber(sample.dash?.currentRaceTimeSeconds);
    if (raceTime !== null) {
      this.raceTimeStart ??= raceTime;
      this.raceTimeEnd = raceTime;
    }

    addStatsValue(this.statsAccumulators.speedKph, sample.motion?.speedKph);
    addStatsValue(this.statsAccumulators.rpm, sample.engine?.rpm);
    addStatsValue(this.statsAccumulators.throttlePct, sample.inputs?.throttlePct);
    addStatsValue(this.statsAccumulators.brakePct, sample.inputs?.brakePct);
    addStatsValue(this.statsAccumulators.absoluteSteerPct, Math.abs(sample.inputs?.steerPct ?? 0));
    addWheelStats(this.statsAccumulators.frontTireTempC, sample, WHEEL_GROUPS.front, "tireTempC");
    addWheelStats(this.statsAccumulators.rearTireTempC, sample, WHEEL_GROUPS.rear, "tireTempC");

    const context = sampleContext(sample);
    this.evaluateRule("understeer", context.understeerEligible, context.understeerTriggered, sampleTime, sourceIndex);
    this.evaluateRule(
      "powerOversteer",
      context.powerOversteerEligible,
      context.powerOversteerTriggered,
      sampleTime,
      sourceIndex
    );
    this.evaluateRule("brakeLockup", context.brakeEligible, context.brakeTriggered, sampleTime, sourceIndex);
    this.evaluateRule("redline", context.redlineEligible, context.redlineTriggered, sampleTime, sourceIndex);
    this.evaluateRule("lowRpmExit", context.lowRpmEligible, context.lowRpmTriggered, sampleTime, sourceIndex);
  }

  evaluateRule(key, eligible, triggered, sampleTime, sourceIndex) {
    const state = this.eventStates[key];
    if (!eligible) {
      state.active = false;
      state.lastTime = null;
      return;
    }

    this.eligibleSamples[key] += 1;
    if (!triggered) {
      state.active = false;
      state.lastTime = null;
      return;
    }

    this.counters[key] += 1;
    const eventTime = Number.isFinite(sampleTime) ? sampleTime : sourceIndex * 10;
    if (!state.active || state.lastTime === null || eventTime - state.lastTime > 300) {
      this.eventCounts[key] += 1;
      state.evidence = null;
      if (this.eventEvidence[key].length < 100) {
        state.evidence = {
          startSourceIndex: sourceIndex,
          endSourceIndex: sourceIndex,
          startedAt: Number.isFinite(sampleTime) ? new Date(sampleTime).toISOString() : null,
          endedAt: Number.isFinite(sampleTime) ? new Date(sampleTime).toISOString() : null
        };
        this.eventEvidence[key].push(state.evidence);
      }
    } else if (state.evidence) {
      state.evidence.endSourceIndex = sourceIndex;
      state.evidence.endedAt = Number.isFinite(sampleTime) ? new Date(sampleTime).toISOString() : state.evidence.endedAt;
    }
    state.active = true;
    state.lastTime = eventTime;
  }

  finish() {
    if (this.lastSample && this.sampledIndexes.at(-1) !== this.sampleCount - 1) {
      this.sampledSamples.push(this.lastSample);
      this.sampledIndexes.push(this.sampleCount - 1);
    }

    const startedAt = this.metadata.startedAt ?? this.firstReceivedAt;
    const endedAt = this.metadata.endedAt ?? this.lastReceivedAt;
    const durationMs = durationBetween(startedAt, endedAt);
    const quality = this.createQuality(durationMs);
    const findings = quality.analysisStatus === "ready" ? this.createFindings() : [];
    const frontTempStats = finishStats(this.statsAccumulators.frontTireTempC);
    const rearTempStats = finishStats(this.statsAccumulators.rearTireTempC);
    if (quality.analysisStatus === "ready") {
      addTemperatureFinding(findings, frontTempStats, rearTempStats);
    }

    return {
      schema: "fh6-tune-helper.telemetry.summary.v4",
      createdAt: new Date().toISOString(),
      metadata: this.metadata,
      sampleCount: this.sampleCount,
      startedAt,
      endedAt,
      durationMs,
      quality,
      stats: {
        speedKph: finishStats(this.statsAccumulators.speedKph),
        rpm: finishStats(this.statsAccumulators.rpm),
        throttlePct: finishStats(this.statsAccumulators.throttlePct),
        brakePct: finishStats(this.statsAccumulators.brakePct),
        absoluteSteerPct: finishStats(this.statsAccumulators.absoluteSteerPct),
        frontTireTempC: frontTempStats,
        rearTireTempC: rearTempStats
      },
      counters: this.counters,
      eligibleSamples: this.eligibleSamples,
      eventCounts: this.eventCounts,
      findings,
      replay: createReplayModel(this.sampledSamples, {
        preSampled: true,
        sourceSampleCount: this.sampleCount,
        sourceIndexes: this.sampledIndexes,
        stride: this.stride,
        maxFrames: this.maxFrames
      })
    };
  }

  createFindings() {
    const findings = [];
    for (const key of Object.keys(FINDING_DETAILS)) {
      const count = this.counters[key];
      const eligible = this.eligibleSamples[key];
      const ratio = eligible > 0 ? count / eligible : 0;
      if (count === 0 || ratio < 0.02) {
        continue;
      }
      findings.push({
        ...FINDING_DETAILS[key],
        severity: ratio >= 0.35 || this.eventCounts[key] >= 4 ? "warn" : "info",
        sampleRatio: Number(ratio.toFixed(4)),
        sampleCount: count,
        eligibleSampleCount: eligible,
        eventCount: this.eventCounts[key],
        evidence: this.eventEvidence[key]
      });
    }
    return findings;
  }

  createQuality(durationMs) {
    const duration = finiteNumber(durationMs) ?? 0;
    const sampleRateHz = duration > 0 ? this.sampleCount / (duration / 1000) : 0;
    const positionCoverage = this.sampleCount > 0 ? this.validPositionSamples / this.sampleCount : 0;
    const gapRatio = duration > 0 ? Math.min(1, this.gapDurationMs / duration) : 0;
    const movingRatio = duration > 0 ? Math.min(1, this.movingDurationMs / duration) : 0;
    const raceProgressSeconds =
      this.raceTimeStart !== null && this.raceTimeEnd !== null
        ? Math.max(0, this.raceTimeEnd - this.raceTimeStart)
        : null;
    const eligibleTotal = Object.values(this.eligibleSamples).reduce((sum, value) => sum + value, 0);
    const hasRaceProgress = (raceProgressSeconds ?? 0) >= 3;
    const hasUsableMovement = this.movingDurationMs >= 3000 && movingRatio >= 0.05;
    const validSession = duration >= 3000 && (hasRaceProgress || hasUsableMovement);
    const sufficientForAnalysis =
      duration >= 5000 &&
      this.sampleCount >= 100 &&
      eligibleTotal >= 20 &&
      (hasRaceProgress || (this.movingDurationMs >= 10000 && movingRatio >= 0.2));

    let score = duration >= 60000 ? 30 : duration >= 20000 ? 22 : duration >= 5000 ? 12 : 0;
    score += sampleRateHz >= 20 ? 20 : sampleRateHz >= 5 ? 12 : 0;
    score += this.movingDurationMs >= 30000 ? 25 : this.movingDurationMs >= 10000 ? 18 : this.movingDurationMs >= 3000 ? 10 : 0;
    score += positionCoverage >= 0.9 ? 15 : positionCoverage >= 0.5 ? 8 : 0;
    score += gapRatio < 0.02 ? 10 : gapRatio < 0.1 ? 5 : 0;
    score = Math.min(100, score);
    if (!validSession) score = Math.min(score, 25);
    else if (!sufficientForAnalysis) score = Math.min(score, 44);
    else if (movingRatio < 0.25 && !hasRaceProgress) score = Math.min(score, 64);

    return {
      validSession,
      analysisStatus: sufficientForAnalysis ? "ready" : "insufficient-data",
      confidence: score >= 75 ? "high" : score >= 45 ? "medium" : "low",
      confidenceScore: score,
      durationMs: duration,
      movingDurationMs: Math.round(this.movingDurationMs),
      movingRatio: Number(movingRatio.toFixed(4)),
      sampleRateHz: Number(sampleRateHz.toFixed(1)),
      positionCoverage: Number(positionCoverage.toFixed(4)),
      gapCount: this.gapCount,
      gapRatio: Number(gapRatio.toFixed(4)),
      raceProgressSeconds,
      eligibleEventSamples: eligibleTotal,
      reasons: qualityReasons({
        duration,
        movingDurationMs: this.movingDurationMs,
        movingRatio,
        sampleCount: this.sampleCount,
        eligibleTotal,
        raceProgressSeconds
      })
    };
  }
}

function createTelemetrySummary(samples, metadata = {}, options = {}) {
  const validSamples = Array.isArray(samples) ? samples.filter(Boolean) : [];
  const accumulator = new TelemetrySummaryAccumulator(metadata, {
    ...options,
    sourceSampleCount: validSamples.length
  });
  for (const sample of validSamples) {
    accumulator.add(sample);
  }
  return accumulator.finish();
}

function sampleContext(sample) {
  const speedKph = finiteNumber(sample.motion?.speedKph) ?? 0;
  const throttle = finiteNumber(sample.inputs?.throttlePct) ?? 0;
  const brake = finiteNumber(sample.inputs?.brakePct) ?? 0;
  const steer = Math.abs(finiteNumber(sample.inputs?.steerPct) ?? 0);
  const lateralG = Math.abs(finiteNumber(sample.motion?.accelerationG?.x) ?? 0);
  const rpmPct = finiteNumber(sample.engine?.rpmPct);
  const frontSlip = averageWheelValue(sample, WHEEL_GROUPS.front, "combinedSlip");
  const rearSlip = averageWheelValue(sample, WHEEL_GROUPS.rear, "combinedSlip");
  const maxSlip = maxWheelValue(sample, WHEEL_GROUPS.all, "combinedSlip");
  const turnEvidence = lateralG > 0.2 || steer > 35;

  return {
    understeerEligible: speedKph > 35 && steer > 25 && turnEvidence && frontSlip !== null && rearSlip !== null,
    understeerTriggered: frontSlip !== null && rearSlip !== null && frontSlip > rearSlip + 0.15,
    powerOversteerEligible: speedKph > 35 && throttle > 65 && frontSlip !== null && rearSlip !== null,
    powerOversteerTriggered: rearSlip !== null && frontSlip !== null && rearSlip > frontSlip + 0.2,
    brakeEligible: speedKph > 45 && brake > 70 && maxSlip !== null,
    brakeTriggered: maxSlip !== null && maxSlip > 1.15,
    redlineEligible: throttle > 70 && rpmPct !== null,
    redlineTriggered: rpmPct !== null && rpmPct > 97,
    lowRpmEligible: speedKph > 30 && throttle > 70 && rpmPct !== null,
    lowRpmTriggered: rpmPct !== null && rpmPct < 45
  };
}

function qualityReasons({ duration, movingDurationMs, movingRatio, sampleCount, eligibleTotal, raceProgressSeconds }) {
  const reasons = [];
  if (duration < 5000) {
    reasons.push("有效錄製時間不足 5 秒");
  }
  if (sampleCount < 100) {
    reasons.push("有效樣本少於 100 筆");
  }
  if (movingDurationMs < 3000 && eligibleTotal < 20) {
    reasons.push("有效行駛或調校事件不足");
  }
  if (movingRatio < 0.2 && (raceProgressSeconds ?? 0) < 3) {
    reasons.push("有效行駛時間占比低於 20%");
  }
  if (eligibleTotal < 20) {
    reasons.push("可供判讀的事件樣本不足 20 筆");
  }
  return reasons;
}

function addTemperatureFinding(findings, frontTempStats, rearTempStats) {
  const delta = nullableDelta(frontTempStats.average, rearTempStats.average);
  if (delta === null || Math.abs(delta) <= 12) {
    return;
  }
  findings.push({
    code: delta > 0 ? "front-tires-hotter" : "rear-tires-hotter",
    severity: "info",
    title: delta > 0 ? "前輪胎溫偏高" : "後輪胎溫偏高",
    detail: "前後輪平均胎面溫度差超過 12°C。",
    suggestedArea: "胎壓、防傾桿、外傾角或差速器",
    sampleRatio: null,
    eventCount: null
  });
}

function createCounterMap() {
  return {
    understeer: 0,
    powerOversteer: 0,
    brakeLockup: 0,
    redline: 0,
    lowRpmExit: 0
  };
}

function stats(values) {
  const accumulator = createStatsAccumulator();
  for (const value of values) {
    addStatsValue(accumulator, value);
  }
  return finishStats(accumulator);
}

function wheelStats(samples, wheelKeys, field) {
  const accumulator = createStatsAccumulator();
  for (const sample of samples) {
    addWheelStats(accumulator, sample, wheelKeys, field);
  }
  return finishStats(accumulator);
}

function sampleStats(samples, selector) {
  const accumulator = createStatsAccumulator();
  for (const sample of samples) {
    addStatsValue(accumulator, selector(sample));
  }
  return finishStats(accumulator);
}

function createStatsAccumulator() {
  return { count: 0, total: 0, min: Infinity, max: -Infinity };
}

function addStatsValue(accumulator, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return;
  }
  accumulator.count += 1;
  accumulator.total += value;
  accumulator.min = Math.min(accumulator.min, value);
  accumulator.max = Math.max(accumulator.max, value);
}

function addWheelStats(accumulator, sample, wheelKeys, field) {
  for (const key of wheelKeys) {
    addStatsValue(accumulator, sample.wheels?.[key]?.[field]);
  }
}

function finishStats(accumulator) {
  if (accumulator.count === 0) {
    return { min: null, max: null, average: null };
  }
  return {
    min: accumulator.min,
    max: accumulator.max,
    average: accumulator.total / accumulator.count
  };
}

function averageWheelValue(sample, wheelKeys, field) {
  let total = 0;
  let count = 0;
  for (const key of wheelKeys) {
    const value = finiteNumber(sample.wheels?.[key]?.[field]);
    if (value !== null) {
      total += value;
      count += 1;
    }
  }
  return count > 0 ? total / count : null;
}

function maxWheelValue(sample, wheelKeys, field) {
  let maximum = -Infinity;
  for (const key of wheelKeys) {
    const value = finiteNumber(sample.wheels?.[key]?.[field]);
    if (value !== null) {
      maximum = Math.max(maximum, value);
    }
  }
  return maximum === -Infinity ? null : maximum;
}

function nullableDelta(left, right) {
  return typeof left === "number" && typeof right === "number" ? left - right : null;
}

function durationBetween(startedAt, endedAt) {
  if (!startedAt || !endedAt) {
    return null;
  }
  const start = new Date(startedAt).getTime();
  const end = new Date(endedAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return null;
  }
  return Math.max(0, end - start);
}

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function hasPosition(position) {
  return finiteNumber(position?.x) !== null && finiteNumber(position?.z) !== null;
}

module.exports = {
  averageWheelValue,
  createTelemetrySummary,
  sampleStats,
  stats,
  TelemetrySummaryAccumulator,
  wheelStats
};
