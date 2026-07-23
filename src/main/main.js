"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { app, BrowserWindow, ipcMain, Menu, screen, shell, WebContentsView } = require("electron");
const { registerDesktopIpc, registerTelemetryIpc } = require("./ipc");
const { DEFAULT_UI_SETTINGS, DesktopPreferencesStore } = require("./storage/desktop-preferences-store");
const { migrateLegacyData } = require("./storage/legacy-data-migrator");
const { resolveSessionRoot } = require("./storage/session-store");
const { TuningDraftStore } = require("./storage/tuning-draft-store");
const { VehicleProfileStore } = require("./storage/vehicle-profile-store");
const { TelemetryService } = require("./telemetry/telemetry-service");
const { createTuningSessionMetadata } = require("./tuning-context");
const { buildKey, createVehicleSignature, describeVehicle, signatureMatch } = require("./vehicle-identity");
const { createViewRouter, routeTitle } = require("./view-router");

const DEFAULT_SHELL_HEIGHT = 76;
const STABLE_USER_DATA_DIRECTORY = "fh6-tune-telemetry";

// Keep existing vehicle profiles, tune revisions, telemetry sessions and preferences after product renames.
app.setPath("userData", path.join(app.getPath("appData"), STABLE_USER_DATA_DIRECTORY));

let mainWindow = null;
let tuningView = null;
let telemetryView = null;
let settingsWindow = null;
let shellHeight = DEFAULT_SHELL_HEIGHT;
let currentUiSettings = DEFAULT_UI_SETTINGS;
let latestSample = null;
let sampleFlushTimer = null;
let windowStateTimer = null;
let currentVehicleContext = null;
let telemetryProfileLink = null;
let lastVehicleBuildKey = null;
let vehicleContextSequence = 0;

const userDataDirectory = app.getPath("userData");
const sessionRoot = resolveSessionRoot(app);
const legacySessionRoot = path.join(app.getPath("appData"), "fh6-tune-helper-telemetry-desktop", "sessions");
const preferencesStore = new DesktopPreferencesStore(path.join(userDataDirectory, "desktop-preferences.v1.json"));
const tuningDraftStore = new TuningDraftStore(path.join(userDataDirectory, "tuning-draft.v1.json"));
const vehicleProfileStore = new VehicleProfileStore(path.join(userDataDirectory, "vehicle-profiles.v1.json"));
const telemetryService = new TelemetryService({
  sessionRoot,
  legacySessionRoots: [legacySessionRoot],
  sessionMetadataProvider: createSessionMetadataForSample
});
const viewRouter = createViewRouter({
  getMainWindow: () => mainWindow,
  getTuningView: () => tuningView,
  getTelemetryView: () => telemetryView,
  sendTo,
  onRouteChanged: handleRouteChanged
});

function createWindow() {
  const bounds = resolveInitialWindowBounds();
  const preload = path.join(__dirname, "../preload/telemetry-api.js");
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 720,
    minHeight: 560,
    title: routeTitle(viewRouter.getActiveRoute()),
    backgroundColor: "#09111f",
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  tuningView = createContentView(preload);
  telemetryView = createContentView(preload);
  mainWindow.contentView.addChildView(tuningView);
  mainWindow.contentView.addChildView(telemetryView);
  tuningView.setVisible(false);
  telemetryView.setVisible(false);

  Promise.all([
    mainWindow.loadFile(path.join(__dirname, "../renderer/shell/index.html")),
    tuningView.webContents.loadFile(path.join(__dirname, "../renderer/tuning/index.html")),
    telemetryView.webContents.loadFile(path.join(__dirname, "../renderer/telemetry/index.html"))
  ])
    .then(() => viewRouter.switchRoute(viewRouter.getActiveRoute()))
    .catch((error) => console.error(error));

  mainWindow.on("resize", () => {
    layoutContentViews();
    scheduleWindowStateSave();
  });
  mainWindow.on("move", scheduleWindowStateSave);
  mainWindow.on("closed", () => {
    closeContentView(tuningView);
    closeContentView(telemetryView);
    tuningView = null;
    telemetryView = null;
    mainWindow = null;
  });
  layoutContentViews();
}

