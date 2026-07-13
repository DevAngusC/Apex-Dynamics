"use strict";

const { EventEmitter } = require("node:events");
const fs = require("node:fs/promises");
const path = require("node:path");
const { SessionRecorder } = require("./session-recorder");
const { UdpTelemetryListener } = require("./udp-listener");
const {
  listSessions,
  loadSession,
  optimizeSessionStorage,
  recoverInterruptedSessions,
  resolveSessionDirectory,
  setSessionArchived,
  updateSessionVehicleLink,
  updateSessionReview,
  updateSessionName
} = require("../storage/session-store");

class TelemetryService extends EventEmitter {
  constructor({
    sessionRoot,
    listener = new UdpTelemetryListener(),
    autoStartDelayMs = 500,
    autoStopDelayMs = 8000,
    autoMergeWindowMs = 20000,
    preRollMs = 2000,
    hideInvalidFragments = true,
    sessionMetadataProvider = null,
    legacySessionRoots = []
  } = {}) {
    super();
    this.sessionRoot = sessionRoot;
    this.listener = listener;
    this.recorder = new SessionRecorder({ sessionRoot });
    this.lastSample = null;
    this.autoRecordEnabled = true;
    this.autoStartDelayMs = autoStartDelayMs;
    this.autoStopDelayMs = autoStopDelayMs;
    this.autoMergeWindowMs = Math.max(autoStopDelayMs, autoMergeWindowMs);
    this.preRollMs = preRollMs;
    this.hideInvalidFragments = hideInvalidFragments;
    this.sessionMetadataProvider = sessionMetadataProvider;
    this.legacySessionRoots = legacySessionRoots.filter(Boolean);
    this.autoStartPromise = null;
    this.autoStopPromise = null;
    this.autoGraceTimer = null;
    this.autoMergeTimer = null;
    this.autoPhase = "idle";
    this.candidateStartedAt = null;
    this.pendingAutoSamples = [];

    this.listener.on("sample", (sample) => {
      this.lastSample = sample;
      this.handleAutoRecordSample(sample);
      this.emit("sample", sample);
    });
    this.listener.on("listening", (status) => this.emit("status", this.getState(status)));
    this.listener.on("stopped", (status) => this.emit("status", this.getState(status)));
    this.listener.on("decode-error", (error) => this.emit("decode-error", error));
    this.listener.on("listener-error", (error) => this.emit("listener-error", error));
  }

  async recoverSessions() {
    return recoverInterruptedSessions(this.sessionRoot);
  }

  async startListener(options = {}) {
    const status = await this.listener.start(options);
    this.setAutoPhase("waiting", false);
    this.emit("status", this.getState(status));
    return this.getState(status);
  }

  async stopListener() {
    this.clearAutoTimers();
    this.resetCandidate();
    if (this.recorder.isRecording) {
      await this.stopSession({ hideInvalid: this.hideInvalidFragments });
    }
    const status = await this.listener.stop();
    this.setAutoPhase("idle", false);
    this.emit("status", this.getState(status));
    return this.getState(status);
  }

  async startSession(metadata = {}) {
    const session = await this.recorder.start(metadata);
    this.emit("session", session);
    this.emit("status", this.getState());
    return session;
  }

  async stopSession(options = {}) {
    this.clearAutoTimers();
    this.resetCandidate();
    const session = await this.recorder.stop(options);
    if (session && !session.metadata?.hidden) {
      this.emit("session", session);
    }
    this.setAutoPhase(this.listener.getStatus().listening ? "waiting" : "idle", false);
    this.emit("status", this.getState());
    return session;
  }

  async setAutoRecordEnabled(enabled) {
    this.autoRecordEnabled = Boolean(enabled);
    this.clearAutoTimers();
    this.resetCandidate();
    if (!this.autoRecordEnabled && this.recorder.isRecording) {
      await this.stopSession({ hideInvalid: this.hideInvalidFragments });
    } else {
      this.setAutoPhase(this.autoRecordEnabled ? (this.listener.getStatus().listening ? "waiting" : "idle") : "off", false);
      this.emit("status", this.getState());
    }
    return this.getState();
  }

