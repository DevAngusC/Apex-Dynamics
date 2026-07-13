"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

const DRAFT_SCHEMA = "fh6-tune-helper.desktop-tuning-draft.v1";
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

class TuningDraftStore {
  constructor(filePath, { maxBytes = DEFAULT_MAX_BYTES } = {}) {
    this.filePath = filePath;
    this.maxBytes = maxBytes;
    this.saveQueue = Promise.resolve();
  }

  async load() {
    try {
      const saved = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      if (saved?.schema !== DRAFT_SCHEMA || !isPlainObject(saved.payload)) {
        return null;
      }
      return saved;
    } catch (error) {
      if (error?.code === "ENOENT" || error instanceof SyntaxError) {
        return null;
      }
      throw error;
    }
  }

  async save(payload) {
    if (!isPlainObject(payload)) {
      throw new TypeError("調校草稿格式無效");
    }

    const saved = {
      schema: DRAFT_SCHEMA,
      savedAt: new Date().toISOString(),
      payload
    };
    const serialized = JSON.stringify(saved, null, 2);
    if (Buffer.byteLength(serialized, "utf8") > this.maxBytes) {
      throw new RangeError("調校草稿超過大小限制");
    }

    const writeDraft = async () => {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const temporaryPath = `${this.filePath}.${process.pid}.tmp`;
      await fs.writeFile(temporaryPath, serialized, "utf8");
      await replaceFile(temporaryPath, this.filePath);
      return { schema: DRAFT_SCHEMA, savedAt: saved.savedAt };
    };
    const operation = this.saveQueue.then(writeDraft, writeDraft);
    this.saveQueue = operation.catch(() => {});
    return operation;
  }
}

async function replaceFile(source, destination) {
  try {
    await fs.rename(source, destination);
  } catch (error) {
    if (!["EEXIST", "EPERM"].includes(error?.code)) {
      throw error;
    }
    await fs.rm(destination, { force: true });
    await fs.rename(source, destination);
  }
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

module.exports = {
  DRAFT_SCHEMA,
  TuningDraftStore
};
