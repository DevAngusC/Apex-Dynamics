"use strict";

const assert = require("node:assert/strict");
const { EventEmitter, once } = require("node:events");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { TelemetryService } = require("../src/main/telemetry/telemetry-service");
const { SessionRecorder } = require("../src/main/telemetry/session-recorder");

test("auto records only while isRaceOn is active", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-auto-record-"));
  const listener = new FakeListener();
  const service = new TelemetryService({
    sessionRoot,
    listener,
    autoStartDelayMs: 0,
    autoStopDelayMs: 20,
    autoMergeWindowMs: 20,
    hideInvalidFragments: false
  });

  await service.startListener();
  assert.equal(service.getState().autoRecord.state, "waiting");

  listener.emitSample(sample({ isRaceOn: false, speedKph: 0 }));
  assert.equal(service.getState().recording, false);

  const startPromise = once(service, "session");
  listener.emitSample(sample({ isRaceOn: true, speedKph: 80 }));
  const [started] = await startPromise;
  assert.equal(started.endedAt, null);

  await tick();
  listener.emitSample(sample({ isRaceOn: true, speedKph: 90 }));

  const stopPromise = waitForEndedSession(service);
  listener.emitSample(sample({ isRaceOn: false, speedKph: 0 }));
  const stopped = await stopPromise;

  assert.equal(stopped.sampleCount, 2);
  assert.equal(stopped.summary.sampleCount, 2);
  await tick();
  assert.equal(service.getState().autoRecord.state, "waiting");
});

test("keeps one session through a brief isRaceOn interruption", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-auto-record-"));
  const listener = new FakeListener();
  const service = new TelemetryService({
    sessionRoot,
    listener,
    autoStartDelayMs: 0,
    autoStopDelayMs: 15,
    autoMergeWindowMs: 60,
    hideInvalidFragments: false
  });

  await service.startListener();
  const startPromise = once(service, "session");
  listener.emitSample(sample({ isRaceOn: true, speedKph: 80 }));
  const [started] = await startPromise;
  await tick();

  listener.emitSample(sample({ isRaceOn: false, speedKph: 0 }));
  await delay(25);
  assert.equal(service.getState().autoRecord.state, "merging");

  listener.emitSample(sample({ isRaceOn: true, speedKph: 90 }));
  assert.equal(service.getState().autoRecord.state, "recording");
  assert.equal(service.getState().session.id, started.id);

  const stopPromise = waitForEndedSession(service);
  listener.emitSample(sample({ isRaceOn: false, speedKph: 0 }));
  const stopped = await stopPromise;
  assert.equal(stopped.id, started.id);
  assert.equal(stopped.sampleCount, 2);
});

test("does not list telemetry fragments as completed races", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-auto-record-"));
  const listener = new FakeListener();
  const service = new TelemetryService({
    sessionRoot,
    listener,
    autoStartDelayMs: 0,
    autoStopDelayMs: 5,
    autoMergeWindowMs: 5
  });

  await service.startListener();
  const startPromise = once(service, "session");
  listener.emitSample(sample({ isRaceOn: true, speedKph: 20 }));
  await startPromise;
  await tick();
  listener.emitSample(sample({ isRaceOn: false, speedKph: 0 }));
  await waitForCondition(() => service.getState().autoRecord.state === "waiting");

  assert.equal(service.getState().recording, false);
  assert.equal((await service.listSessions()).length, 0);
});

test("requires a stable race signal before recording starts", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-auto-record-"));
  const listener = new FakeListener();
  const service = new TelemetryService({
    sessionRoot,
    listener,
    autoStartDelayMs: 500,
    autoStopDelayMs: 5,
    autoMergeWindowMs: 5,
    hideInvalidFragments: false
  });
  const baseTime = Date.now();

  await service.startListener();
  listener.emitSample(sample({ isRaceOn: true, speedKph: 20, timestampMs: baseTime }));
  listener.emitSample(sample({ isRaceOn: true, speedKph: 30, timestampMs: baseTime + 300 }));
  assert.equal(service.getState().recording, false);
  assert.equal(service.getState().autoRecord.state, "candidate");

  const startPromise = once(service, "session");
  listener.emitSample(sample({ isRaceOn: true, speedKph: 40, timestampMs: baseTime + 600 }));
  await startPromise;
  await tick();
  assert.equal(service.getState().recording, true);
  await service.stopListener();
});

