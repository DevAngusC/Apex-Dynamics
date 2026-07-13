"use strict";

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const readline = require("node:readline");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const zlib = require("node:zlib");
const { countNdjsonLines } = require("../telemetry/summary-builder");
const { buildTelemetrySummary } = require("../telemetry/summary-runner");

const CURRENT_SUMMARY_SCHEMA = "fh6-tune-helper.telemetry.summary.v4";

function resolveSessionRoot(app) {
  if (process.env.FH6_TELEMETRY_SESSION_DIR) {
    return process.env.FH6_TELEMETRY_SESSION_DIR;
  }

  const basePath = app?.getPath ? app.getPath("userData") : process.cwd();
  return path.join(basePath, "sessions");
}

async function listSessions(sessionRoot, options = {}) {
  await fsp.mkdir(sessionRoot, { recursive: true });
  const entries = await fsp.readdir(sessionRoot, { withFileTypes: true });
  const sessions = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const directory = path.join(sessionRoot, entry.name);
    const sessionFile = path.join(directory, "session.json");
    try {
      const session = JSON.parse(await fsp.readFile(sessionFile, "utf8"));
      if (session.metadata?.hidden && options.includeHidden !== true) {
        continue;
      }
      const samplesFile = path.join(directory, session.files?.samples ?? "samples.ndjson");
      const summaryFile = path.join(directory, session.files?.summary ?? "summary.json");
      const sampleCount = await resolveSampleCount(session, samplesFile, summaryFile);
      sessions.push({
        id: session.id ?? entry.name,
        directory,
        startedAt: session.startedAt ?? null,
        endedAt: session.endedAt ?? null,
        sampleCount,
        metadata: session.metadata ?? {},
        files: {
          session: sessionFile,
          samples: samplesFile,
          summary: summaryFile
        },
        hasSummary: await fileExists(summaryFile),
        sizeBytes: await directorySize(directory)
      });
    } catch {
      continue;
    }
  }

  return sessions.sort((left, right) => {
    const leftTime = Date.parse(left.startedAt ?? "");
    const rightTime = Date.parse(right.startedAt ?? "");
    return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
  });
}

async function loadSession(sessionRoot, sessionId) {
  const directory = resolveSessionDirectory(sessionRoot, sessionId);
  const sessionFile = path.join(directory, "session.json");
  const session = JSON.parse(await fsp.readFile(sessionFile, "utf8"));
  const samplesFile = path.join(directory, session.files?.samples ?? "samples.ndjson");
  const summaryFile = path.join(directory, session.files?.summary ?? "summary.json");
  const replayFile = session.files?.replay ? path.join(directory, session.files.replay) : null;
  let summary = null;

  if (await fileExists(summaryFile)) {
    summary = await readJson(summaryFile);
  }

  if (summary && !summary.replay && replayFile && (await fileExists(replayFile))) {
    summary.replay = await readJson(replayFile);
  }

  let rebuiltSummary = false;
  const needsCurrentAnalysis = summary?.schema !== CURRENT_SUMMARY_SCHEMA;
  if ((needsCurrentAnalysis || !summary?.replay) && (await fileExists(samplesFile))) {
    summary = await buildTelemetrySummary(samplesFile, session.metadata ?? {});
    rebuiltSummary = true;
  }

  if (rebuiltSummary && summary) {
    try {
      session.metadata = {
        ...(session.metadata ?? {}),
        quality: summary.quality ?? null,
        analysisSchema: summary.schema
      };
      summary.metadata = session.metadata;
      await writeJson(summaryFile, summary);
      await writeJson(sessionFile, session);
    } catch {
      // Loading the replay is more important than caching the rebuilt summary.
    }
  }

  let sampleCount = Math.max(session.sampleCount ?? 0, summary?.sampleCount ?? 0);
  if (sampleCount === 0 && (await fileExists(samplesFile))) {
    sampleCount = await countNdjsonLines(samplesFile);
  }

  return {
    id: session.id ?? sessionId,
    directory,
    startedAt: session.startedAt ?? null,
    endedAt: session.endedAt ?? null,
    sampleCount,
    metadata: session.metadata ?? {},
    files: {
      session: sessionFile,
      samples: samplesFile,
      summary: summaryFile,
      replay: replayFile
    },
    summary
  };
}

async function updateSessionName(sessionRoot, sessionId, name) {
  const directory = resolveSessionDirectory(sessionRoot, sessionId);
  const sessionFile = path.join(directory, "session.json");
  const session = JSON.parse(await fsp.readFile(sessionFile, "utf8"));
  const displayName = normalizeDisplayName(name) || session.metadata?.defaultName || session.metadata?.name || session.id || sessionId;
  session.metadata = {
    ...(session.metadata ?? {}),
    name: displayName
  };

  await writeJson(sessionFile, session);

  const summaryFile = path.join(directory, session.files?.summary ?? "summary.json");
  if (await fileExists(summaryFile)) {
    const summary = JSON.parse(await fsp.readFile(summaryFile, "utf8"));
    summary.metadata = {
      ...(summary.metadata ?? {}),
      ...session.metadata
    };
    await writeJson(summaryFile, summary);
  }

  return loadSession(sessionRoot, sessionId);
}

