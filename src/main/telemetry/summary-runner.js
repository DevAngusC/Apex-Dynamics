"use strict";

const path = require("node:path");
const { Worker } = require("node:worker_threads");

function buildTelemetrySummary(samplesFile, metadata = {}, options = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, "summary-worker.js"), {
      workerData: { samplesFile, metadata, options }
    });
    worker.once("message", (message) => {
      if (message?.error) {
        const error = new Error(message.error);
        error.stack = message.stack ?? error.stack;
        reject(error);
        return;
      }
      resolve(message.summary);
    });
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0) {
        reject(new Error(`遙測摘要背景程序異常結束，代碼 ${code}。`));
      }
    });
  });
}

module.exports = {
  buildTelemetrySummary
};
