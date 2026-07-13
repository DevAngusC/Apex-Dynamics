"use strict";

function createTuningSessionMetadata(savedDraft, capturedAt = new Date()) {
  if (!savedDraft?.payload || typeof savedDraft.payload !== "object" || Array.isArray(savedDraft.payload)) {
    return {};
  }

  return {
    tuningContext: {
      schema: "fh6-tune-telemetry.tuning-context.v1",
      capturedAt: capturedAt.toISOString(),
      sourceDraftSavedAt: savedDraft.savedAt ?? null,
      snapshot: cloneSerializable(savedDraft.payload)
    }
  };
}

function cloneSerializable(value) {
  return JSON.parse(JSON.stringify(value));
}

module.exports = {
  createTuningSessionMetadata
};
