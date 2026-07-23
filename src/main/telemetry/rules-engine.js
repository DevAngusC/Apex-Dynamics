"use strict";

const { createReplayModel } = require("./replay-model");

const WHEEL_GROUPS = {
  front: ["frontLeft", "frontRight"],
  rear: ["rearLeft", "rearRight"],
  all: ["frontLeft", "frontRight", "rearLeft", "rearRight"]
};

const FINDING_DETAILS = {
  understeer: {
    code: "understeer",
    observation: "前輪綜合滑移持續高於後輪"
  },
  powerOversteer: {
    code: "power-oversteer-exit",
    observation: "高油門時後輪綜合滑移持續高於前輪"
  },
  brakeLockup: {
    code: "brake-lockup",
    observation: "重煞車時至少一輪綜合滑移超過門檻"
  },
  redline: {
    code: "gear-too-short",
    observation: "高負載加速時轉速持續接近紅線"
  },
  lowRpmExit: {
    code: "gear-too-long",
    observation: "高油門加速時轉速持續低於有效動力帶"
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
    this.evaluateRule("understeer", context.understeerEligible, context.understeerTriggered, sampleTime, sourceIndex, context);
    this.evaluateRule(
      "powerOversteer",
      context.powerOversteerEligible,
      context.powerOversteerTriggered,
      sampleTime,
      sourceIndex,
      context
    );
    this.evaluateRule("brakeLockup", context.brakeEligible, context.brakeTriggered, sampleTime, sourceIndex, context);
    this.evaluateRule("redline", context.redlineEligible, context.redlineTriggered, sampleTime, sourceIndex, context);
    this.evaluateRule("lowRpmExit", context.lowRpmEligible, context.lowRpmTriggered, sampleTime, sourceIndex, context);
  }

  evaluateRule(key, eligible, triggered, sampleTime, sourceIndex, context) {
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
          endedAt: Number.isFinite(sampleTime) ? new Date(sampleTime).toISOString() : null,
          sampleCount: 0,
          phase: context.phase,
          phaseCounts: {},
          laps: [],
          metrics: {}
        };
        updateEventEvidence(state.evidence, context);
        this.eventEvidence[key].push(state.evidence);
      }
    } else if (state.evidence) {
      state.evidence.endSourceIndex = sourceIndex;
      state.evidence.endedAt = Number.isFinite(sampleTime) ? new Date(sampleTime).toISOString() : state.evidence.endedAt;
      updateEventEvidence(state.evidence, context);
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
    const findings = quality.analysisStatus === "ready" ? this.createFindings(quality) : [];
    const frontTempStats = finishStats(this.statsAccumulators.frontTireTempC);
    const rearTempStats = finishStats(this.statsAccumulators.rearTireTempC);
    if (quality.analysisStatus === "ready") {
      addTemperatureFinding(findings, frontTempStats, rearTempStats);
    }

    return {
      schema: "fh6-tune-helper.telemetry.summary.v5",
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

  createFindings(quality) {
    const findings = [];
    for (const key of Object.keys(FINDING_DETAILS)) {
      const count = this.counters[key];
      const eligible = this.eligibleSamples[key];
      const ratio = eligible > 0 ? count / eligible : 0;
      const evidence = this.eventEvidence[key].filter((event) => event.sampleCount >= 2);
      const eventCount = evidence.length;
      if (count < 6 || eventCount < 2 || ratio < 0.05) {
        continue;
      }
      findings.push(buildFinding({
        key,
        base: FINDING_DETAILS[key],
        metadata: this.metadata,
        quality,
        ratio,
        sampleCount: count,
        eligibleSampleCount: eligible,
        eventCount,
        evidence,
        severity: ratio >= 0.35 || eventCount >= 4 ? "warn" : "info",
      }));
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
    const hasRaceProgress = (raceProgressSeconds ?? 0) >= 10;
    const hasUsableMovement = this.movingDurationMs >= 3000 && movingRatio >= 0.05;
    const validSession = duration >= 3000 && (hasRaceProgress || hasUsableMovement);
    const sufficientForAnalysis =
      duration >= 15000 &&
      this.sampleCount >= 300 &&
      sampleRateHz >= 8 &&
      eligibleTotal >= 80 &&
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
  const phase = brake > 15 || (throttle < 20 && steer > 25)
    ? "entry"
    : throttle >= 60 ? "exit" : "mid";

  return {
    phase,
    speedKph,
    throttlePct: throttle,
    brakePct: brake,
    steerPct: steer,
    lateralG,
    rpmPct,
    gear: finiteNumber(sample.inputs?.gear),
    lapNumber: finiteNumber(sample.dash?.lapNumber),
    frontSlip,
    rearSlip,
    maxSlip,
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

function updateEventEvidence(evidence, context) {
  const nextCount = evidence.sampleCount + 1;
  evidence.sampleCount = nextCount;
  evidence.phaseCounts[context.phase] = (evidence.phaseCounts[context.phase] ?? 0) + 1;
  evidence.phase = dominantKey(evidence.phaseCounts) ?? context.phase;
  if (Number.isFinite(context.lapNumber) && !evidence.laps.includes(context.lapNumber)) {
    evidence.laps.push(context.lapNumber);
  }

  for (const key of ["speedKph", "throttlePct", "brakePct", "steerPct", "lateralG", "rpmPct", "frontSlip", "rearSlip", "maxSlip", "gear"]) {
    const value = finiteNumber(context[key]);
    if (value === null) continue;
    const previous = finiteNumber(evidence.metrics[key]);
    evidence.metrics[key] = previous === null ? value : previous + (value - previous) / nextCount;
  }
  const speed = finiteNumber(context.speedKph);
  if (speed !== null) {
    evidence.speedMinKph = evidence.speedMinKph === undefined ? speed : Math.min(evidence.speedMinKph, speed);
    evidence.speedMaxKph = evidence.speedMaxKph === undefined ? speed : Math.max(evidence.speedMaxKph, speed);
    evidence.speedBand = speedBand(evidence.metrics.speedKph);
  }
}

function buildFinding({ key, base, metadata, quality, ratio, sampleCount, eligibleSampleCount, eventCount, evidence, severity }) {
  const phaseCounts = {};
  const laps = new Set();
  let speedMin = Infinity;
  let speedMax = -Infinity;
  for (const event of evidence) {
    phaseCounts[event.phase] = (phaseCounts[event.phase] ?? 0) + event.sampleCount;
    for (const lap of event.laps ?? []) laps.add(lap);
    if (Number.isFinite(event.speedMinKph)) speedMin = Math.min(speedMin, event.speedMinKph);
    if (Number.isFinite(event.speedMaxKph)) speedMax = Math.max(speedMax, event.speedMaxKph);
  }
  const phase = dominantKey(phaseCounts) ?? defaultFindingPhase(key);
  const narrative = findingNarrative(key, phase);
  const speedText = speedMin === Infinity
    ? "速度帶未知"
    : `${Math.round(speedMin)}–${Math.round(speedMax)} km/h`;
  const lapText = laps.size ? `、涵蓋 ${laps.size} 圈` : "、未取得跨圈標記";
  const ratioPct = Math.round(ratio * 100);
  const confidenceScore = findingConfidenceScore({ quality, ratio, eventCount, lapCount: laps.size });
  const confidence = confidenceScore >= 75 ? "high" : confidenceScore >= 50 ? "medium" : "low";
  const evidenceSummary = `${eventCount} 個獨立事件、${sampleCount}/${eligibleSampleCount} 筆有效樣本（${ratioPct}%）、${phaseLabel(phase)}、${speedText}${lapText}`;
  const recommendation = buildTuneRecommendation(metadata, narrative, confidence);

  return {
    code: key === "understeer" ? `understeer-${phase === "mid" ? "mid-corner" : phase}` : base.code,
    severity,
    title: narrative.title,
    observation: base.observation,
    detail: `觀察：${base.observation}。證據：${evidenceSummary}。`,
    evidenceSummary,
    dominantPhase: phase,
    speedBand: speedText,
    possibleCauses: narrative.possibleCauses,
    suggestedArea: narrative.possibleCauses.join("、"),
    recommendation,
    confidence,
    confidenceScore,
    confidenceReasons: [
      `整場資料品質 ${quality.confidenceScore}/100`,
      `獨立事件 ${eventCount} 個`,
      laps.size >= 2 ? `跨 ${laps.size} 圈重複` : "尚未證明跨圈重複",
    ],
    sampleRatio: Number(ratio.toFixed(4)),
    sampleCount,
    eligibleSampleCount,
    eventCount,
    evidence
  };
}

function findingNarrative(key, phase) {
  if (key === "understeer" && phase === "entry") {
    return {
      title: "入彎轉向不足",
      possibleCauses: ["減速差速鎖定偏高", "煞車平衡限制前軸旋轉", "前束設定偏保守"],
      changes: [
        ["diffFrontDecel", -3],
        ["diffRearDecel", -3],
        ["toeFront", -0.02]
      ]
    };
  }
  if (key === "understeer" && phase === "exit") {
    return {
      title: "出彎轉向不足",
      possibleCauses: ["前差速器加速鎖定偏高", "出彎油門過早", "前軸機械抓地不足"],
      changes: [
        ["diffFrontAccel", -3],
        ["diffCenter", -2],
        ["arbFront", -1]
      ]
    };
  }
  if (key === "understeer") {
    return {
      title: "彎中轉向不足",
      possibleCauses: ["前防傾桿偏硬", "前輪外傾角不足", "高速彎前空力不足"],
      changes: [
        ["arbFront", -1],
        ["camberFront", -0.1],
        ["aeroFront", 1]
      ]
    };
  }
  if (key === "powerOversteer") {
    return {
      title: "出彎動力過度轉向",
      possibleCauses: ["後差速器加速鎖定偏高", "後防傾桿偏硬", "油門開度上升過快"],
      changes: [
        ["diffRearAccel", -3],
        ["arbRear", -1],
        ["aeroRear", 1]
      ]
    };
  }
  if (key === "brakeLockup") {
    return {
      title: "重煞車輪胎滑移過高",
      possibleCauses: ["煞車壓力偏高", "煞車平衡不合", "輪胎抓地或路面狀況"],
      changes: [
        ["brakePressure", -3],
        ["brakeBalance", 1]
      ]
    };
  }
  if (key === "redline") {
    return {
      title: "加速時頻繁碰到紅線",
      possibleCauses: ["終傳比偏短", "對應檔位齒比偏短", "升檔時機過晚"],
      changes: [["finalDrive", -0.05]]
    };
  }
  return {
    title: "出彎轉速偏低",
    possibleCauses: ["終傳比偏長", "低中檔齒比偏長", "升檔後掉出動力帶"],
    changes: [["finalDrive", 0.05]]
  };
}

const RECOMMENDATION_FIELDS = {
  diffFrontDecel: ["前差速器減速", "%", 0, 100, 0],
  diffRearDecel: ["後差速器減速", "%", 0, 100, 0],
  toeFront: ["前輪前束", "°", -0.5, 0.5, 2],
  diffFrontAccel: ["前差速器加速", "%", 0, 100, 0],
  diffCenter: ["中央差速", "%", 0, 100, 0],
  arbFront: ["前防傾桿", "", 1, 65, 1],
  camberFront: ["前輪外傾角", "°", -5, 0, 1],
  aeroFront: ["前空力", "", 0, 1000, 0],
  diffRearAccel: ["後差速器加速", "%", 0, 100, 0],
  arbRear: ["後防傾桿", "", 1, 65, 1],
  aeroRear: ["後空力", "", 0, 1000, 0],
  brakePressure: ["煞車壓力", "%", 50, 200, 0],
  brakeBalance: ["煞車平衡", "%", 0, 100, 0],
  finalDrive: ["終傳比", "", 1, 10, 2]
};

function buildTuneRecommendation(metadata, narrative, confidence) {
  const tuningContext = metadata?.tuningContext ?? null;
  const vehicleContext = metadata?.vehicleContext ?? null;
  const snapshot = tuningContext?.snapshot ?? null;
  const applied = snapshot?.appliedTuneRevision ?? null;
  const capturedBeforeRace = tuningContext?.linkOrigin === "manual-pre-race" && tuningContext?.appliedAtCapture !== false;
  const exactVehicle = vehicleContext?.linkStatus === "manual-exact";
  if (!capturedBeforeRace || !exactVehicle || !applied || confidence === "low") {
    const missing = [];
    if (!exactVehicle) missing.push("錄製時車輛未精確相符");
    if (!capturedBeforeRace || !applied) missing.push("缺少賽前已裝車版本快照");
    if (confidence === "low") missing.push("事件信心仍偏低");
    return {
      status: "observation-only",
      rationale: `${missing.join("；") || "證據不足"}，因此只列可能原因，不產生數值修改。`,
      changes: []
    };
  }

  const values = applied.gameValues ?? applied.values ?? {};
  for (const [key, delta] of narrative.changes) {
    const current = finiteNumber(Number(values[key]));
    const field = RECOMMENDATION_FIELDS[key];
    if (current === null || !field) continue;
    const [label, unit, minimum, maximum, decimals] = field;
    const suggested = roundTo(clamp(current + delta, minimum, maximum), decimals);
    if (suggested === current) continue;
    return {
      status: "ready",
      rationale: "一次只改一項並以相同路線複測，避免同時變更多項而無法歸因。",
      changes: [{ key, label, unit, current: roundTo(current, decimals), suggested }]
    };
  }
  return {
    status: "observation-only",
    rationale: "錄製版本沒有可安全對應的調校欄位，因此只列可能原因。",
    changes: []
  };
}

function findingConfidenceScore({ quality, ratio, eventCount, lapCount }) {
  let score = Math.round((quality?.confidenceScore ?? 0) * 0.55);
  score += Math.min(22, eventCount * 5);
  score += Math.min(16, Math.round(ratio * 32));
  if (lapCount >= 2) score += Math.min(12, lapCount * 3);
  else if (lapCount === 0) score -= 5;
  return clamp(Math.round(score), 0, 100);
}

function dominantKey(counts) {
  return Object.entries(counts).sort((left, right) => right[1] - left[1])[0]?.[0] ?? null;
}

function defaultFindingPhase(key) {
  if (key === "brakeLockup") return "entry";
  if (["powerOversteer", "lowRpmExit"].includes(key)) return "exit";
  return "mid";
}

function phaseLabel(phase) {
  return { entry: "入彎", mid: "彎中", exit: "出彎" }[phase] ?? "階段未知";
}

function speedBand(speedKph) {
  if (!Number.isFinite(speedKph)) return "unknown";
  if (speedKph < 80) return "low";
  if (speedKph < 160) return "medium";
  return "high";
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function roundTo(value, decimals) {
  const multiplier = 10 ** decimals;
  return Math.round(value * multiplier) / multiplier;
}

function qualityReasons({ duration, movingDurationMs, movingRatio, sampleCount, eligibleTotal, raceProgressSeconds }) {
  const reasons = [];
  const sampleRateHz = duration > 0 ? sampleCount / (duration / 1000) : 0;
  if (duration < 15000) {
    reasons.push("有效錄製時間不足 15 秒");
  }
  if (sampleCount < 300) {
    reasons.push("有效樣本少於 300 筆");
  }
  if (sampleRateHz < 8) {
    reasons.push("取樣率低於 8 Hz");
  }
  if (movingDurationMs < 10000 && eligibleTotal < 80) {
    reasons.push("有效行駛或調校事件不足");
  }
  if (movingRatio < 0.2 && (raceProgressSeconds ?? 0) < 10) {
    reasons.push("有效行駛時間占比低於 20%");
  }
  if (eligibleTotal < 80) {
    reasons.push("可供判讀的事件樣本不足 80 筆");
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
    title: delta > 0 ? "前胎平均溫度較高" : "後胎平均溫度較高",
    observation: "前後軸平均胎面溫度差超過 12°C",
    detail: `觀察：前後軸平均胎面溫度相差 ${Math.abs(delta).toFixed(1)}°C。這不是單獨足以修改調校的證據。`,
    evidenceSummary: `前軸 ${frontTempStats.average.toFixed(1)}°C、後軸 ${rearTempStats.average.toFixed(1)}°C`,
    dominantPhase: null,
    confidence: "low",
    confidenceScore: 35,
    confidenceReasons: ["只有整場平均溫度，缺少分彎與內中外胎溫"],
    possibleCauses: ["輪胎負載分配", "空力平衡", "駕駛路線或路面狀況"],
    suggestedArea: "輪胎負載分配、空力平衡或駕駛路線",
    recommendation: {
      status: "observation-only",
      rationale: "FH6 Data Out 不提供內／中／外胎溫，不能只憑軸向平均溫差給數值修改。",
      changes: []
    },
    sampleRatio: null,
    eventCount: null,
    evidence: []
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