async function updateSessionReview(sessionRoot, sessionId, review) {
  const normalized = normalizeReview(review);
  return updateSessionMetadata(sessionRoot, sessionId, (metadata) => ({
    ...metadata,
    review: {
      ...(metadata.review ?? {}),
      ...normalized,
      updatedAt: new Date().toISOString()
    }
  }));
}

async function setSessionArchived(sessionRoot, sessionId, archived) {
  return updateSessionMetadata(sessionRoot, sessionId, (metadata) => ({
    ...metadata,
    archived: Boolean(archived),
    archivedAt: archived ? new Date().toISOString() : null
  }));
}

async function updateSessionVehicleLink(sessionRoot, sessionId, { vehicleContext, tuningContext } = {}) {
  return updateSessionMetadata(sessionRoot, sessionId, (metadata) => ({
    ...metadata,
    vehicleContext: vehicleContext ?? metadata.vehicleContext ?? null,
    tuningContext: tuningContext ?? metadata.tuningContext ?? null
  }));
}

async function optimizeSessionStorage(sessionRoot, sessionId) {
  await loadSession(sessionRoot, sessionId);
  const directory = resolveSessionDirectory(sessionRoot, sessionId);
  const sessionFile = path.join(directory, "session.json");
  const session = await readJson(sessionFile);
  const summaryFile = path.join(directory, session.files?.summary ?? "summary.json");
  const summary = await readJson(summaryFile);

  let samplesFile = path.join(directory, session.files?.samples ?? "samples.ndjson");
  if (!samplesFile.toLowerCase().endsWith(".gz") && (await fileExists(samplesFile))) {
    const compressed = `${samplesFile}.gz`;
    await gzipFile(samplesFile, compressed);
    await fsp.rm(samplesFile, { force: true });
    samplesFile = compressed;
    session.files = { ...(session.files ?? {}), samples: path.basename(compressed) };
  }

  if (summary.replay) {
    const replayFile = path.join(directory, "replay.json.gz");
    await writeGzipJson(replayFile, summary.replay);
    delete summary.replay;
    session.files = { ...(session.files ?? {}), replay: path.basename(replayFile) };
    await writeJson(summaryFile, summary);
  }

  session.metadata = {
    ...(session.metadata ?? {}),
    storageOptimizedAt: new Date().toISOString()
  };
  await writeJson(sessionFile, session);
  return loadSession(sessionRoot, sessionId);
}

async function updateSessionMetadata(sessionRoot, sessionId, updater) {
  const directory = resolveSessionDirectory(sessionRoot, sessionId);
  const sessionFile = path.join(directory, "session.json");
  const session = await readJson(sessionFile);
  session.metadata = updater(session.metadata ?? {});
  await writeJson(sessionFile, session);

  const summaryFile = path.join(directory, session.files?.summary ?? "summary.json");
  if (await fileExists(summaryFile)) {
    const summary = await readJson(summaryFile);
    summary.metadata = session.metadata;
    await writeJson(summaryFile, summary);
  }

  return loadSession(sessionRoot, sessionId);
}

function resolveSessionDirectory(sessionRoot, sessionId) {
  if (!sessionId || sessionId.includes("/") || sessionId.includes("\\") || sessionId.includes("..")) {
    throw new Error("賽事 ID 無效。");
  }

  const root = path.resolve(sessionRoot);
  const directory = path.resolve(root, sessionId);
  if (!directory.toLowerCase().startsWith(`${root.toLowerCase()}${path.sep}`)) {
    throw new Error("賽事路徑超出資料夾範圍。");
  }

  return directory;
}

function normalizeDisplayName(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
}

function normalizeReview(value) {
  const review = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    trackName: normalizeSingleLine(review.trackName, 80),
    testPurpose: normalizeSingleLine(review.testPurpose, 120),
    notes: normalizeMultiline(review.notes, 1200),
    modificationDirection: normalizeMultiline(review.modificationDirection, 1200)
  };
}

function normalizeSingleLine(value, maxLength) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function normalizeMultiline(value, maxLength) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim().replace(/[\t ]+/g, " "))
    .join("\n")
    .trim()
    .slice(0, maxLength);
}