  handleAutoRecordSample(sample) {
    if (!this.autoRecordEnabled) {
      return;
    }

    if (sample?.isRaceOn) {
      this.clearAutoTimers();
      if (this.recorder.isRecording) {
        this.recorder.record(sample);
        this.setAutoPhase("recording");
        return;
      }
      this.collectCandidateSample(sample);
      return;
    }

    if (this.autoStartPromise) {
      return;
    }
    this.resetCandidate();
    if (this.recorder.isRecording) {
      this.scheduleAutoStop();
    } else {
      this.setAutoPhase(this.listener.getStatus().listening ? "waiting" : "idle");
    }
  }

  collectCandidateSample(sample) {
    const time = sampleClock(sample);
    if (this.candidateStartedAt === null) {
      this.candidateStartedAt = time;
      this.pendingAutoSamples = [sample];
      this.setAutoPhase("candidate");
    } else {
      this.pendingAutoSamples.push(sample);
      const cutoff = time - this.preRollMs;
      this.pendingAutoSamples = this.pendingAutoSamples.filter((candidate) => sampleClock(candidate) >= cutoff);
    }

    if (time - this.candidateStartedAt >= this.autoStartDelayMs) {
      this.beginAutoSession(sample);
    }
  }

  beginAutoSession(sample) {
    if (this.autoStartPromise || this.recorder.isRecording) {
      return;
    }
    this.setAutoPhase("starting");
    this.autoStartPromise = this.resolveSessionMetadata(sample)
      .then((metadata) => this.startSession({
        ...metadata,
        gameId: sample.gameId ?? "fh6",
        autoRecord: true,
        trigger: "isRaceOn",
        autoStartDelayMs: this.autoStartDelayMs,
        autoStopDelayMs: this.autoStopDelayMs,
        autoMergeWindowMs: this.autoMergeWindowMs
      }))
      .then(() => {
        const samples = this.pendingAutoSamples;
        this.pendingAutoSamples = [];
        this.candidateStartedAt = null;
        for (const pendingSample of samples) {
          this.recorder.record(pendingSample);
        }
        if (!this.lastSample?.isRaceOn) {
          this.scheduleAutoStop();
        } else {
          this.setAutoPhase("recording");
        }
      })
      .catch((error) => {
        this.resetCandidate();
        this.emit("listener-error", error);
      })
      .finally(() => {
        this.autoStartPromise = null;
        this.emit("status", this.getState());
      });
  }

  async resolveSessionMetadata(sample = null) {
    if (typeof this.sessionMetadataProvider !== "function") return {};
    try {
      const metadata = await this.sessionMetadataProvider(sample);
      return metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata : {};
    } catch (error) {
      this.emit("listener-error", error);
      return {};
    }
  }

  async updateSessionVehicleLink(sessionId, payload) {
    return updateSessionVehicleLink(await this.findSessionRoot(sessionId), sessionId, payload);
  }

  scheduleAutoStop() {
    if (this.autoGraceTimer || this.autoMergeTimer || this.autoStopPromise) {
      return;
    }
    this.setAutoPhase("grace");
    this.autoGraceTimer = setTimeout(() => {
      this.autoGraceTimer = null;
      this.setAutoPhase("merging");
      const remainingMs = Math.max(0, this.autoMergeWindowMs - this.autoStopDelayMs);
      if (remainingMs === 0) {
        this.finalizeAutoSession();
        return;
      }
      this.autoMergeTimer = setTimeout(() => {
        this.autoMergeTimer = null;
        this.finalizeAutoSession();
      }, remainingMs);
    }, this.autoStopDelayMs);
  }

  finalizeAutoSession() {
    if (this.autoStopPromise || !this.recorder.isRecording) {
      return;
    }
    this.setAutoPhase("saving");
    this.autoStopPromise = this.stopSession({ hideInvalid: this.hideInvalidFragments })
      .catch((error) => this.emit("listener-error", error))
      .finally(() => {
        this.autoStopPromise = null;
        this.emit("status", this.getState());
      });
  }

  clearAutoTimers() {
    if (this.autoGraceTimer) {
      clearTimeout(this.autoGraceTimer);
      this.autoGraceTimer = null;
    }
    if (this.autoMergeTimer) {
      clearTimeout(this.autoMergeTimer);
      this.autoMergeTimer = null;
    }
  }

