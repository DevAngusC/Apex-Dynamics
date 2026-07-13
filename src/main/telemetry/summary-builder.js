"use strict";

const fs = require("node:fs");
const readline = require("node:readline");
const zlib = require("node:zlib");
const { TelemetrySummaryAccumulator } = require("./rules-engine");

async function createTelemetrySummaryFromFile(filePath, metadata = {}, options = {}) {
  const sourceSampleCount = await countNdjsonLines(filePath);
  const accumulator = new TelemetrySummaryAccumulator(metadata, {
    ...options,
    sourceSampleCount
  });

  const input = createTelemetryReadStream(filePath);
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) {
      continue;
    }
    try {
      accumulator.add(JSON.parse(line));
    } catch {
      // A partially written final line should not make the whole session unreadable.
    }
  }
  return accumulator.finish();
}

function countNdjsonLines(filePath) {
  return new Promise((resolve, reject) => {
    let lines = 0;
    let hasBytes = false;
    let lastByte = null;
    const stream = createTelemetryReadStream(filePath);
    stream.on("data", (chunk) => {
      hasBytes = true;
      lastByte = chunk[chunk.length - 1];
      for (const byte of chunk) {
        if (byte === 10) {
          lines += 1;
        }
      }
    });
    stream.once("error", reject);
    stream.once("end", () => resolve(lines + (hasBytes && lastByte !== 10 ? 1 : 0)));
  });
}

function createTelemetryReadStream(filePath) {
  const input = fs.createReadStream(filePath);
  if (String(filePath).toLowerCase().endsWith(".gz")) {
    return input.pipe(zlib.createGunzip());
  }
  return input;
}

module.exports = {
  countNdjsonLines,
  createTelemetryReadStream,
  createTelemetrySummaryFromFile
};