async function resolveSampleCount(session, samplesFile, summaryFile) {
  if (typeof session.sampleCount === "number" && session.sampleCount > 0) {
    return session.sampleCount;
  }

  if (await fileExists(summaryFile)) {
    try {
      const summary = JSON.parse(await fsp.readFile(summaryFile, "utf8"));
      if (typeof summary.sampleCount === "number" && summary.sampleCount > 0) {
        return summary.sampleCount;
      }
    } catch {
      return session.sampleCount ?? 0;
    }
  }

  if (await fileExists(samplesFile)) {
    return countNdjsonLines(samplesFile);
  }

  return session.sampleCount ?? 0;
}

async function recoverInterruptedSessions(sessionRoot) {
  await fsp.mkdir(sessionRoot, { recursive: true });
  const entries = await fsp.readdir(sessionRoot, { withFileTypes: true });
  const recovered = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const directory = path.join(sessionRoot, entry.name);
    const sessionFile = path.join(directory, "session.json");
    try {
      const session = JSON.parse(await fsp.readFile(sessionFile, "utf8"));
      if (session.endedAt) {
        continue;
      }
      const samplesFile = path.join(directory, session.files?.samples ?? "samples.ndjson");
      const summaryFile = path.join(directory, session.files?.summary ?? "summary.json");
      const sampleCount = (await fileExists(samplesFile)) ? await countNdjsonLines(samplesFile) : 0;
      const lastSample = sampleCount > 0 ? await readLastNdjsonSample(samplesFile) : null;
      const endedAt = lastSample?.receivedAt ?? session.startedAt ?? new Date().toISOString();
      let summary = null;
      if (sampleCount > 0) {
        if (await fileExists(summaryFile)) {
          try {
            summary = JSON.parse(await fsp.readFile(summaryFile, "utf8"));
          } catch {
            summary = null;
          }
        }
        if (!summary?.replay) {
          summary = await buildTelemetrySummary(samplesFile, {
            ...(session.metadata ?? {}),
            endedAt,
            recovered: true
          });
        }
      }
      const hidden = sampleCount === 0 || summary?.quality?.validSession === false;
      session.endedAt = endedAt;
      session.sampleCount = sampleCount;
      session.metadata = {
        ...(session.metadata ?? {}),
        endedAt,
        recovered: true,
        hidden,
        validity: hidden ? "fragment" : "valid"
      };
      session.files = {
        samples: path.basename(samplesFile),
        summary: path.basename(summaryFile)
      };
      if (summary) {
        summary.metadata = session.metadata;
        await writeJson(summaryFile, summary);
      }
      await writeJson(sessionFile, session);
      recovered.push(session.id ?? entry.name);
    } catch {
      // Keep startup resilient when an unrelated historical folder is damaged.
    }
  }
  return recovered;
}

async function readLastNdjsonSample(filePath) {
  const input = fs.createReadStream(filePath, { encoding: "utf8" });
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  let lastSample = null;
  for await (const line of lines) {
    if (!line.trim()) {
      continue;
    }
    try {
      lastSample = JSON.parse(line);
    } catch {
      // Ignore a partially written final line and retain the previous valid sample.
    }
  }
  return lastSample;
}

async function writeJson(filePath, value) {
  await fsp.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function readJson(filePath) {
  const data = await fsp.readFile(filePath);
  const decoded = String(filePath).toLowerCase().endsWith(".gz") ? await gunzip(data) : data;
  return JSON.parse(decoded.toString("utf8"));
}

function gunzip(data) {
  return new Promise((resolve, reject) => {
    zlib.gunzip(data, (error, result) => error ? reject(error) : resolve(result));
  });
}

async function directorySize(directory) {
  const entries = await fsp.readdir(directory, { withFileTypes: true });
  let total = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    try {
      total += (await fsp.stat(path.join(directory, entry.name))).size;
    } catch {
      // A file can disappear while the session list is refreshing.
    }
  }
  return total;
}

async function gzipFile(source, destination) {
  const temporary = `${destination}.${process.pid}.tmp`;
  await pipeline(fs.createReadStream(source), zlib.createGzip({ level: zlib.constants.Z_BEST_SPEED }), fs.createWriteStream(temporary));
  await fsp.rename(temporary, destination);
}

async function writeGzipJson(filePath, value) {
  const temporary = `${filePath}.${process.pid}.tmp`;
  await pipeline(
    Readable.from([`${JSON.stringify(value)}\n`]),
    zlib.createGzip({ level: zlib.constants.Z_BEST_SPEED }),
    fs.createWriteStream(temporary)
  );
  await fsp.rename(temporary, filePath);
}

async function fileExists(filePath) {
  try {
    await fsp.access(filePath);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  listSessions,
  loadSession,
  optimizeSessionStorage,
  recoverInterruptedSessions,
  resolveSessionDirectory,
  resolveSessionRoot,
  setSessionArchived,
  updateSessionVehicleLink,
  updateSessionReview,
  updateSessionName
};
