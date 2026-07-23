"use strict";

const { contextBridge, ipcRenderer } = require("electron");

function on(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld("fh6Telemetry", {
  getState: () => ipcRenderer.invoke("telemetry:get-state"),
  startListener: (options) => ipcRenderer.invoke("telemetry:start-listener", options),
  stopListener: () => ipcRenderer.invoke("telemetry:stop-listener"),
  setAutoRecordEnabled: (enabled) => ipcRenderer.invoke("telemetry:set-auto-record", enabled),
  startSession: (metadata) => ipcRenderer.invoke("telemetry:start-session", metadata),
  stopSession: () => ipcRenderer.invoke("telemetry:stop-session"),
  listSessions: () => ipcRenderer.invoke("telemetry:list-sessions"),
  loadSession: (sessionId) => ipcRenderer.invoke("telemetry:load-session", sessionId),
  updateSessionName: (sessionId, name) => ipcRenderer.invoke("telemetry:update-session-name", sessionId, name),
  updateSessionReview: (sessionId, review) => ipcRenderer.invoke("telemetry:update-session-review", sessionId, review),
  setSessionArchived: (sessionId, archived) => ipcRenderer.invoke("telemetry:set-session-archived", sessionId, archived),
  optimizeSessionStorage: (sessionId) => ipcRenderer.invoke("telemetry:optimize-session-storage", sessionId),
  deleteSession: (sessionId) => ipcRenderer.invoke("telemetry:delete-session", sessionId),
  openSessionFolder: (sessionId) => ipcRenderer.invoke("telemetry:open-session-folder", sessionId),
  linkSessionProfile: (sessionId, linkRequest) => ipcRenderer.invoke("telemetry:link-session-profile", sessionId, linkRequest),
  onSample: (callback) => on("telemetry:sample", callback),
  onStatus: (callback) => on("telemetry:status", callback),
  onSession: (callback) => on("telemetry:session", callback),
  onError: (callback) => on("telemetry:error", callback)
});

contextBridge.exposeInMainWorld("fh6Desktop", {
  navigate: (page) => ipcRenderer.invoke("app:navigate", page),
  setShellHeight: (height) => ipcRenderer.invoke("app:set-shell-height", height),
  getTheme: () => ipcRenderer.invoke("app:get-theme"),
  setTheme: (theme) => ipcRenderer.invoke("app:set-theme", theme),
  getUiSettings: () => ipcRenderer.invoke("app:get-ui-settings"),
  setUiSettings: (settings) => ipcRenderer.invoke("app:set-ui-settings", settings),
  openUiSettings: () => ipcRenderer.invoke("app:open-ui-settings"),
  getControlDevice: () => ipcRenderer.invoke("app:get-control-device"),
  setControlDevice: (controlDevice) => ipcRenderer.invoke("app:set-control-device", controlDevice),
  getTelemetryProfileLink: () => ipcRenderer.invoke("app:get-telemetry-profile-link"),
  setTelemetryProfileLink: (linkRequest) => ipcRenderer.invoke("app:set-telemetry-profile-link", linkRequest),
  getTuningDraft: () => ipcRenderer.invoke("app:get-tuning-draft"),
  saveTuningDraft: (payload) => ipcRenderer.invoke("app:save-tuning-draft", payload),
  listVehicleProfiles: () => ipcRenderer.invoke("app:list-vehicle-profiles"),
  listProfileRevisions: (profileId) => ipcRenderer.invoke("app:list-profile-revisions", profileId),
  getProfileRevision: (profileId, revisionId) => ipcRenderer.invoke("app:get-profile-revision", profileId, revisionId),
  createVehicleProfile: (payload) => ipcRenderer.invoke("app:create-vehicle-profile", payload),
  selectVehicleProfile: (profileId) => ipcRenderer.invoke("app:select-vehicle-profile", profileId),
  getVehicleContext: () => ipcRenderer.invoke("app:get-vehicle-context"),
  bindActiveProfileToVehicle: () => ipcRenderer.invoke("app:bind-active-profile-to-vehicle"),
  openActiveProfileFolder: () => ipcRenderer.invoke("app:open-active-profile-folder"),
  onRouteChange: (callback) => on("app:route-changed", callback),
  onThemeChange: (callback) => on("app:theme-changed", callback),
  onUiSettingsChange: (callback) => on("app:ui-settings-changed", callback),
  onControlDeviceChange: (callback) => on("app:control-device-changed", callback),
  onVehicleContextChange: (callback) => on("app:vehicle-context-changed", callback),
  onVehicleProfilesChange: (callback) => on("app:vehicle-profiles-changed", callback)
});
