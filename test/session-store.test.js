"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
  listSessions,
  loadSession,
  optimizeSessionStorage,
  recoverInterruptedSessions,
  setSessionArchived,
  updateSessionVehicleLink,
  updateSessionReview,
  updateSessionName
} = require("../src/main/storage/session-store");
const { SessionRecorder } = require("../src/main/telemetry/session-recorder");

test("lists and loads recorded session summaries", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-session-store-"));
  const sessionId = "2026-07-08_00-00-00-test-car";
  const directory = path.join(sessionRoot, sessionId);
  await fs.mkdir(directory, { recursive: true });

  await fs.writeFile(
    path.join(directory, "session.json"),
    JSON.stringify({
      id: sessionId,
      startedAt: "2026-07-08T00:00:00.000Z",
      endedAt: "2026-07-08T00:01:00.000Z",
      sampleCount: 2,
      metadata: { name: "Test Car" },
      files: {
        samples: "samples.ndjson",
        summary: "summary.json"
      }
    }),
    "utf8"
  );

  await fs.writeFile(
    path.join(directory, "summary.json"),
    JSON.stringify({
      schema: "fh6-tune-helper.telemetry.summary.v1",
      sampleCount: 2,
      findings: [],
      replay: { frameCount: 2, frames: [{ sourceIndex: 0 }, { sourceIndex: 1 }] }
    }),
    "utf8"
  );

  const sessions = await listSessions(sessionRoot);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].id, sessionId);
  assert.equal(sessions[0].hasSummary, true);

  const loaded = await loadSession(sessionRoot, sessionId);
  assert.equal(loaded.id, sessionId);
  assert.equal(loaded.summary.replay.frameCount, 2);
});

test("recovers sample count from raw session files", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-session-store-"));
  const sessionId = "20260708_211715-auto";
  const directory = path.join(sessionRoot, sessionId);
  await fs.mkdir(directory, { recursive: true });

  await fs.writeFile(
    path.join(directory, "session.json"),
    JSON.stringify({
      id: sessionId,
      startedAt: "2026-07-08T13:17:15.669Z",
      endedAt: null,
      sampleCount: 0,
      metadata: { name: "20260708 21:17" },
      files: {
        samples: "samples.ndjson",
        summary: "summary.json"
      }
    }),
    "utf8"
  );
  await fs.writeFile(
    path.join(directory, "samples.ndjson"),
    `${JSON.stringify(rawSample(80))}\n${JSON.stringify(rawSample(92))}\n`,
    "utf8"
  );

  const sessions = await listSessions(sessionRoot);
  assert.equal(sessions[0].sampleCount, 2);
  assert.equal(sessions[0].hasSummary, false);

  const loaded = await loadSession(sessionRoot, sessionId);
  assert.equal(loaded.sampleCount, 2);
  assert.equal(loaded.summary.sampleCount, 2);

  const savedSummary = JSON.parse(await fs.readFile(path.join(directory, "summary.json"), "utf8"));
  assert.equal(savedSummary.sampleCount, 2);
});

test("rejects session ids that try to escape session root", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-session-store-"));
  await assert.rejects(() => loadSession(sessionRoot, "../outside"), /賽事 ID 無效/);
});

test("updates a recorded session display name", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-session-store-"));
  const sessionId = "20260708_193400-auto";
  const directory = path.join(sessionRoot, sessionId);
  await fs.mkdir(directory, { recursive: true });

  await fs.writeFile(
    path.join(directory, "session.json"),
    JSON.stringify({
      id: sessionId,
      startedAt: "2026-07-08T11:34:00.000Z",
      endedAt: "2026-07-08T11:40:00.000Z",
      sampleCount: 0,
      metadata: { name: "20260708 19:34", defaultName: "20260708 19:34" },
      files: {
        samples: "samples.ndjson",
        summary: "summary.json"
      }
    }),
    "utf8"
  );

  await fs.writeFile(
    path.join(directory, "summary.json"),
    JSON.stringify({
      schema: "fh6-tune-helper.telemetry.summary.v1",
      metadata: { name: "20260708 19:34", defaultName: "20260708 19:34" },
      sampleCount: 0,
      findings: []
    }),
    "utf8"
  );

  const loaded = await updateSessionName(sessionRoot, sessionId, "  Rally test   rear diff  ");
  assert.equal(loaded.metadata.name, "Rally test rear diff");
  assert.equal(loaded.summary.metadata.name, "Rally test rear diff");

  const sessionJson = JSON.parse(await fs.readFile(path.join(directory, "session.json"), "utf8"));
  assert.equal(sessionJson.metadata.name, "Rally test rear diff");
});

