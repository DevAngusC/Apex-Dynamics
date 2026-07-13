"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { DRAFT_SCHEMA, TuningDraftStore } = require("../src/main/storage/tuning-draft-store");

test("saves and loads a versioned tuning draft", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-tuning-draft-"));
  const filePath = path.join(directory, "tuning-draft.v1.json");
  const store = new TuningDraftStore(filePath);
  const payload = {
    schema: "fh6-tune-lab-setup",
    schemaVersion: 1,
    vehicle: { vehicleName: "Test Car", carWeight: 1420 },
    config: { race: "road", drive: "awd" }
  };

  const result = await store.save(payload);
  assert.equal(result.schema, DRAFT_SCHEMA);
  assert.equal(typeof result.savedAt, "string");

  const loaded = await store.load();
  assert.equal(loaded.schema, DRAFT_SCHEMA);
  assert.deepEqual(loaded.payload, payload);
});

test("returns null for missing or malformed tuning drafts", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-tuning-draft-"));
  const filePath = path.join(directory, "tuning-draft.v1.json");
  const store = new TuningDraftStore(filePath);

  assert.equal(await store.load(), null);
  await fs.writeFile(filePath, "not json", "utf8");
  assert.equal(await store.load(), null);
});

test("rejects invalid or oversized tuning drafts", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-tuning-draft-"));
  const store = new TuningDraftStore(path.join(directory, "tuning-draft.v1.json"), { maxBytes: 200 });

  await assert.rejects(() => store.save([]), /格式無效/);
  await assert.rejects(() => store.save({ value: "x".repeat(300) }), /大小限制/);
});

test("serializes rapid draft writes and keeps the newest values", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-tuning-draft-"));
  const store = new TuningDraftStore(path.join(directory, "tuning-draft.v1.json"));

  await Promise.all([
    store.save({ vehicle: { carWeight: 1400 } }),
    store.save({ vehicle: { carWeight: 1450 } }),
    store.save({ vehicle: { carWeight: 1500 } })
  ]);

  const loaded = await store.load();
  assert.equal(loaded.payload.vehicle.carWeight, 1500);
});
