"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { DesktopPreferencesStore } = require("../src/main/storage/desktop-preferences-store");

test("persists a shared desktop theme", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-desktop-preferences-"));
  const store = new DesktopPreferencesStore(path.join(directory, "preferences.json"));

  assert.equal(await store.getTheme(), null);
  assert.equal(await store.setTheme("light"), "light");
  assert.equal(await store.getTheme(), "light");
  assert.equal(await store.setTheme("dark"), "dark");
  assert.equal(await store.getTheme(), "dark");
  assert.equal(await store.getControlDevice(), "wheel");
  assert.equal(await store.setControlDevice("controller"), "controller");
  assert.equal(await store.getControlDevice(), "controller");
  assert.equal(await store.getTheme(), "dark");
  assert.equal(await store.setTheme("light"), "light");
  assert.equal(await store.getControlDevice(), "controller");
  assert.equal(await store.getTelemetryProfileLink(), null);
  const link = await store.setTelemetryProfileLink("profile-a");
  assert.equal(link.profileId, "profile-a");
  assert.equal(link.revisionId, null);
  assert.equal(typeof link.linkedAt, "string");
  assert.equal((await store.getTelemetryProfileLink()).profileId, "profile-a");
  const revisionLink = await store.setTelemetryProfileLink({ profileId: "profile-a", revisionId: "tune-123" });
  assert.equal(revisionLink.profileId, "profile-a");
  assert.equal(revisionLink.revisionId, "tune-123");
  assert.equal((await store.getTelemetryProfileLink()).revisionId, "tune-123");
  assert.equal(await store.setTelemetryProfileLink(null), null);
  assert.equal(await store.getTelemetryProfileLink(), null);
  assert.equal(await store.getTheme(), "light");
  assert.equal(await store.getControlDevice(), "controller");
});

test("rejects unsupported desktop themes", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-desktop-preferences-"));
  const store = new DesktopPreferencesStore(path.join(directory, "preferences.json"));

  await assert.rejects(() => store.setTheme("system"), /不支援/);
  await assert.rejects(() => store.setControlDevice("mouse"), /不支援/);
  await assert.rejects(() => store.setTelemetryProfileLink(" "), /不支援/);
});
