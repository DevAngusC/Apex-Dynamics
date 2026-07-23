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

  const defaultUi = await store.getUiSettings();
  assert.deepEqual(defaultUi, {
    scale: 0.9,
    density: "compact",
    helpMode: "hover",
    widgetLayouts: {
      live: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} },
      review: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} }
    }
  });
  const savedUi = await store.setUiSettings({
    scale: 1.15,
    density: "comfortable",
    helpMode: "hidden",
    widgetLayouts: {
      live: {
        order: ["live-wheels", "live-data", "live-core", "live-data", "../invalid"],
        hidden: ["live-core"],
        sizes: { "live-wheels": "compact", "../invalid": "wide", "live-data": "invalid" },
        dimensions: {
          "live-wheels": { columns: 5, height: 487 },
          "../invalid": { columns: 12, height: 300 }
        },
        fields: {
          "live-wheels": ["wheel-tire-temp-c", "bad/key", "wheel-tire-temp-c"]
        }
      },
      review: { order: ["review-analysis"], hidden: [], sizes: { "review-analysis": "wide" } }
    }
  });
  assert.equal(savedUi.scale, 1.15);
  assert.equal(savedUi.density, "comfortable");
  assert.equal(savedUi.helpMode, "hidden");
  assert.deepEqual(savedUi.widgetLayouts.live.order, ["live-wheels", "live-data", "live-core"]);
  assert.deepEqual(savedUi.widgetLayouts.live.hidden, ["live-core"]);
  assert.deepEqual(savedUi.widgetLayouts.live.sizes, { "live-wheels": "compact" });
  assert.deepEqual(savedUi.widgetLayouts.live.dimensions, {
    "live-wheels": { columns: 5, height: 487 }
  });
  assert.deepEqual(savedUi.widgetLayouts.live.fields, {
    "live-wheels": ["wheel-tire-temp-c"]
  });
  assert.deepEqual(await store.getUiSettings(), savedUi);
});

test("rejects unsupported desktop themes", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "fh6-desktop-preferences-"));
  const store = new DesktopPreferencesStore(path.join(directory, "preferences.json"));

  await assert.rejects(() => store.setTheme("system"), /不支援/);
  await assert.rejects(() => store.setControlDevice("mouse"), /不支援/);
  await assert.rejects(() => store.setTelemetryProfileLink(" "), /不支援/);
});