  resetCandidate() {
    this.candidateStartedAt = null;
    this.pendingAutoSamples = [];
  }

  setAutoPhase(phase, emit = true) {
    if (this.autoPhase === phase) {
      return;
    }
    this.autoPhase = phase;
    if (emit) {
      this.emit("status", this.getState());
    }
  }

  async listSessions() {
    const roots = [this.sessionRoot, ...this.legacySessionRoots];
    const sessions = [];
    const seen = new Set();
    for (const [index, root] of roots.entries()) {
      try {
        const listed = await listSessions(root);
        for (const session of listed) {
          if (seen.has(session.id)) continue;
          seen.add(session.id);
          sessions.push({ ...session, storageOrigin: index === 0 ? "current" : "legacy" });
        }
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }
    return sessions.sort((left, right) => Date.parse(right.startedAt ?? "") - Date.parse(left.startedAt ?? ""));
  }

  async loadSession(sessionId) {
    return loadSession(await this.findSessionRoot(sessionId), sessionId);
  }

  async updateSessionName(sessionId, name) {
    return updateSessionName(await this.findSessionRoot(sessionId), sessionId, name);
  }

  async updateSessionReview(sessionId, review) {
    return updateSessionReview(await this.findSessionRoot(sessionId), sessionId, review);
  }

  async setSessionArchived(sessionId, archived) {
    return setSessionArchived(await this.findSessionRoot(sessionId), sessionId, archived);
  }

  async optimizeSessionStorage(sessionId) {
    return optimizeSessionStorage(await this.findSessionRoot(sessionId), sessionId);
  }

  async resolveSessionDirectory(sessionId) {
    return resolveSessionDirectory(await this.findSessionRoot(sessionId), sessionId);
  }

  async findSessionRoot(sessionId) {
    for (const root of [this.sessionRoot, ...this.legacySessionRoots]) {
      const directory = resolveSessionDirectory(root, sessionId);
      try {
        await fs.access(path.join(directory, "session.json"));
        return root;
      } catch {
        // Continue looking in the remaining compatible storage roots.
      }
    }
    throw new Error("找不到指定的賽事紀錄。");
  }

  getState(status = this.listener.getStatus()) {
    const listenerState = {
      ...status,
      connectionState: connectionState(status)
    };
    return {
      listener: listenerState,
      recording: this.recorder.isRecording && this.autoPhase === "recording",
      session: this.recorder.getCurrentSession(),
      lastSample: this.lastSample,
      autoRecord: {
        enabled: this.autoRecordEnabled,
        state: this.autoRecordState(status),
        startDelayMs: this.autoStartDelayMs,
        stopDelayMs: this.autoStopDelayMs,
        mergeWindowMs: this.autoMergeWindowMs
      }
    };
  }

  autoRecordState(status = this.listener.getStatus()) {
    if (!this.autoRecordEnabled) {
      return "off";
    }
    if (this.autoStopPromise) {
      return "saving";
    }
    if (this.autoPhase === "candidate" || this.autoPhase === "starting") {
      return this.autoPhase;
    }
    if (this.autoPhase === "grace" || this.autoPhase === "merging") {
      return this.autoPhase;
    }
    if (this.recorder.isRecording) {
      return "recording";
    }
    return status.listening ? "waiting" : "idle";
  }
}

function sampleClock(sample) {
  if (typeof sample?.timestampMs === "number" && Number.isFinite(sample.timestampMs)) {
    return sample.timestampMs;
  }
  const received = Date.parse(sample?.receivedAt ?? "");
  return Number.isFinite(received) ? received : Date.now();
}

function connectionState(status) {
  if (!status?.listening) {
    return "idle";
  }
  if (!status.lastPacketAt) {
    return "waiting";
  }
  const lastPacketTime = Date.parse(status.lastPacketAt);
  if (Number.isFinite(lastPacketTime) && Date.now() - lastPacketTime > 2500) {
    return "stale";
  }
  return "receiving";
}

module.exports = {
  connectionState,
  sampleClock,
  TelemetryService
};
