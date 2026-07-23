"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { app, BrowserWindow, ipcMain, WebContentsView } = require("electron");

const requestedScale = Number(process.argv[2] ?? 1);
app.commandLine.appendSwitch("disable-gpu");
app.setPath("userData", path.join(app.getPath("temp"), `fh6-ui-${process.pid}`));
if (Number.isFinite(requestedScale) && requestedScale > 0 && requestedScale !== 1) {
  app.commandLine.appendSwitch("force-device-scale-factor", String(requestedScale));
}

const VIEWPORTS = [
  [720, 640],
  [1024, 768],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
  [3440, 1440]
];

app.whenReady().then(async () => {
  let requestedPage = null;
  let savedDraft = null;
  let vehicleProfiles = [];
  const profileRevisions = new Map();
  let activeProfileId = null;
  let sharedTheme = "light";
  let sharedControlDevice = "wheel";
  let telemetryProfileLink = null;
  let sharedUiSettings = {
    scale: 0.9,
    density: "compact",
    helpMode: "hover",
    widgetLayouts: {
      live: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} },
      review: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} }
    }
  };
  function rememberRevision(profile, payload) {
    const applied = payload?.appliedTuneRevision;
    if (!profile || !applied?.revisionId) return;
    const revisions = profileRevisions.get(profile.id) ?? [];
    if (!revisions.some((revision) => revision.revisionId === applied.revisionId)) {
      revisions.unshift({
        schema: "fh6-tune-telemetry.tune-revision.v1",
        profileId: profile.id,
        revisionId: applied.revisionId,
        savedAt: applied.confirmedAt ?? new Date().toISOString(),
        snapshot: structuredClone(payload)
      });
      profileRevisions.set(profile.id, revisions);
    }
    profile.revisionCount = revisions.length;
    profile.appliedRevisionId = applied.revisionId;
  }
  function revisionList(profileId) {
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
  }
  ipcMain.handle("telemetry:list-sessions", () => []);
  ipcMain.handle("telemetry:get-state", () => ({
    listener: { listening: false, connectionState: "idle" },
    autoRecord: { enabled: true, state: "idle" }
  }));
  ipcMain.handle("app:navigate", (_event, page) => {
    requestedPage = page;
    return { page };
  });
  ipcMain.handle("app:get-theme", () => sharedTheme);
  ipcMain.handle("app:set-theme", (_event, theme) => {
    sharedTheme = theme;
    return theme;
  });
  ipcMain.handle("app:get-control-device", () => sharedControlDevice);
  ipcMain.handle("app:set-control-device", (event, controlDevice) => {
    sharedControlDevice = controlDevice;
    event.sender.send("app:control-device-changed", controlDevice);
    return controlDevice;
  });
  ipcMain.handle("app:get-ui-settings", () => sharedUiSettings);
  ipcMain.handle("app:set-ui-settings", (event, uiSettings) => {
    sharedUiSettings = structuredClone(uiSettings);
    event.sender.send("app:ui-settings-changed", sharedUiSettings);
    return sharedUiSettings;
  });
  ipcMain.handle("app:open-ui-settings", () => true);
  ipcMain.handle("app:set-shell-height", (_event, height) => height);
  ipcMain.handle("app:get-tuning-draft", () => savedDraft ? { payload: savedDraft } : null);
  ipcMain.handle("app:save-tuning-draft", (_event, payload) => {
    savedDraft = payload;
    let profile = vehicleProfiles.find((item) => item.id === activeProfileId);
    if (!profile) {
      activeProfileId = "profile-1";
      profile = { id: activeProfileId, name: payload.vehicle?.vehicleName || "目前車輛", draft: payload, hasAppliedTune: false };
      vehicleProfiles.push(profile);
    } else {
      profile.draft = payload;
      profile.name = payload.vehicle?.vehicleName || profile.name;
      profile.hasAppliedTune = Boolean(payload.appliedTuneRevision?.revisionId);
    }
    rememberRevision(profile, payload);
    return { savedAt: new Date().toISOString(), profile };
  });
  ipcMain.handle("app:list-vehicle-profiles", () => ({ activeProfileId, profiles: vehicleProfiles }));
  ipcMain.handle("app:list-profile-revisions", (_event, profileId) => revisionList(profileId));
  ipcMain.handle("app:get-profile-revision", (_event, profileId, revisionId) =>
    profileRevisions.get(profileId)?.find((revision) => revision.revisionId === revisionId) ?? null
  );
  ipcMain.handle("app:get-vehicle-context", () => mockVehicleContext());
  ipcMain.handle("app:get-telemetry-profile-link", () => telemetryProfileLink);
  ipcMain.handle("app:set-telemetry-profile-link", (event, request) => {
    telemetryProfileLink = request?.profileId
      ? { profileId: request.profileId, revisionId: request.revisionId ?? null, linkedAt: new Date().toISOString() }
      : null;
    event.sender.send("app:vehicle-context-changed", mockVehicleContext());
    return telemetryProfileLink;
  });
  ipcMain.handle("app:create-vehicle-profile", (_event, payload) => {
    const profile = { id: `profile-${vehicleProfiles.length + 1}`, name: payload.name, draft: payload.draft, hasAppliedTune: false };
    vehicleProfiles.push(profile);
    activeProfileId = profile.id;
    savedDraft = payload.draft;
    return profile;
  });
  ipcMain.handle("app:select-vehicle-profile", (_event, profileId) => {
    activeProfileId = profileId;
    const profile = vehicleProfiles.find((item) => item.id === profileId);
    savedDraft = profile?.draft ?? savedDraft;
    return profile;
  });
  ipcMain.handle("app:bind-active-profile-to-vehicle", () => vehicleProfiles.find((profile) => profile.id === activeProfileId));
  function mockVehicleContext() {
    const profile = vehicleProfiles.find((item) => item.id === telemetryProfileLink?.profileId);
    return {
      linkStatus: profile ? "manual-unverified" : "detached",
      linkedProfile: profile ? { id: profile.id, name: profile.name, linkedRevisionId: telemetryProfileLink?.revisionId } : null,
      linkedRevision: telemetryProfileLink?.revisionId ? { revisionId: telemetryProfileLink.revisionId } : null,
      telemetryProfileLink
    };
  }
  const window = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    minWidth: 0,
    minHeight: 0,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "../src/preload/telemetry-api.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  window.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: 720, height: 640 });
  await view.webContents.loadFile(path.join(__dirname, "../src/renderer/shell/index.html"));
  view.webContents.debugger.attach("1.3");
  await emulateViewport(view, 1440, 900, requestedScale);
  await delay(80);
  const shellLayout = await view.webContents.executeJavaScript(`({
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: innerWidth,
    navCount: document.querySelectorAll('[data-route]').length,
    headerHeight: document.querySelector('#appHeader').getBoundingClientRect().height
  })`);
  assert.equal(shellLayout.scrollWidth <= shellLayout.viewportWidth + 1, true, "app shell has horizontal overflow");
  assert.equal(shellLayout.navCount, 3, "app shell does not expose three primary routes");
  assert.equal(shellLayout.headerHeight >= 64, true, "app shell header is too short");
  await view.webContents.executeJavaScript("document.querySelector('[data-route=\"telemetry-live\"]').click()");
  await delay(20);
  assert.equal(requestedPage, "telemetry-live", "app shell did not request the live telemetry route");

  await view.webContents.loadFile(path.join(__dirname, "../src/renderer/telemetry/index.html"));
  await delay(80);
  const initialTelemetryTheme = await view.webContents.executeJavaScript(`({
    theme: document.body.dataset.theme,
    panel: getComputedStyle(document.body).getPropertyValue('--panel').trim(),
    managementControls: ['#sessionSearchInput', '#sessionVisibilityFilter', '#archiveSessionButton', '#deleteSessionButton', '#modificationDirectionInput', '#playReplayButton']
      .filter((selector) => document.querySelector(selector)).length
  })`);
  assert.equal(initialTelemetryTheme.theme, "light", "telemetry page did not load the shared light theme");
  assert.equal(initialTelemetryTheme.panel, "#ffffff", "telemetry light palette does not match the tuning tool");
  assert.equal(initialTelemetryTheme.managementControls, 6, "telemetry review management controls are incomplete");
  const modularEditorUi = await view.webContents.executeJavaScript(`(() => {
    setMode('live');
    state.uiSettings.widgetLayouts.live = {
      order: ['live-core', 'live-data', 'live-wheels'],
      hidden: [],
      sizes: {},
      dimensions: {
        'live-core': { columns: 3, height: null },
        'live-data': { columns: 4, height: null },
        'live-wheels': { columns: 4, height: null }
      },
      fields: {}
    };
    applyWidgetLayout();
    setLayoutEditing(true);
    openWidgetFieldDialog('live-core');
    const visibleWidgets = [...document.querySelectorAll('#liveMode ~ .dashboard-grid > [data-widget-id]')]
      .filter((widget) => getComputedStyle(widget).display !== 'none');
    const result = {
      handleCounts: visibleWidgets.map((widget) => widget.querySelectorAll('[data-resize-edge]').length),
      directZoneChildren: visibleWidgets.every((widget) => widget.parentElement.matches('[data-widget-zone]')),
      fieldCount: document.querySelectorAll('#widgetFieldList input').length,
      horizontalOverflow: visibleWidgets.some((widget) => widget.scrollWidth > widget.clientWidth + 1),
      overflowDetails: visibleWidgets.map((widget) => ({
        id: widget.dataset.widgetId,
        clientWidth: widget.clientWidth,
        scrollWidth: widget.scrollWidth
      })),
      columns: Object.fromEntries(visibleWidgets.map((widget) => [widget.dataset.widgetId, widget.dataset.widgetColumns]))
    };
    document.querySelector('#widgetFieldDialog').close();
    setLayoutEditing(false);
    resetCurrentWidgetLayout();
    return result;
  })()`);
  assert.deepEqual(modularEditorUi.handleCounts, [8, 8, 8], "each live widget must expose four edges and four corners");
  assert.equal(modularEditorUi.directZoneChildren, true, "live widgets are not in the shared resize grid");
  assert.equal(modularEditorUi.fieldCount, 8, "core telemetry field controls are incomplete");
  assert.equal(
    modularEditorUi.horizontalOverflow,
    false,
    `narrow live widgets overflow horizontally: ${JSON.stringify(modularEditorUi.overflowDetails)}`
  );
  assert.deepEqual(modularEditorUi.columns, {
    "live-core": "3",
    "live-data": "4",
    "live-wheels": "4"
  });
  const telemetryLinkUi = await view.webContents.executeJavaScript(`(async () => {
    const confirmedAt = new Date().toISOString();
    const draft = {
      vehicle: { vehicleName: 'Manual Test Car' },
      appliedTuneRevision: { revisionId: 'tune-test', confirmedAt, source: 'recommended', gameValues: {}, gearbox: {} }
    };
    await desktopApi.createVehicleProfile({ name: 'Manual Test Car', draft });
    await desktopApi.saveTuningDraft(draft);
    await refreshVehicleProfiles();
    const select = document.querySelector('#telemetryProfileSelect');
    select.value = 'profile-1::tune-test';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await attachTelemetryProfile();
    const attached = {
      selected: select.value,
      status: document.querySelector('#telemetryLinkStatus').textContent,
      detachEnabled: !document.querySelector('#detachTelemetryProfileButton').disabled
    };
    await detachTelemetryProfile();
    return {
      attached,
      detachedStatus: document.querySelector('#telemetryLinkStatus').textContent,
      persistedLink: await desktopApi.getTelemetryProfileLink()
    };
  })()`);
  assert.equal(telemetryLinkUi.attached.selected, "profile-1::tune-test");
  assert.match(telemetryLinkUi.attached.status, /已掛鉤.*Manual Test Car/);
  assert.equal(telemetryLinkUi.attached.detachEnabled, true);
  assert.match(telemetryLinkUi.detachedStatus, /未掛鉤/);
  assert.equal(telemetryLinkUi.persistedLink, null);
  vehicleProfiles = [];
  profileRevisions.clear();
  activeProfileId = null;
  savedDraft = null;
  telemetryProfileLink = null;
  const reviewUi = await view.webContents.executeJavaScript(`(() => {
    const session = {
      id: 'review-test',
      directory: 'C:/review-test',
      endedAt: '2026-07-11T01:05:00.000Z',
      sampleCount: 1000,
      metadata: {
        analysisSchema: 'fh6-tune-helper.telemetry.summary.v5',
        quality: { analysisStatus: 'ready', confidence: 'medium', confidenceScore: 62 },
        review: { trackName: 'Test Route', testPurpose: 'Corner exit' },
        tuningContext: { snapshot: {
          vehicle: { vehicleName: 'Test Car' },
          appliedTuneRevision: { revisionId: 'tune-review-test', values: { tireFront: 1.9, finalDrive: 3.7 } }
        } }
      },
      summary: { quality: { analysisStatus: 'ready', confidence: 'medium', confidenceScore: 62 } }
    };
    state.sessions = [{ ...session, sizeBytes: 10485760 }];
    state.loadedSessionId = session.id;
    updateSession(session);
    setMode('review');
    const frame = emptyFrame();
    frame.sourceIndex = 0;
    frame.elapsedMs = 0;
    setReplay({ sourceSampleCount: 100, frames: [frame], laps: [], channels: {}, bounds: null, elevationBounds: null });
    renderFindings([{ title: '彎中轉向不足', detail: '測試事件', suggestedArea: '前防傾桿', severity: 'warn', eventCount: 1, evidence: [{ startSourceIndex: 0 }] }]);
    return {
      vehicle: document.querySelector('#contextVehicleValue').textContent,
      tuneStatus: document.querySelector('#tuningContextStatus').textContent,
      tuneValues: document.querySelectorAll('#tuningContextValues > div').length,
      eventMarkers: document.querySelectorAll('#eventMarkers .event-marker').length
    };
  })()`);
  assert.equal(reviewUi.vehicle, "Test Car");
  assert.match(reviewUi.tuneStatus, /已確認套用/);
  assert.equal(reviewUi.tuneValues >= 2, true);
  assert.equal(reviewUi.eventMarkers, 1);

  const replayFocusUi = await view.webContents.executeJavaScript(`(() => {
    const frames = Array.from({ length: 180 }, (_, index) => {
      const frame = emptyFrame();
      const angle = index / 179 * Math.PI * 2;
      frame.sourceIndex = index * 10;
      frame.elapsedMs = index * 100;
      frame.lapNumber = 1;
      frame.position = { x: Math.cos(angle) * 100, y: Math.sin(angle) * 4, z: Math.sin(angle) * 100 };
      frame.orientation = { yaw: angle, pitch: 0, roll: 0 };
      frame.motion.speedKph = 85;
      frame.motion.accelerationG = { x: 0.55, y: 0, z: 0 };
      frame.inputs.steerPct = 38;
      return frame;
    });
    const evidence = Array.from({ length: 60 }, (_, index) => ({
      startSourceIndex: 80 + index * 20,
      endSourceIndex: 95 + index * 20
    }));
    setReplay({
      sourceSampleCount: 1800,
      frames,
      laps: [{ label: 'Lap 1', lapNumber: 1, startFrame: 0, endFrame: 179, startElapsedMs: 0, endElapsedMs: 17900, durationSeconds: 17.9 }],
      channels: { position: true, elevation: true },
      bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
      elevationBounds: { minY: -4, maxY: 4, deltaM: 8 },
      trackAnalysis: {
        status: 'ready',
        scope: { label: 'Lap 1' },
        analyzedDistanceM: 628.3,
        coverageRatio: 0.96,
        confidence: 'medium',
        straight: { distanceM: 220, ratio: 0.35 },
        corners: {
          distanceM: 408.3,
          ratio: 0.65,
          dominantType: 'medium',
          types: {
            large: { count: 2, distanceM: 90, ratio: 0.22 },
            medium: { count: 5, distanceM: 220, ratio: 0.54 },
            small: { count: 3, distanceM: 98.3, ratio: 0.24 }
          }
        }
      }
    });
    renderFindings([{
      title: '高密度測試事件',
      detail: '驗證事件群組與地圖聚焦',
      suggestedArea: '懸吊',
      severity: 'warn',
      eventCount: evidence.length,
      evidence
    }]);
    const rawEvents = visibleEvidenceEvents();
    const fullBounds = currentReplayMapBounds();
    jumpToEvidenceEvent(rawEvents[0]);
    const focusedBounds = state.mapView.bounds;
    const focusState = {
      mode: state.mapView.mode,
      resetVisible: !document.querySelector('#resetMapViewButton').hidden,
      focusStatus: document.querySelector('#mapFocusStatus').textContent,
      focusedSpan: focusedBounds ? focusedBounds.maxX - focusedBounds.minX : Infinity
    };
    const rail = document.querySelector('.event-rail').getBoundingClientRect();
    const replayPanel = document.querySelector('.replay-panel').getBoundingClientRect();
    const markerBounds = Array.from(document.querySelectorAll('#eventMarkers .event-marker')).map((marker) => marker.getBoundingClientRect());
    const markerRail = document.querySelector('#eventMarkers').getBoundingClientRect();
    const result = {
      rawEventCount: rawEvents.length,
      renderedMarkerCount: markerBounds.length,
      cornerOptions: document.querySelectorAll('#mapFocusSelect optgroup:first-of-type option').length,
      focusState,
      fullSpan: fullBounds.maxX - fullBounds.minX,
      railInsideReplay: rail.left >= replayPanel.left - 1 && rail.right <= replayPanel.right + 1,
      markersInsideRail: markerBounds.every((marker) => marker.left >= markerRail.left - 1 && marker.right <= markerRail.right + 1),
      trackAnalysis: {
        balance: document.querySelector('#trackBalanceValue').textContent,
        dominant: document.querySelector('#dominantCornerValue').textContent,
        counts: document.querySelector('#cornerCountsValue').textContent,
        confidence: document.querySelector('#trackConfidenceValue').textContent
      }
    };
    resetMapView();
    result.resetMode = state.mapView.mode;
    result.resetButtonHidden = document.querySelector('#resetMapViewButton').hidden;
    return result;
  })()`);
  assert.equal(replayFocusUi.rawEventCount, 60, "dense event fixture is incomplete");
  assert.equal(replayFocusUi.renderedMarkerCount < replayFocusUi.rawEventCount, true, "dense events were not clustered");
  assert.equal(replayFocusUi.cornerOptions >= 1, true, "corner detection did not expose a map focus option");
  assert.equal(replayFocusUi.railInsideReplay, true, "event rail exceeds the independent replay workspace");
  assert.equal(replayFocusUi.markersInsideRail, true, "event markers extend outside their rail");
  assert.deepEqual(replayFocusUi.trackAnalysis, {
    balance: "35% / 65%",
    dominant: "中彎",
    counts: "大 2 · 中 5 · 小 3",
    confidence: "中 · 覆蓋 96%"
  });
  assert.equal(replayFocusUi.focusState.mode, "event", "event jump did not focus the map");
  assert.equal(replayFocusUi.focusState.resetVisible, true, "full-track reset is hidden while the map is focused");
  assert.equal(replayFocusUi.focusState.focusedSpan < replayFocusUi.fullSpan, true, "event focus did not reduce the map viewport");
  assert.equal(replayFocusUi.resetMode, "full", "map reset did not restore the full-track state");
  assert.equal(replayFocusUi.resetButtonHidden, true, "map reset button remains visible after reset");

  const results = [];
  for (const [width, height] of VIEWPORTS) {
    await emulateViewport(view, width, height, requestedScale);
    const layout = await view.webContents.executeJavaScript(`(() => {
      const rect = (selector) => {
        const value = document.querySelector(selector)?.getBoundingClientRect();
        return value ? { x: value.x, y: value.y, width: value.width, height: value.height, right: value.right, bottom: value.bottom } : null;
      };
      const visibleDetails = Array.from(document.querySelectorAll('[data-detail-panel]'))
        .filter((element) => getComputedStyle(element).display !== 'none').length;
      return {
        viewport: { width: innerWidth, height: innerHeight },
        devicePixelRatio,
        scrollWidth: document.documentElement.scrollWidth,
        shell: rect('.shell'),
        map: rect('.track-wrap'),
        eventRail: rect('.event-rail'),
        trackAnalysis: rect('.track-analysis'),
        telemetryLinkBar: rect('.telemetry-link-bar'),
        dataPanel: rect('.data-panel'),
        replayPanel: rect('.replay-panel'),
        dashboardDisplay: getComputedStyle(document.querySelector('.dashboard-grid')).display,
        eventMarkerRail: rect('#eventMarkers'),
        eventMarkers: Array.from(document.querySelectorAll('#eventMarkers .event-marker')).map((element) => {
          const value = element.getBoundingClientRect();
          return { left: value.left, right: value.right };
        }),
        quickStats: rect('.quick-stats'),
        detailTabsVisible: getComputedStyle(document.querySelector('.detail-tabs')).display !== 'none',
        visibleDetails,
        widgetOverflow: [...document.querySelectorAll('[data-widget-id]')]
          .filter((widget) => getComputedStyle(widget).display !== 'none')
          .some((widget) => widget.scrollWidth > widget.clientWidth + 1)
      };
    })()`);

    assert.equal(layout.scrollWidth <= layout.viewport.width + 1, true, `${width}x${height} has horizontal overflow`);
    assert.equal(Math.abs(layout.viewport.width - width) <= 1, true, `${width}x${height} width emulation did not apply`);
    assert.equal(layout.viewport.height, height, `${width}x${height} height emulation did not apply`);
    assert.equal(Math.abs(layout.devicePixelRatio - requestedScale) < 0.02, true, `${requestedScale}x scale did not apply`);
    assert.equal(layout.shell.right <= layout.viewport.width + 1, true, `${width}x${height} shell exceeds viewport`);
    assert.equal(layout.trackAnalysis.right <= layout.viewport.width + 1, true, `${width}x${height} track analysis exceeds viewport`);
    assert.equal(layout.telemetryLinkBar.right <= layout.viewport.width + 1, true, `${width}x${height} telemetry link bar exceeds viewport`);
    assert.equal(
      layout.eventRail.x >= layout.replayPanel.x - 1 && layout.eventRail.right <= layout.replayPanel.right + 1,
      true,
      `${width}x${height} event rail exceeds replay workspace: ${JSON.stringify({ eventRail: layout.eventRail, replayPanel: layout.replayPanel })}`
    );
    assert.equal(layout.dashboardDisplay, "none", `${width}x${height} review mode still renders the live dashboard`);
    assert.equal(layout.widgetOverflow, false, `${width}x${height} contains a horizontally overflowing widget`);
    assert.equal(
      layout.eventMarkers.every((marker) => marker.left >= layout.eventMarkerRail.x - 1 && marker.right <= layout.eventMarkerRail.right + 1),
      true,
      `${width}x${height} event markers overflow their rail: ${JSON.stringify({ rail: layout.eventMarkerRail, markers: layout.eventMarkers })}`
    );
    const mapRatio = layout.map.width / layout.map.height;
    assert.equal(mapRatio > 1.95 && mapRatio < 2.05, true, `${width}x${height} replay map is not compact 2:1`);
    if (layout.viewport.width < 980) {
      assert.equal(layout.detailTabsVisible, true, `${width}x${height} compact tabs are hidden`);
      assert.equal(layout.visibleDetails, 1, `${width}x${height} shows too many detail panels`);
    } else {
      assert.equal(layout.detailTabsVisible, false, `${width}x${height} compact tabs are visible`);
      assert.equal(layout.visibleDetails, 4, `${width}x${height} hides desktop detail panels`);
    }
    results.push({ requested: `${width}x${height}`, ...layout.viewport, mapRatio: Number(mapRatio.toFixed(3)) });
  }

  sharedTheme = "dark";
  await view.webContents.loadFile(path.join(__dirname, "../src/renderer/tuning/index.html"));
  await waitFor(
    () => view.webContents.executeJavaScript("typeof desktopRuntime === 'object' && desktopRuntime.ready"),
    "tuning desktop integration did not become ready"
  );
  assert.equal(await view.webContents.executeJavaScript("document.body.dataset.theme"), "dark", "tuning page did not inherit telemetry dark mode");
  const tuningResults = [];
  for (const [width, height] of VIEWPORTS) {
    await emulateViewport(view, width, height, requestedScale);
    const layout = await view.webContents.executeJavaScript(`(() => {
      const toolbar = document.querySelector('.topbar')?.getBoundingClientRect();
      return {
        viewport: { width: innerWidth, height: innerHeight },
        devicePixelRatio,
        scrollWidth: document.documentElement.scrollWidth,
        toolbar: toolbar ? { x: toolbar.x, width: toolbar.width, right: toolbar.right } : null,
        integrationBarVisible: Boolean(document.querySelector('#desktopIntegrationBar')?.offsetParent),
        themeToggleVisible: Boolean(document.querySelector('#themeToggle')?.offsetParent)
      };
    })()`);
    assert.equal(layout.scrollWidth <= layout.viewport.width + 1, true, `${width}x${height} tuning page has horizontal overflow`);
    assert.equal(Math.abs(layout.viewport.width - width) <= 1, true, `${width}x${height} tuning width emulation did not apply`);
    assert.equal(layout.viewport.height, height, `${width}x${height} tuning height emulation did not apply`);
    assert.equal(Math.abs(layout.devicePixelRatio - requestedScale) < 0.02, true, `${requestedScale}x tuning scale did not apply`);
    assert.equal(layout.toolbar.right <= layout.viewport.width + 1, true, `${width}x${height} tuning toolbar exceeds viewport`);
    assert.equal(layout.integrationBarVisible, false, `${width}x${height} shows the legacy desktop integration bar`);
    assert.equal(layout.themeToggleVisible, false, `${width}x${height} shows a duplicate theme toggle`);
    tuningResults.push({ requested: `${width}x${height}`, ...layout.viewport });
  }

  await view.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('#carWeightInput');
    input.value = '1337';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor(() => savedDraft?.vehicle?.carWeight === 1337, "tuning draft save did not complete");
  const draftDebug = await view.webContents.executeJavaScript(`({
    inputValue: document.querySelector('#carWeightInput')?.value,
    desktopApi: Boolean(window.fh6Desktop),
    viewRuntime: Boolean(window.fh6ViewRuntime),
    saveFunction: typeof saveDesktopDraft,
    desktopReady: typeof desktopRuntime === 'object' ? desktopRuntime.ready : null,
    saveTimerActive: typeof desktopRuntime === 'object' ? Boolean(desktopRuntime.saveTimer) : null
  })`);
  assert.equal(
    savedDraft?.vehicle?.carWeight,
    1337,
    `tuning draft did not auto-save the edited vehicle weight: ${JSON.stringify(draftDebug)}`
  );
  await waitFor(() => Number.isFinite(savedDraft?.recommendedTune?.gameValues?.diffRearAccel), "wheel recommendation was not saved");
  const wheelTune = { ...savedDraft.recommendedTune.gameValues };
  await view.webContents.executeJavaScript("window.fh6Desktop.setControlDevice('controller')");
  await waitFor(
    () => sharedControlDevice === "controller" && savedDraft?.recommendedTune?.gameValues?.diffRearAccel > wheelTune.diffRearAccel,
    "global controller profile did not update the recommendation"
  );
  const controllerTune = { ...savedDraft.recommendedTune.gameValues };
  assert.equal(wheelTune.diffFrontAccel < controllerTune.diffFrontAccel, true, "wheel profile did not lower front acceleration lock");
  assert.equal(wheelTune.diffRearAccel < controllerTune.diffRearAccel, true, "wheel profile did not lower rear acceleration lock");
  assert.equal(wheelTune.finalDrive < controllerTune.finalDrive, true, "wheel profile did not lengthen final drive");
  await view.webContents.executeJavaScript("window.fh6Desktop.setControlDevice('wheel')");
  await waitFor(
    () => sharedControlDevice === "wheel" && savedDraft?.recommendedTune?.gameValues?.diffRearAccel === wheelTune.diffRearAccel,
    "global wheel profile was not restored"
  );
  assert.equal(savedDraft?.config?.controlDevice, undefined, "control device was still stored in the vehicle profile");
  await emulateViewport(view, 720, 640, requestedScale);
  await view.webContents.executeJavaScript("document.querySelector('#prepareTestButton').click()");
  await waitFor(
    async () => view.webContents.executeJavaScript("document.querySelector('#prepareTestDialog').open"),
    "prepare test dialog did not open"
  );
  const prepareDialogLayout = await view.webContents.executeJavaScript(`(() => {
    const dialog = document.querySelector('#prepareTestDialog');
    const bounds = dialog.getBoundingClientRect();
    return { left: bounds.left, right: bounds.right, width: bounds.width, scrollWidth: dialog.scrollWidth };
  })()`);
  assert.equal(prepareDialogLayout.left >= -1 && prepareDialogLayout.right <= 721, true, "prepare test dialog exceeds compact viewport");
  assert.equal(prepareDialogLayout.scrollWidth <= prepareDialogLayout.width + 1, true, "prepare test dialog has horizontal overflow");
  await view.webContents.executeJavaScript("document.querySelector('#confirmAppliedTuneButton').click()");
  await waitFor(() => Boolean(savedDraft?.appliedTuneRevision?.revisionId), "applied tune revision was not saved");
  await waitFor(
    async () => view.webContents.executeJavaScript("!document.querySelector('#prepareTestDialog').open"),
    "prepare test dialog did not close after confirmation"
  );
  await view.webContents.executeJavaScript("document.querySelector('#vehicleManagerButton').click()");
  await waitFor(
    async () => view.webContents.executeJavaScript("document.querySelector('#vehicleManagerDialog').open"),
    "vehicle manager did not open"
  );
  const vehicleManagerLayout = await view.webContents.executeJavaScript(`(() => {
    const dialog = document.querySelector('#vehicleManagerDialog');
    const bounds = dialog.getBoundingClientRect();
    return {
      left: bounds.left,
      right: bounds.right,
      width: bounds.width,
      scrollWidth: dialog.scrollWidth,
      versionCount: document.querySelectorAll('.version-history-item').length,
      currentBadge: document.querySelectorAll('.version-badge.is-current').length,
      telemetryBadge: document.querySelectorAll('.version-badge.is-telemetry').length
    };
  })()`);
  assert.equal(vehicleManagerLayout.left >= -1 && vehicleManagerLayout.right <= 721, true, "vehicle manager exceeds compact viewport");
  assert.equal(vehicleManagerLayout.scrollWidth <= vehicleManagerLayout.width + 1, true, "vehicle manager has horizontal overflow");
  assert.equal(vehicleManagerLayout.versionCount, 1, "confirmed tune version is missing from vehicle manager");
  assert.equal(vehicleManagerLayout.currentBadge, 1, "vehicle manager does not identify the installed version");
  assert.equal(vehicleManagerLayout.telemetryBadge, 1, "vehicle manager does not identify the telemetry version");
  await view.webContents.executeJavaScript("document.querySelector('#vehicleManagerDialog').close()");
  const revisionCountBeforeReuse = profileRevisions.get("profile-1")?.length ?? 0;
  await view.webContents.executeJavaScript("document.querySelector('#prepareTestButton').click()");
  await waitFor(
    async () => view.webContents.executeJavaScript("document.querySelector('#prepareTestDialog').open"),
    "reuse prepare test dialog did not open"
  );
  const reuseState = await view.webContents.executeJavaScript(`({
    difference: document.querySelector('#prepareDifferenceSummary').textContent,
    noteDisabled: document.querySelector('#prepareTuneNote').disabled,
    confirmLabel: document.querySelector('#confirmAppliedTuneButton').textContent
  })`);
  assert.match(reuseState.difference, /無變更，沿用/);
  assert.equal(reuseState.noteDisabled, true, "unchanged tune still allows a duplicate version note");
  assert.equal(reuseState.confirmLabel, "沿用目前版本");
  await view.webContents.executeJavaScript("document.querySelector('#confirmAppliedTuneButton').click()");
  await waitFor(
    async () => view.webContents.executeJavaScript("!document.querySelector('#prepareTestDialog').open"),
    "reuse prepare test dialog did not close"
  );
  assert.equal(profileRevisions.get("profile-1")?.length ?? 0, revisionCountBeforeReuse, "unchanged tune created a duplicate version");
  assert.equal(Number.isFinite(savedDraft?.recommendedTune?.values?.finalDrive), true, "recommended tune snapshot is missing");
  assert.equal(Number.isFinite(savedDraft?.appliedTuneRevision?.values?.finalDrive), true, "applied tune snapshot is missing");
  assert.equal(Number.isFinite(savedDraft?.appliedTuneRevision?.gameValues?.arbFront), true, "game-facing tune values are missing");

  await view.webContents.loadFile(path.join(__dirname, "../src/renderer/tuning/index.html"));
  await delay(120);
  const restoredWeight = await view.webContents.executeJavaScript("document.querySelector('#carWeightInput').value");
  assert.equal(restoredWeight, "1337", "tuning draft did not restore after reloading the page");

  await view.webContents.executeJavaScript("document.querySelector('#startTestButton').click()");
  await waitFor(async () => view.webContents.executeJavaScript("Boolean(document.querySelector('#manualTunePanel:not(.is-hidden)'))"), "manual tune editor did not open");
  for (const [width, height] of VIEWPORTS) {
    await emulateViewport(view, width, height, requestedScale);
    const manualLayout = await view.webContents.executeJavaScript(`(() => {
      const panel = document.querySelector('#manualTunePanel')?.getBoundingClientRect();
      const fields = [...document.querySelectorAll('.manual-tune-field')].map((field) => field.getBoundingClientRect());
      return {
        viewportWidth: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        panelRight: panel?.right ?? 0,
        maxFieldRight: Math.max(0, ...fields.map((field) => field.right))
      };
    })()`);
    assert.equal(manualLayout.scrollWidth <= manualLayout.viewportWidth + 1, true, `${width}x${height} manual tune page has horizontal overflow`);
    assert.equal(manualLayout.panelRight <= manualLayout.viewportWidth + 1, true, `${width}x${height} manual tune panel exceeds viewport`);
    assert.equal(manualLayout.maxFieldRight <= manualLayout.viewportWidth + 1, true, `${width}x${height} manual tune fields exceed viewport`);
  }
  const manualRecommendationBefore = await view.webContents.executeJavaScript(`(() => ({
    arbRear: document.querySelector('[data-manual-tune-key="arbRear"]').value,
    springFront: document.querySelector('[data-manual-tune-key="springFront"]').value
  }))()`);
  await view.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('[data-manual-tune-key="arbFront"]');
    input.value = '42.5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor(() => savedDraft?.manualTune?.gameValues?.arbFront === 42.5, "manual tune value was not saved");
  const manualRecalculationState = await view.webContents.executeJavaScript(`(() => ({
    lockedCount: document.querySelectorAll('.manual-tune-field.is-custom').length,
    linkedCount: document.querySelectorAll('.manual-tune-field.is-linked').length,
    arbRear: document.querySelector('[data-manual-tune-key="arbRear"]').value,
    springFront: document.querySelector('[data-manual-tune-key="springFront"]').value,
    linkedHint: document.querySelector('[data-manual-tune-hint="arbRear"]').textContent,
    status: document.querySelector('#manualTuneStatus').textContent,
    unlockVisible: getComputedStyle(document.querySelector('[data-manual-tune-unlock="arbFront"]')).visibility
  }))()`);
  assert.equal(manualRecalculationState.lockedCount, 1, "manual input was not treated as a locked value");
  assert.equal(manualRecalculationState.linkedCount > 0, true, "manual input did not produce linked recommendations");
  assert.notEqual(manualRecalculationState.arbRear, manualRecommendationBefore.arbRear, "rear anti-roll recommendation did not react to the locked front value");
  assert.notEqual(manualRecalculationState.springFront, manualRecommendationBefore.springFront, "front spring recommendation did not react to the locked anti-roll value");
  assert.match(manualRecalculationState.linkedHint, /連動建議.*前防傾桿/);
  assert.match(manualRecalculationState.status, /已鎖定 1 項.*連動調整/);
  assert.equal(manualRecalculationState.unlockVisible, "visible", "locked value cannot be unlocked from the editor");
  assert.equal(savedDraft?.manualTune?.recalculationVersion, "linked-v1", "manual recalculation version was not saved");
  assert.equal(savedDraft?.manualTune?.linkedRecommendationKeys?.includes("arbRear"), true, "linked recommendation keys were not saved");
  await view.webContents.executeJavaScript("document.querySelector('#prepareTestButton').click()");
  await waitFor(
    async () => view.webContents.executeJavaScript("document.querySelector('#prepareTestDialog').open"),
    "manual prepare test dialog did not open"
  );
  await view.webContents.executeJavaScript("document.querySelector('#confirmAppliedTuneButton').click()");
  await waitFor(
    () => savedDraft?.appliedTuneRevision?.source === "manual" && savedDraft?.appliedTuneRevision?.gameValues?.arbFront === 42.5,
    "manual tune was not captured as the applied telemetry revision"
  );
  assert.equal(savedDraft?.appliedTuneRevision?.linkedRecommendationKeys?.includes("arbRear"), true, "applied revision omitted linked recommendations");
  await view.webContents.executeJavaScript("document.querySelector('#backToResultButton').click()");
  const manualBaseCard = await view.webContents.executeJavaScript(`(() => {
    const cards = [...document.querySelectorAll('.setting-card.is-manual')];
    return cards.find((card) => card.textContent.includes('防傾桿'))?.textContent ?? '';
  })()`);
  assert.equal(manualBaseCard.includes("42.5"), true, "base tune page did not display the manual anti-roll value");
  assert.notEqual(savedDraft?.recommendedTune?.gameValues?.arbFront, 42.5, "manual value overwrote the tool recommendation");

  await waitFor(() => activeProfileId === "profile-1" && vehicleProfiles.length === 1, "initial vehicle profile was not created");
  await view.webContents.executeJavaScript("document.querySelector('#newVehicleProfileButton').click()");
  await waitFor(() => activeProfileId === "profile-2" && vehicleProfiles.length === 2, "new vehicle profile was not created");
  const newProfileState = await view.webContents.executeJavaScript(`({
    selected: document.querySelector('#vehicleProfileSelect')?.value,
    vehicleName: document.querySelector('#vehicleNameInput')?.value,
    weight: document.querySelector('#carWeightInput')?.value
  })`);
  assert.equal(newProfileState.selected, "profile-2", "new vehicle profile was not selected");
  assert.equal(newProfileState.vehicleName, "", "new vehicle profile retained the previous vehicle name");
  assert.equal(newProfileState.weight, "1337", "new vehicle profile did not copy the baseline setup");
  assert.equal(savedDraft?.manualTune, null, "new vehicle profile retained manual values from the previous vehicle");

  await view.webContents.executeJavaScript(`(() => {
    const select = document.querySelector('#vehicleProfileSelect');
    select.value = 'profile-1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor(() => activeProfileId === "profile-1", "vehicle profile switch did not complete");
  const restoredProfile = await view.webContents.executeJavaScript(`({
    selected: document.querySelector('#vehicleProfileSelect')?.value,
    weight: document.querySelector('#carWeightInput')?.value
  })`);
  assert.equal(restoredProfile.selected, "profile-1", "previous vehicle profile was not selected");
  assert.equal(restoredProfile.weight, "1337", "previous vehicle profile did not restore its draft");
  assert.equal(savedDraft?.manualTune?.gameValues?.arbFront, 42.5, "previous vehicle profile did not restore its manual tune");

  sharedTheme = "light";
  await view.webContents.loadFile(path.join(__dirname, "../src/renderer/telemetry/index.html"));
  await delay(80);
  assert.equal(await view.webContents.executeJavaScript("document.body.dataset.theme"), "light", "telemetry page did not restore tuning light mode");

  console.log(JSON.stringify({ scale: requestedScale, results, tuningResults }, null, 2));
  view.webContents.debugger.detach();
  view.webContents.close();
  window.destroy();
  app.quit();
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function emulateViewport(view, width, height, deviceScaleFactor) {
  await view.webContents.debugger.sendCommand("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor,
    mobile: false,
    screenWidth: width,
    screenHeight: height
  });
  await delay(80);
}

async function waitFor(predicate, message, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await delay(40);
  }
  throw new Error(message);
}