function createContentView(preload) {
  const view = new WebContentsView({
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  view.setBackgroundColor("#09111f");
  return view;
}

function closeContentView(view) {
  if (view?.webContents && !view.webContents.isDestroyed()) {
    view.webContents.close();
  }
}

function openUiSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return true;
  }
  settingsWindow = new BrowserWindow({
    width: 500,
    height: 610,
    minWidth: 440,
    minHeight: 540,
    parent: mainWindow ?? undefined,
    modal: false,
    resizable: true,
    title: "Apex Dynamics - 介面設定",
    backgroundColor: "#09111f",
    webPreferences: {
      preload: path.join(__dirname, "../preload/telemetry-api.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  settingsWindow.loadFile(path.join(__dirname, "../renderer/settings/index.html"));
  settingsWindow.on("closed", () => {
    settingsWindow = null;
  });
  return true;
}

function setShellHeight(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return shellHeight;
  shellHeight = Math.round(clamp(parsed, 64, 168));
  layoutContentViews();
  return shellHeight;
}

function layoutContentViews() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getContentBounds();
  const contentBounds = {
    x: 0,
    y: shellHeight,
    width: Math.max(1, bounds.width),
    height: Math.max(1, bounds.height - shellHeight)
  };
  tuningView?.setBounds(contentBounds);
  telemetryView?.setBounds(contentBounds);
}

function resolveInitialWindowBounds() {
  const workArea = screen.getPrimaryDisplay().workArea;
  const fallback = {
    width: Math.max(720, Math.min(1600, Math.round(workArea.width * 0.94))),
    height: Math.max(560, Math.min(1000, Math.round(workArea.height * 0.92)))
  };
  try {
    const saved = JSON.parse(fs.readFileSync(windowStateFile(), "utf8"));
    const width = Math.max(720, Math.min(saved.width ?? fallback.width, workArea.width));
    const height = Math.max(560, Math.min(saved.height ?? fallback.height, workArea.height));
    return {
      width,
      height,
      x: clamp(saved.x, workArea.x, workArea.x + workArea.width - width),
      y: clamp(saved.y, workArea.y, workArea.y + workArea.height - height)
    };
  } catch {
    return fallback;
  }
}

function scheduleWindowStateSave() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized()) return;
  clearTimeout(windowStateTimer);
  windowStateTimer = setTimeout(() => {
    try {
      fs.writeFileSync(windowStateFile(), JSON.stringify(mainWindow.getBounds()), "utf8");
    } catch {
      // Window persistence should never block app shutdown.
    }
  }, 250);
}

function windowStateFile() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function clamp(value, min, max) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min;
}

function sendTo(webContents, channel, payload) {
  if (webContents && !webContents.isDestroyed()) {
    webContents.send(channel, payload);
  }
}

function broadcast(channel, payload) {
  sendTo(mainWindow?.webContents, channel, payload);
  sendTo(tuningView?.webContents, channel, payload);
  sendTo(telemetryView?.webContents, channel, payload);
  sendTo(settingsWindow?.webContents, channel, payload);
}

function broadcastTheme(theme) {
  broadcast("app:theme-changed", theme);
}

function applyUiSettings(settings) {
  currentUiSettings = settings ?? DEFAULT_UI_SETTINGS;
  const zoomFactor = clamp(Number(currentUiSettings.scale), 0.75, 1.25);
  for (const view of [tuningView, telemetryView]) {
    if (view?.webContents && !view.webContents.isDestroyed()) {
      view.webContents.setZoomFactor(zoomFactor);
    }
  }
  return currentUiSettings;
}

function broadcastUiSettings(settings) {
  const applied = applyUiSettings(settings);
  broadcast("app:ui-settings-changed", applied);
}

function broadcastControlDevice(controlDevice) {
  broadcast("app:control-device-changed", controlDevice);
}

function broadcastVehicleContext(context) {
  broadcast("app:vehicle-context-changed", context);
}

