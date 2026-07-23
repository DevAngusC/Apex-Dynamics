"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { app, BrowserWindow, ipcMain, WebContentsView } = require("electron");
const { createViewRouter } = require("../src/main/view-router");

app.commandLine.appendSwitch("disable-gpu");
app.setPath("userData", path.join(app.getPath("temp"), `fh6-integration-${process.pid}`));

app.whenReady().then(async () => {
  const preload = path.join(__dirname, "../src/preload/telemetry-api.js");
  const window = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  const tuningView = createView(preload);
  const telemetryView = createView(preload);
  window.contentView.addChildView(tuningView);
  window.contentView.addChildView(telemetryView);
  let shellHeight = 76;
  let theme = "dark";
  let controlDevice = "wheel";
  let savedDraft = null;
  let vehicleProfiles = [];
  const profileRevisions = new Map();
  let activeProfileId = null;
  let telemetryProfileLink = null;
  let uiSettings = {
    scale: 0.9,
    density: "compact",
    helpMode: "hover",
    widgetLayouts: {
      live: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} },
      review: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} }
    }
  };

  const layout = () => {
    const bounds = window.getContentBounds();
    const contentBounds = { x: 0, y: shellHeight, width: bounds.width, height: Math.max(1, bounds.height - shellHeight) };
    tuningView.setBounds(contentBounds);
    telemetryView.setBounds(contentBounds);
  };
  const broadcastTheme = () => {
    for (const contents of [window.webContents, tuningView.webContents, telemetryView.webContents]) {
      contents.send("app:theme-changed", theme);
    }
  };
  const broadcastControlDevice = () => {
    for (const contents of [window.webContents, tuningView.webContents, telemetryView.webContents]) {
      contents.send("app:control-device-changed", controlDevice);
    }
  };
  const broadcastUiSettings = () => {
    for (const contents of [window.webContents, tuningView.webContents, telemetryView.webContents]) {
      contents.send("app:ui-settings-changed", uiSettings);
    }
  };
  const vehicleContext = () => {
    const profile = vehicleProfiles.find((item) => item.id === telemetryProfileLink?.profileId);
    return {
      linkStatus: profile ? "manual-unverified" : "detached",
      linkedProfile: profile ? { id: profile.id, name: profile.name, linkedRevisionId: telemetryProfileLink?.revisionId } : null,
      linkedRevision: telemetryProfileLink?.revisionId ? { revisionId: telemetryProfileLink.revisionId } : null,
      telemetryProfileLink
    };
  };
  const broadcastVehicleContext = () => {
    for (const contents of [window.webContents, tuningView.webContents, telemetryView.webContents]) {
      contents.send("app:vehicle-context-changed", vehicleContext());
    }
  };
  const router = createViewRouter({
    getMainWindow: () => window,
    getTuningView: () => tuningView,
    getTelemetryView: () => telemetryView,
    sendTo: (contents, channel, payload) => contents.send(channel, payload)
  });

  ipcMain.handle("telemetry:list-sessions", () => []);
  ipcMain.handle("telemetry:get-state", () => ({
    listener: { listening: false, connectionState: "idle" },
    autoRecord: { enabled: true, state: "idle" }
  }));
  ipcMain.handle("app:navigate", (_event, route) => router.switchRoute(route));
  ipcMain.handle("app:get-theme", () => theme);
  ipcMain.handle("app:set-theme", (_event, nextTheme) => {
    theme = nextTheme;
    broadcastTheme();
    return theme;
  });
  ipcMain.handle("app:get-control-device", () => controlDevice);
  ipcMain.handle("app:set-control-device", (_event, nextControlDevice) => {
    controlDevice = nextControlDevice;
    broadcastControlDevice();
    return controlDevice;
  });
  ipcMain.handle("app:get-ui-settings", () => uiSettings);
  ipcMain.handle("app:set-ui-settings", (_event, nextUiSettings) => {
    uiSettings = structuredClone(nextUiSettings);
    broadcastUiSettings();
    return uiSettings;
  });
  ipcMain.handle("app:open-ui-settings", () => true);
  ipcMain.handle("app:set-shell-height", (_event, height) => {
    shellHeight = Math.max(64, Math.min(168, Math.round(Number(height) || 76)));
    layout();
    return shellHeight;
  });
  ipcMain.handle("app:get-tuning-draft", () => savedDraft ? { payload: savedDraft } : null);
  ipcMain.handle("app:save-tuning-draft", (_event, payload) => {
    savedDraft = payload;
    if (!activeProfileId) {
      activeProfileId = "profile-1";
      vehicleProfiles = [{ id: activeProfileId, name: payload.vehicle?.vehicleName || "目前車輛", draft: payload, hasAppliedTune: false }];
    }
    const profile = vehicleProfiles.find((item) => item.id === activeProfileId);
    if (profile) {
      profile.draft = payload;
      profile.name = payload.vehicle?.vehicleName || profile.name;
      const applied = payload.appliedTuneRevision;
      if (applied?.revisionId) {
        const revisions = profileRevisions.get(profile.id) ?? [];
        if (!revisions.some((revision) => revision.revisionId === applied.revisionId)) {
          revisions.unshift({
            profileId: profile.id,
            revisionId: applied.revisionId,
            savedAt: applied.confirmedAt ?? new Date().toISOString(),
            snapshot: structuredClone(payload)
          });
          profileRevisions.set(profile.id, revisions);
        }
        profile.hasAppliedTune = true;
        profile.revisionCount = revisions.length;
      }
    }
    return { savedAt: new Date().toISOString(), profile: vehicleProfiles.find((profile) => profile.id === activeProfileId) };
  });
  ipcMain.handle("app:list-vehicle-profiles", () => ({ activeProfileId, profiles: vehicleProfiles }));
  ipcMain.handle("app:list-profile-revisions", (_event, profileId) => {
    const revisions = profileRevisions.get(profileId) ?? [];
    return {
      profileId,
      revisions: revisions.map((revision, index) => ({
        revisionId: revision.revisionId,
        ordinal: revisions.length - index,
        label: `版本 ${revisions.length - index}`,
        savedAt: revision.savedAt,
        note: revision.snapshot.appliedTuneRevision?.note ?? "",
        source: revision.snapshot.appliedTuneRevision?.source ?? "recommended",
        manualOverrideCount: revision.snapshot.appliedTuneRevision?.manualOverrideKeys?.length ?? 0
      }))
    };
  });
  ipcMain.handle("app:get-profile-revision", (_event, profileId, revisionId) =>
    profileRevisions.get(profileId)?.find((revision) => revision.revisionId === revisionId) ?? null
  );
  ipcMain.handle("app:get-vehicle-context", () => vehicleContext());
  ipcMain.handle("app:get-telemetry-profile-link", () => telemetryProfileLink);
  ipcMain.handle("app:set-telemetry-profile-link", (_event, request) => {
    telemetryProfileLink = request?.profileId
      ? { profileId: request.profileId, revisionId: request.revisionId ?? null, linkedAt: new Date().toISOString() }
      : null;
    broadcastVehicleContext();
    return telemetryProfileLink;
  });
  ipcMain.handle("app:create-vehicle-profile", (_event, payload) => {
    const profile = { id: `profile-${vehicleProfiles.length + 1}`, name: payload.name, draft: payload.draft, hasAppliedTune: false };
    vehicleProfiles.push(profile);
    activeProfileId = profile.id;
    return profile;
  });
  ipcMain.handle("app:select-vehicle-profile", (_event, profileId) => {
    activeProfileId = profileId;
    return vehicleProfiles.find((profile) => profile.id === profileId);
  });
  ipcMain.handle("app:bind-active-profile-to-vehicle", () => vehicleProfiles.find((profile) => profile.id === activeProfileId));

  tuningView.setVisible(false);
  telemetryView.setVisible(false);
  layout();
  await Promise.all([
    window.loadFile(path.join(__dirname, "../src/renderer/shell/index.html")),
    tuningView.webContents.loadFile(path.join(__dirname, "../src/renderer/tuning/index.html")),
    telemetryView.webContents.loadFile(path.join(__dirname, "../src/renderer/telemetry/index.html"))
  ]);
  await router.switchRoute("tuning");
  await delay(120);

  const shellState = await window.webContents.executeJavaScript(`({
    navCount: document.querySelectorAll('[data-route]').length,
    active: document.querySelector('[data-route].is-active')?.dataset.route,
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
    controlDevice: document.querySelector('#globalControlDeviceSelect')?.value,
    uiSettingsLabel: document.querySelector('#uiSettingsButton')?.textContent
  })`);
  assert.equal(shellState.navCount, 3);
  assert.equal(shellState.active, "tuning");
  assert.equal(shellState.overflow, false);
  assert.equal(shellState.controlDevice, "wheel");
  assert.match(shellState.uiSettingsLabel, /90%/);
  assert.equal(tuningView.getVisible(), true);
  assert.equal(telemetryView.getVisible(), false);

  await window.webContents.executeJavaScript(`(() => {
    const select = document.querySelector('#globalControlDeviceSelect');
    select.value = 'controller';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await delay(80);
  assert.equal(controlDevice, "controller");
  assert.equal(
    await tuningView.webContents.executeJavaScript("document.querySelector('#resultTags').textContent.includes('手把／鍵盤')"),
    true,
    "global control device did not update the tuning view"
  );

  await tuningView.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('#carWeightInput');
    input.value = '1337';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await window.webContents.executeJavaScript("document.querySelector('[data-route=\"telemetry-live\"]').click()");
  await delay(80);
  assert.equal(router.getActiveRoute(), "telemetry-live");
  assert.equal(tuningView.getVisible(), false);
  assert.equal(telemetryView.getVisible(), true);
  assert.equal(await tuningView.webContents.executeJavaScript("document.body.dataset.activeView"), "false");
  assert.equal(await telemetryView.webContents.executeJavaScript("document.body.dataset.activeView"), "true");

  await window.webContents.executeJavaScript("document.querySelector('[data-route=\"telemetry-review\"]').click()");
  await delay(80);
  const reviewActive = await telemetryView.webContents.executeJavaScript("document.querySelector('#reviewMode').classList.contains('is-active')");
  assert.equal(reviewActive, true);

  await window.webContents.executeJavaScript("document.querySelector('[data-route=\"tuning\"]').click()");
  await delay(80);
  const retainedWeight = await tuningView.webContents.executeJavaScript("document.querySelector('#carWeightInput').value");
  assert.equal(retainedWeight, "1337", "tuning state was lost while switching views");
  assert.equal(await tuningView.webContents.executeJavaScript("document.body.dataset.activeView"), "true");
  assert.equal(await telemetryView.webContents.executeJavaScript("document.body.dataset.activeView"), "false");

  await window.webContents.executeJavaScript(`(() => {
    const toggle = document.querySelector('#themeToggle');
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await delay(80);
  assert.equal(await tuningView.webContents.executeJavaScript("document.body.dataset.theme"), "light");
  assert.equal(await telemetryView.webContents.executeJavaScript("document.body.dataset.theme"), "light");

  const widgetState = await telemetryView.webContents.executeJavaScript(`(async () => {
    setMode('live');
    setLayoutEditing(true);
    cycleWidgetSize('live-data');
    const coreWidget = document.querySelector('[data-widget-id="live-core"]');
    const firstCoreField = coreWidget._fieldDefinitions[0];
    setWidgetFieldVisible('live-core', firstCoreField.key, false);
    const dataWidget = document.querySelector('[data-widget-id="live-data"]');
    const startHeight = dataWidget.getBoundingClientRect().height;
    const southHandle = dataWidget.querySelector('[data-resize-edge="s"]');
    const bounds = dataWidget.getBoundingClientRect();
    southHandle.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true,
      button: 0,
      clientX: bounds.left + bounds.width / 2,
      clientY: bounds.bottom
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: bounds.left + bounds.width / 2,
      clientY: bounds.bottom + 90
    }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    setWidgetHidden('live-wheels', true);
    await new Promise((resolve) => setTimeout(resolve, 80));
    return {
      density: document.body.dataset.density,
      hidden: document.querySelector('[data-widget-id="live-wheels"]').classList.contains('is-widget-hidden'),
      size: document.querySelector('[data-widget-id="live-data"]').classList.contains('widget-size-compact'),
      restoreCount: document.querySelectorAll('#hiddenWidgetTray [data-restore-widget]').length,
      fieldHidden: coreWidget.querySelector('[data-widget-field-key="' + firstCoreField.key + '"]').classList.contains('is-widget-field-hidden'),
      resizedHeight: dataWidget.getBoundingClientRect().height,
      startHeight
    };
  })()`);
  assert.equal(widgetState.density, "compact");
  assert.equal(widgetState.hidden, true);
  assert.equal(widgetState.size, true);
  assert.equal(widgetState.restoreCount, 1);
  assert.equal(widgetState.fieldHidden, true);
  assert.equal(
    widgetState.resizedHeight >= widgetState.startHeight + 80,
    true,
    `widget height did not follow the south resize handle: ${JSON.stringify(widgetState)}`
  );
  assert.deepEqual(uiSettings.widgetLayouts.live.hidden, ["live-wheels"]);
  assert.equal(uiSettings.widgetLayouts.live.sizes["live-data"], "compact");
  assert.equal(uiSettings.widgetLayouts.live.fields["live-core"].length, 1);
  assert.equal(uiSettings.widgetLayouts.live.dimensions["live-data"].height >= widgetState.startHeight + 80, true);

  for (const [width, height] of [[720, 640], [1024, 768], [1920, 1080], [3440, 1440]]) {
    window.setSize(width, height);
    layout();
    await delay(60);
    const headerOverflow = await window.webContents.executeJavaScript("document.documentElement.scrollWidth > innerWidth + 1");
    assert.equal(headerOverflow, false, `${width}x${height} app shell overflow`);
    if (width === 720) {
      const statusesVisible = await window.webContents.executeJavaScript(
        "Array.from(document.querySelectorAll('.status-pill')).every((element) => getComputedStyle(element).display !== 'none')"
      );
      assert.equal(statusesVisible, true, "compact layout hides connection or recording state");
    }
    const contentBounds = tuningView.getBounds();
    assert.equal(contentBounds.y >= 64, true, `${width}x${height} content overlaps the app shell`);
    assert.equal(contentBounds.height > 0, true, `${width}x${height} content view has no height`);
  }

  console.log(JSON.stringify({ routes: 3, stateRetained: true, sharedTheme: true, shellHeight }, null, 2));
  tuningView.webContents.close();
  telemetryView.webContents.close();
  window.destroy();
  app.quit();
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

function createView(preload) {
  return new WebContentsView({
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
