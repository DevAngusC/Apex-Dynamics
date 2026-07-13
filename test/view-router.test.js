"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createViewRouter, normalizeRoute, routeTitle } = require("../src/main/view-router");

test("normalizes supported routes and rejects unknown routes", () => {
  assert.equal(normalizeRoute("telemetry"), "telemetry-live");
  assert.equal(normalizeRoute("telemetry-review"), "telemetry-review");
  assert.equal(normalizeRoute("../../outside"), null);
  assert.equal(routeTitle("tuning"), "Apex Dynamics - 基礎調校");
});

test("switches visibility, broadcasts lifecycle state, and focuses the active view", async () => {
  const messages = [];
  const titles = [];
  const tuning = fakeView("tuning");
  const telemetry = fakeView("telemetry");
  const mainWindow = {
    isDestroyed: () => false,
    setTitle: (title) => titles.push(title),
    webContents: { name: "shell" }
  };
  const router = createViewRouter({
    getMainWindow: () => mainWindow,
    getTuningView: () => tuning,
    getTelemetryView: () => telemetry,
    sendTo: (contents, channel, payload) => messages.push([contents.name, channel, payload])
  });

  assert.deepEqual(await router.switchRoute("telemetry-review"), { page: "telemetry-review" });
  assert.equal(tuning.visible, false);
  assert.equal(telemetry.visible, true);
  assert.equal(telemetry.focused, true);
  assert.equal(messages.length, 3);
  assert.deepEqual(messages.map(([name]) => name), ["shell", "tuning", "telemetry"]);
  assert.equal(titles.at(-1), "Apex Dynamics - 賽事回放");
  await assert.rejects(() => router.switchRoute("bad-route"), /不支援/);
});

function fakeView(name) {
  const view = {
    visible: false,
    focused: false,
    setVisible(value) {
      this.visible = value;
    },
    webContents: {
      name,
      focus() {
        view.focused = true;
      }
    }
  };
  return view;
}