test("stores review metadata, archive state, size, and loads compressed replay artifacts", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-session-store-"));
  const recorder = new SessionRecorder({ sessionRoot });
  await recorder.start({ name: "Review Car" });
  recorder.record(rawSample(88));
  const stopped = await recorder.stop();

  await updateSessionReview(sessionRoot, stopped.id, {
    trackName: "  Test Route  ",
    testPurpose: "Corner exit",
    notes: "Dry road",
    modificationDirection: "Check rear differential"
  });
  await updateSessionVehicleLink(sessionRoot, stopped.id, {
    vehicleContext: { matchStatus: "manually-linked", linkedProfile: { id: "car-a", name: "Car A" } },
    tuningContext: { linkOrigin: "post-race", snapshot: { vehicle: { vehicleName: "Car A" } } }
  });
  const archived = await setSessionArchived(sessionRoot, stopped.id, true);
  assert.equal(archived.metadata.archived, true);
  assert.equal(archived.metadata.review.trackName, "Test Route");
  assert.equal(archived.metadata.vehicleContext.matchStatus, "manually-linked");
  assert.equal(archived.metadata.tuningContext.linkOrigin, "post-race");
  assert.equal(archived.summary.replay.frames.length > 0, true);

  const listed = await listSessions(sessionRoot);
  assert.equal(listed[0].sizeBytes > 0, true);
  assert.equal(listed[0].metadata.archived, true);
  assert.match(listed[0].files.samples, /\.gz$/);
});

test("optimizes a legacy raw session without losing replay data", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-session-store-"));
  const sessionId = "20260711_120000-auto";
  const directory = path.join(sessionRoot, sessionId);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, "samples.ndjson"), `${JSON.stringify(rawSample(88))}\n`, "utf8");
  await fs.writeFile(path.join(directory, "summary.json"), JSON.stringify({
    schema: "fh6-tune-helper.telemetry.summary.v2",
    sampleCount: 1,
    replay: { sourceSampleCount: 1, frameCount: 0, frames: [], laps: [], channels: {} }
  }), "utf8");
  await fs.writeFile(path.join(directory, "session.json"), JSON.stringify({
    id: sessionId,
    startedAt: "2026-07-11T04:00:00.000Z",
    endedAt: "2026-07-11T04:01:00.000Z",
    sampleCount: 1,
    metadata: {},
    files: { samples: "samples.ndjson", summary: "summary.json" }
  }), "utf8");

  const optimized = await optimizeSessionStorage(sessionRoot, sessionId);
  const savedSession = JSON.parse(await fs.readFile(path.join(directory, "session.json"), "utf8"));
  const savedSummary = JSON.parse(await fs.readFile(path.join(directory, "summary.json"), "utf8"));
  assert.match(savedSession.files.samples, /\.gz$/);
  assert.match(savedSession.files.replay, /\.gz$/);
  assert.equal(Boolean(savedSession.metadata.storageOptimizedAt), true);
  assert.equal(Object.hasOwn(savedSummary, "replay"), false);
  assert.equal(Array.isArray(optimized.summary.replay.frames), true);
});

test("finalizes interrupted sessions and hides empty fragments", async () => {
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-session-store-"));
  const validId = "20260708_220000-auto";
  const emptyId = "20260708_220100-auto";

  for (const sessionId of [validId, emptyId]) {
    const directory = path.join(sessionRoot, sessionId);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(
      path.join(directory, "session.json"),
      JSON.stringify({
        id: sessionId,
        startedAt: "2026-07-08T14:00:00.000Z",
        endedAt: null,
        sampleCount: 0,
        metadata: { name: sessionId },
        files: { samples: "samples.ndjson", summary: "summary.json" }
      }),
      "utf8"
    );
    await fs.writeFile(path.join(directory, "samples.ndjson"), "", "utf8");
  }

  const validDirectory = path.join(sessionRoot, validId);
  const first = rawSample(70);
  first.receivedAt = "2026-07-08T14:00:00.000Z";
  first.dash = { currentRaceTimeSeconds: 10 };
  const last = rawSample(95);
  last.receivedAt = "2026-07-08T14:00:08.000Z";
  last.dash = { currentRaceTimeSeconds: 18 };
  await fs.writeFile(
    path.join(validDirectory, "samples.ndjson"),
    `${JSON.stringify(first)}\n${JSON.stringify(last)}\n`,
    "utf8"
  );

  const recovered = await recoverInterruptedSessions(sessionRoot);
  assert.equal(recovered.length, 2);

  const allSessions = await listSessions(sessionRoot, { includeHidden: true });
  const validSession = allSessions.find((session) => session.id === validId);
  const emptySession = allSessions.find((session) => session.id === emptyId);
  assert.equal(Boolean(validSession.endedAt), true);
  assert.equal(validSession.metadata.recovered, true);
  assert.equal(emptySession.metadata.hidden, true);
  assert.equal((await listSessions(sessionRoot)).some((session) => session.id === emptyId), false);
});

function rawSample(speedKph) {
  return {
    receivedAt: "2026-07-08T13:17:15.669Z",
    motion: { speedKph },
    engine: { rpm: 5000, rpmPct: 75 },
    inputs: { throttlePct: 50, brakePct: 0, steerPct: 0, gear: 4 },
    wheels: {}
  };
}