async function resolveVehicleContext(sample) {
  const observedVehicle = createVehicleSignature(sample);
  const manuallyLinkedProfile = telemetryProfileLink?.profileId
    ? await vehicleProfileStore.getProfile(telemetryProfileLink.profileId)
    : null;
  let manuallyLinkedRevision = null;
  let linkedRevisionMissing = false;
  if (manuallyLinkedProfile && telemetryProfileLink?.revisionId) {
    try {
      manuallyLinkedRevision = await vehicleProfileStore.getRevision(
        manuallyLinkedProfile.id,
        telemetryProfileLink.revisionId
      );
    } catch {
      linkedRevisionMissing = true;
    }
  }
  if (!observedVehicle) {
    return {
      schema: "fh6-tune-telemetry.vehicle-context.v1",
      observedVehicle: null,
      observedLabel: "尚未偵測車輛",
      matchStatus: "unavailable",
      detectionStatus: "unavailable",
      linkStatus: linkedRevisionMissing
        ? "missing-revision"
        : manuallyLinkedProfile ? "manual-unverified" : telemetryProfileLink ? "missing-profile" : "detached",
      linkedProfile: manuallyLinkedProfile ? profileReference(manuallyLinkedProfile, manuallyLinkedRevision) : null,
      linkedRevision: manuallyLinkedRevision ? revisionReference(manuallyLinkedRevision) : null,
      telemetryProfileLink,
      suggestedProfile: null,
      candidates: []
    };
  }
  const resolution = await vehicleProfileStore.resolve(observedVehicle);
  return {
    schema: "fh6-tune-telemetry.vehicle-context.v1",
    observedVehicle,
    observedLabel: describeVehicle(observedVehicle),
    matchStatus: resolution.status,
    detectionStatus: resolution.status,
    linkStatus: telemetryLinkStatus(manuallyLinkedProfile, observedVehicle, linkedRevisionMissing),
    linkedProfile: manuallyLinkedProfile ? profileReference(manuallyLinkedProfile, manuallyLinkedRevision) : null,
    linkedRevision: manuallyLinkedRevision ? revisionReference(manuallyLinkedRevision) : null,
    telemetryProfileLink,
    suggestedProfile: resolution.profile ? profileReference(resolution.profile) : null,
    candidates: resolution.candidates ?? []
  };
}

function telemetryLinkStatus(profile, observedVehicle, linkedRevisionMissing = false) {
  if (!telemetryProfileLink) return "detached";
  if (!profile) return "missing-profile";
  if (linkedRevisionMissing) return "missing-revision";
  if (!observedVehicle || !profile.telemetrySignatures?.length) return "manual-unverified";
  const matches = profile.telemetrySignatures.map((signature) => signatureMatch(signature, observedVehicle));
  if (matches.includes("exact")) return "manual-exact";
  if (matches.includes("build-mismatch")) return "manual-build-mismatch";
  return "manual-model-mismatch";
}

async function refreshVehicleContext(sample = telemetryService.lastSample, { force = false } = {}) {
  const signature = createVehicleSignature(sample);
  const nextBuildKey = buildKey(signature);
  if (!force && nextBuildKey === lastVehicleBuildKey) return currentVehicleContext;
  const sequence = ++vehicleContextSequence;
  const context = await resolveVehicleContext(sample);
  if (sequence !== vehicleContextSequence) return currentVehicleContext;
  lastVehicleBuildKey = nextBuildKey;
  currentVehicleContext = context;
  broadcastVehicleContext(context);
  return context;
}

async function createSessionMetadataForSample(sample) {
  const context = await resolveVehicleContext(sample);
  currentVehicleContext = context;
  lastVehicleBuildKey = buildKey(context.observedVehicle);
  broadcastVehicleContext(context);
  const metadata = { vehicleContext: context };
  if (!context.linkedProfile) return metadata;
  const profile = await vehicleProfileStore.getProfile(context.linkedProfile.id);
  if (!profile?.draft) return metadata;
  let source = { savedAt: profile.updatedAt, payload: profile.draft };
  if (telemetryProfileLink?.revisionId) {
    try {
      const revision = await vehicleProfileStore.getRevision(profile.id, telemetryProfileLink.revisionId);
      source = { savedAt: revision.savedAt, payload: revision.snapshot };
    } catch {
      return metadata;
    }
  }
  const tuningMetadata = createTuningSessionMetadata(source);
  if (tuningMetadata.tuningContext) {
    tuningMetadata.tuningContext.linkOrigin = "manual-pre-race";
    tuningMetadata.tuningContext.linkedAt = telemetryProfileLink?.linkedAt ?? null;
    tuningMetadata.tuningContext.userSelectedAtCapture = true;
    tuningMetadata.tuningContext.appliedAtCapture = true;
    tuningMetadata.tuningContext.linkedRevisionId = telemetryProfileLink?.revisionId ?? null;
  }
  return {
    ...metadata,
    ...tuningMetadata
  };
}

