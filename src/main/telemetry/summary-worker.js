"use strict";

const { parentPort, workerData } = require("node:worker_threads");
const { createTelemetrySummaryFromFile } = require("./summary-builder");

createTelemetrySummaryFromFile(workerData.samplesFile, workerData.metadata, workerData.options)
  .then((summary) => parentPort.postMessage({ summary }))
  .catch((error) => parentPort.postMessage({ error: error.message, stack: error.stack }));
