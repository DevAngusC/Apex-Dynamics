"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
  LEGACY_PROFILE_SCHEMA,
  PROFILE_SCHEMA,
  TUNING_SCHEMA,
  VEHICLE_SCHEMA,
  VehicleProfileStore
} = require("../src/main/storage/vehicle-profile-store");

test("migrates the existing draft into an active vehicle profile", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-profiles-"));
  const store = new VehicleProfileStore(path.join(root, "vehicle-profiles.v1.json"));
  const result = await store.initialize({ payload: draft("Legacy Car") });
  assert.equal(result.profiles.length, 1);
  assert.equal(result.profiles[0].name, "Legacy Car");
  assert.equal(result.activeProfileId, result.profiles[0].id);
  assert.equal((await store.getActiveProfile()).draft.vehicle.vehicleName, "Legacy Car");
  const profileDirectory = path.join(root, "vehicles", result.activeProfileId);
  const vehicleFile = JSON.parse(await fs.readFile(path.join(profileDirectory, "vehicle.json"), "utf8"));
  const tuningFile = JSON.parse(await fs.readFile(path.join(profileDirectory, "tuning-setup.json"), "utf8"));
  const index = JSON.parse(await fs.readFile(path.join(root, "vehicle-profiles.v1.json"), "utf8"));
  assert.equal(index.schema, PROFILE_SCHEMA);
  assert.equal(index.profiles[0].draft, undefined);
  assert.equal(vehicleFile.schema, VEHICLE_SCHEMA);
  assert.equal(tuningFile.schema, TUNING_SCHEMA);
  assert.equal(tuningFile.payload.vehicle.vehicleName, "Legacy Car");
});

test("migrates the monolithic v1 profile file into per-vehicle folders", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-profiles-"));
  const filePath = path.join(root, "vehicle-profiles.v1.json");
  await fs.writeFile(filePath, JSON.stringify({
    schema: LEGACY_PROFILE_SCHEMA,
    activeProfileId: "vehicle-legacy",
    profiles: [{
      id: "vehicle-legacy",
      name: "Migrated Car",
      telemetrySignatures: [],
      draft: draft("Migrated Car")
    }]
  }), "utf8");

  const store = new VehicleProfileStore(filePath);
  const result = await store.initialize();
  assert.equal(result.activeProfileId, "vehicle-legacy");
  assert.equal((await store.getActiveProfile()).draft.vehicle.vehicleName, "Migrated Car");
  assert.equal(
    JSON.parse(await fs.readFile(path.join(root, "vehicles", "vehicle-legacy", "tuning-setup.json"), "utf8")).schema,
    TUNING_SCHEMA
  );
});

test("stores applied tune revisions once inside the vehicle folder", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-profiles-"));
  const store = new VehicleProfileStore(path.join(root, "vehicle-profiles.v1.json"));
  await store.initialize({ payload: draft("Revision Car") });
  await store.saveActiveDraft(draft("Revision Car"));
  const active = await store.getActiveProfile();
  const revisionsDirectory = path.join(root, "vehicles", active.id, "revisions");
  assert.equal((await fs.readdir(revisionsDirectory)).length, 1);
  assert.equal((await store.list()).profiles[0].revisionCount, 1);
  const revisionList = await store.listRevisions(active.id);
  assert.equal(revisionList.revisions.length, 1);
  assert.equal(revisionList.revisions[0].label, "版本 1");
  assert.equal(revisionList.currentRevisionId, "Revision Car-revision");
  const revision = await store.getRevision(active.id, "Revision Car-revision");
  assert.equal(revision.snapshot.vehicle.vehicleName, "Revision Car");
  assert.equal(revision.snapshot.appliedTuneRevision.revisionId, "Revision Car-revision");
});

test("matches exact builds and refuses to bind a different build", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-profiles-"));
  const store = new VehicleProfileStore(path.join(root, "vehicle-profiles.v1.json"));
  await store.initialize({ payload: draft("Road Car") });
  const active = await store.getActiveProfile();
  const signature = vehicle(100, 900);
  await store.bindSignature(active.id, signature);
  assert.equal((await store.resolve(signature)).status, "exact");
  const mismatch = await store.resolve(vehicle(100, 850));
  assert.equal(mismatch.status, "build-mismatch");
  assert.equal(mismatch.profile, null);
  assert.equal((await store.resolve(vehicle(200, 900))).status, "unknown");
});

test("keeps separate drafts while switching vehicle profiles", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-profiles-"));
  const store = new VehicleProfileStore(path.join(root, "vehicle-profiles.v1.json"));
  await store.initialize({ payload: draft("Car A") });
  const first = await store.getActiveProfile();
  const second = await store.create({ name: "Car B", draft: draft("Car B", 1600) });
  await store.saveActiveDraft(draft("Car B", 1700));
  await store.select(first.id);
  assert.equal((await store.getActiveProfile()).draft.vehicle.carWeight, 1500);
  await store.select(second.id);
  assert.equal((await store.getActiveProfile()).draft.vehicle.carWeight, 1700);
});

test("requires confirmation when multiple profiles share a vehicle signature", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-profiles-"));
  const store = new VehicleProfileStore(path.join(root, "vehicle-profiles.v1.json"));
  const signature = vehicle(100, 900);
  await store.initialize({ payload: draft("Car A") });
  const first = await store.getActiveProfile();
  await store.bindSignature(first.id, signature);
  const second = await store.create({ name: "Car B", draft: draft("Car B") });
  await store.bindSignature(second.id, signature);
  await store.create({ name: "Unrelated Car", draft: draft("Unrelated Car") });

  const ambiguous = await store.resolve(signature);
  assert.equal(ambiguous.status, "ambiguous");
  assert.equal(ambiguous.profile, null);
  assert.equal(ambiguous.candidates.length, 2);

  await store.select(first.id);
  const selected = await store.resolve(signature);
  assert.equal(selected.status, "exact");
  assert.equal(selected.profile.id, first.id);
});

function draft(vehicleName, carWeight = 1500) {
  return {
    schema: "fh6-tune-lab.setup",
    vehicle: { vehicleName, carWeight },
    appliedTuneRevision: { revisionId: `${vehicleName}-revision` }
  };
}

function vehicle(ordinal, performanceIndex) {
  return {
    ordinal,
    class: 4,
    performanceIndex,
    drivetrainType: 2,
    numCylinders: 6,
    maxRpmBand: 8000
  };
}