function profileReference(profile, revision = null) {
  return {
    id: profile.id,
    name: profile.name,
    updatedAt: profile.updatedAt,
    hasAppliedTune: Boolean(profile.draft?.appliedTuneRevision?.revisionId),
    linkedRevisionId: revision?.revisionId ?? null,
    linkedRevisionSavedAt: revision?.savedAt ?? null
  };
}

function revisionReference(revision) {
  return {
    revisionId: revision.revisionId,
    savedAt: revision.savedAt ?? null,
    note: revision.snapshot?.appliedTuneRevision?.note ?? ""
  };
}

function startSampleFlush() {
  if (sampleFlushTimer) return;
  sampleFlushTimer = setInterval(() => {
    if (!latestSample || viewRouter.getActiveRoute() === "tuning") return;
    sendTo(telemetryView?.webContents, "telemetry:sample", latestSample);
    latestSample = null;
  }, 100);
}

function handleRouteChanged(route) {
  if (route !== "tuning" && latestSample) {
    sendTo(telemetryView?.webContents, "telemetry:sample", latestSample);
    latestSample = null;
  }
}

telemetryService.on("sample", (sample) => {
  latestSample = sample;
  refreshVehicleContext(sample).catch((error) => broadcast("telemetry:error", error.message));
});
telemetryService.on("status", (state) => broadcast("telemetry:status", state));
telemetryService.on("session", (session) => broadcast("telemetry:session", session));
telemetryService.on("decode-error", (error) => broadcast("telemetry:error", error.message));
telemetryService.on("listener-error", (error) => broadcast("telemetry:error", error.message));

function startApplication() {
  registerTelemetryIpc({ ipcMain, sessionRoot, telemetryService, shell, vehicleProfileStore });
  registerDesktopIpc({
    ipcMain,
    navigate: viewRouter.switchRoute,
    onControlDeviceChange: broadcastControlDevice,
    onThemeChange: broadcastTheme,
    onUiSettingsChange: broadcastUiSettings,
    onVehicleProfilesChange: async () => {
      broadcast("app:vehicle-profiles-changed", await vehicleProfileStore.list());
      await refreshVehicleContext(telemetryService.lastSample, { force: true });
    },
    onTelemetryProfileLinkChange: async (link) => {
      telemetryProfileLink = link;
      await refreshVehicleContext(telemetryService.lastSample, { force: true });
    },
    preferencesStore,
    openUiSettings,
    setShellHeight,
    shell,
    tuningDraftStore,
    vehicleProfileStore,
    getVehicleContext: () => currentVehicleContext
  });

  app.on("second-instance", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    await migrateLegacyData({
      currentDirectory: userDataDirectory,
      legacyDirectories: [path.dirname(legacySessionRoot)]
    });
    await vehicleProfileStore.initialize(await tuningDraftStore.load());
    telemetryProfileLink = await preferencesStore.getTelemetryProfileLink();
    currentUiSettings = await preferencesStore.getUiSettings();
    await refreshVehicleContext(null, { force: true });
    await telemetryService.recoverSessions();
    createWindow();
    applyUiSettings(currentUiSettings);
    startSampleFlush();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", async () => {
    if (sampleFlushTimer) clearInterval(sampleFlushTimer);
    await telemetryService.stopSession();
    await telemetryService.stopListener();
  });
}

if (app.requestSingleInstanceLock()) {
  startApplication();
} else {
  app.quit();
}
