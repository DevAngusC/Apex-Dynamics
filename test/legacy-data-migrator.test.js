"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { migrateLegacyData } = require("../src/main/storage/legacy-data-migrator");

test("copies missing legacy settings without duplicating large session folders", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-legacy-migration-"));
  const legacy = path.join(root, "legacy");
  const current = path.join(root, "current");
  await fs.mkdir(path.join(legacy, "sessions", "race-a"), { recursive: true });
  await fs.mkdir(current, { recursive: true });
  await fs.writeFile(path.join(legacy, "desktop-preferences.v1.json"), "legacy-theme", "utf8");
  await fs.writeFile(path.join(legacy, "tuning-draft.v1.json"), "legacy-draft", "utf8");
  await fs.writeFile(path.join(current, "tuning-draft.v1.json"), "current-draft", "utf8");
  await fs.writeFile(path.join(legacy, "sessions", "race-a", "session.json"), "{}", "utf8");

  const result = await migrateLegacyData({ currentDirectory: current, legacyDirectories: [legacy] });
  assert.equal(result.migrated, true);
  assert.equal(await fs.readFile(path.join(current, "desktop-preferences.v1.json"), "utf8"), "legacy-theme");
  assert.equal(await fs.readFile(path.join(current, "tuning-draft.v1.json"), "utf8"), "current-draft");
  await assert.rejects(() => fs.access(path.join(current, "sessions", "race-a", "session.json")), /ENOENT/);
  const marker = JSON.parse(await fs.readFile(path.join(current, ".legacy-data-migration.v1.json"), "utf8"));
  assert.equal(marker.sessionsPolicy, "preserved-in-legacy-location");

  const secondRun = await migrateLegacyData({ currentDirectory: current, legacyDirectories: [legacy] });
  assert.equal(secondRun.reason, "already-checked");
});