test("captures the current tuning draft as session metadata without changing it", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-auto-record-"));
  const listener = new FakeListener();
  const tuningContext = {
    schema: "fh6-tune-telemetry.tuning-context.v1",
    snapshot: { vehicle: { vehicleName: "Test Car", carWeight: 1337 }, config: { race: "road" } }
  };
  let metadataSample = null;
  const service = new TelemetryService({
    sessionRoot,
    listener,
    autoStartDelayMs: 0,
    autoStopDelayMs: 5,
    autoMergeWindowMs: 5,
    hideInvalidFragments: false,
    sessionMetadataProvider: async (startSample) => {
      metadataSample = startSample;
      return { tuningContext };
    }
  });

  await service.startListener();
  const startPromise = once(service, "session");
  listener.emitSample(sample({ isRaceOn: true, speedKph: 80 }));
  const [started] = await startPromise;
  assert.deepEqual(started.metadata.tuningContext, tuningContext);
  assert.equal(metadataSample?.isRaceOn, true);
  assert.equal(started.metadata.trigger, "isRaceOn");
  await service.stopListener();
});

test("lists and loads legacy sessions in place without copying them", async () => {
  const currentRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-current-sessions-"));
  const legacyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-legacy-sessions-"));
  const recorder = new SessionRecorder({ sessionRoot: legacyRoot });
  await recorder.start({ name: "Legacy Test" });
  recorder.record(sample({ isRaceOn: true, speedKph: 80 }));
  const stopped = await recorder.stop();
  const service = new TelemetryService({
    sessionRoot: currentRoot,
    legacySessionRoots: [legacyRoot],
    listener: new FakeListener()
  });

  const listed = await service.listSessions();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].storageOrigin, "legacy");
  assert.equal((await service.loadSession(stopped.id)).id, stopped.id);
  assert.equal((await fs.readdir(currentRoot)).length, 0);
});

class FakeListener extends EventEmitter {
  constructor() {
    super();
    this.status = {
      listening: false,
      port: 5300,
      host: "127.0.0.1",
      packetsReceived: 0,
      packetsDecoded: 0,
      decodeErrors: 0,
      lastPacketAt: null,
      lastError: null
    };
  }

  start() {
    this.status.listening = true;
    this.emit("listening", this.getStatus());
    return Promise.resolve(this.getStatus());
  }

  stop() {
    this.status.listening = false;
    this.emit("stopped", this.getStatus());
    return Promise.resolve(this.getStatus());
  }

  emitSample(value) {
    this.status.packetsReceived += 1;
    this.status.packetsDecoded += 1;
    this.status.lastPacketAt = value.receivedAt;
    this.emit("sample", value);
  }

  getStatus() {
    return { ...this.status };
  }
}

function waitForEndedSession(service) {
  return new Promise((resolve) => {
    const onSession = (session) => {
      if (!session?.endedAt) {
        return;
      }
      service.removeListener("session", onSession);
      resolve(session);
    };
    service.on("session", onSession);
  });
}

async function waitForCondition(predicate, timeoutMs = 1500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await delay(10);
  }
  throw new Error("Timed out waiting for telemetry state");
}

function sample({ isRaceOn, speedKph, timestampMs = Date.now() }) {
  return {
    schema: "fh6-tune-helper.telemetry.sample.v1",
    gameId: "fh6",
    receivedAt: new Date(timestampMs).toISOString(),
    timestampMs,
    isRaceOn,
    motion: {
      speedKph,
      position: { x: speedKph, y: 0, z: speedKph / 2 }
    },
    engine: { rpm: 5000, rpmPct: 75 },
    inputs: { throttlePct: speedKph > 0 ? 80 : 0, brakePct: 0, steerPct: 0, gear: speedKph > 0 ? 3 : 0 },
    wheels: {}
  };
}

function tick() {
  return new Promise((resolve) => setImmediate(resolve));
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
