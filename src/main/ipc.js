"use strict";

const { createTuningSessionMetadata } = require("./tuning-context");

function registerTelemetryIpc({ ipcMain, sessionRoot, telemetryService, shell, vehicleProfileStore }) {
  ipcMain.handle("telemetry:get-state", () => telemetryService.getState());
  ipcMain.handle("telemetry:start-listener", async (_event, options) => telemetryService.startListener(options));
  ipcMain.handle("telemetry:stop-listener", async () => telemetryService.stopListener());
  ipcMain.handle("telemetry:set-auto-record", async (_event, enabled) => telemetryService.setAutoRecordEnabled(enabled));
  ipcMain.handle("telemetry:start-session", async (_event, metadata) => telemetryService.startSession(metadata));
  ipcMain.handle("telemetry:stop-session", async () => telemetryService.stopSession());
  ipcMain.handle("telemetry:list-sessions", async () => telemetryService.listSessions());
  ipcMain.handle("telemetry:load-session", async (_event, sessionId) => telemetryService.loadSession(sessionId));
  ipcMain.handle("telemetry:update-session-name", async (_event, sessionId, name) =>
    telemetryService.updateSessionName(sessionId, name)
  );
  ipcMain.handle("telemetry:update-session-review", async (_event, sessionId, review) =>
    telemetryService.updateSessionReview(sessionId, review)
  );
  ipcMain.handle("telemetry:set-session-archived", async (_event, sessionId, archived) =>
    telemetryService.setSessionArchived(sessionId, archived)
  );
  ipcMain.handle("telemetry:optimize-session-storage", async (_event, sessionId) =>
    telemetryService.optimizeSessionStorage(sessionId)
  );
  ipcMain.handle("telemetry:delete-session", async (_event, sessionId) => {
    const directory = await telemetryService.resolveSessionDirectory(sessionId);
    await shell.trashItem(directory);
    return { id: sessionId, deleted: true };
  });
  ipcMain.handle("telemetry:open-session-folder", async (_event, sessionId) => {
    if (!sessionId || !shell?.openPath) {
      return null;
    }
    const directory = await telemetryService.resolveSessionDirectory(sessionId);
    return shell.openPath(directory);
  });
  ipcMain.handle("telemetry:link-session-profile", async (_event, sessionId, profileId) => {
    const profile = await vehicleProfileStore.getProfile(profileId);
    if (!profile) throw new Error("找不到指定的車輛配置");
    const session = await telemetryService.loadSession(sessionId);
    const linkedAt = new Date().toISOString();
    const vehicleContext = {
      ...(session.metadata?.vehicleContext ?? {}),
      linkStatus: "post-race-manual",
      linkedAt,
      linkedProfile: profileReference(profile),
      linkOrigin: "post-race"
    };
    const tuningContext = createTuningSessionMetadata({
      savedAt: profile.updatedAt,
      payload: profile.draft
    }).tuningContext;
    if (tuningContext) {
      tuningContext.linkOrigin = "post-race";
      tuningContext.linkedAt = linkedAt;
      tuningContext.appliedAtCapture = false;
    }
    return telemetryService.updateSessionVehicleLink(sessionId, { vehicleContext, tuningContext });
  });
}

function registerDesktopIpc({
  ipcMain,
  navigate,
  onControlDeviceChange,
  onThemeChange,
  onTelemetryProfileLinkChange,
  onVehicleProfilesChange,
  preferencesStore,
  setShellHeight,
  shell,
  tuningDraftStore,
  vehicleProfileStore,
  getVehicleContext
}) {
  ipcMain.handle("app:navigate", async (_event, page) => navigate(page));
  ipcMain.handle("app:get-theme", async () => preferencesStore.getTheme());
  ipcMain.handle("app:set-theme", async (_event, theme) => {
    const savedTheme = await preferencesStore.setTheme(theme);
    onThemeChange(savedTheme);
    return savedTheme;
  });
  ipcMain.handle("app:get-control-device", async () => preferencesStore.getControlDevice());
  ipcMain.handle("app:set-control-device", async (_event, controlDevice) => {
    const savedControlDevice = await preferencesStore.setControlDevice(controlDevice);
    onControlDeviceChange(savedControlDevice);
    return savedControlDevice;
  });
  ipcMain.handle("app:get-telemetry-profile-link", async () => preferencesStore.getTelemetryProfileLink());
  ipcMain.handle("app:set-telemetry-profile-link", async (_event, profileId) => {
    if (profileId) {
      const profile = await vehicleProfileStore.getProfile(profileId);
      if (!profile) throw new Error("找不到指定的車輛配置");
    }
    const link = await preferencesStore.setTelemetryProfileLink(profileId || null);
    await onTelemetryProfileLinkChange?.(link);
    return link;
  });
  ipcMain.handle("app:set-shell-height", async (_event, height) => setShellHeight(height));
  ipcMain.handle("app:get-tuning-draft", async () => {
    const activeProfile = await vehicleProfileStore.getActiveProfile();
    if (activeProfile?.draft) {
      return { savedAt: activeProfile.updatedAt, payload: activeProfile.draft, profileId: activeProfile.id };
    }
    return tuningDraftStore.load();
  });
  ipcMain.handle("app:save-tuning-draft", async (_event, payload) => {
    const saved = await tuningDraftStore.save(payload);
    const profile = await vehicleProfileStore.saveActiveDraft(payload);
    await onVehicleProfilesChange?.();
    return { ...saved, profile: profileReference(profile) };
  });
  ipcMain.handle("app:list-vehicle-profiles", async () => vehicleProfileStore.list());
  ipcMain.handle("app:create-vehicle-profile", async (_event, payload) => {
    const profile = await vehicleProfileStore.create(payload);
    await tuningDraftStore.save(profile.draft);
    await onVehicleProfilesChange?.();
    return profile;
  });
  ipcMain.handle("app:select-vehicle-profile", async (_event, profileId) => {
    const profile = await vehicleProfileStore.select(profileId);
    await tuningDraftStore.save(profile.draft);
    await onVehicleProfilesChange?.();
    return profile;
  });
  ipcMain.handle("app:get-vehicle-context", async () => getVehicleContext?.() ?? null);
  ipcMain.handle("app:bind-active-profile-to-vehicle", async () => {
    const active = await vehicleProfileStore.getActiveProfile();
    const context = getVehicleContext?.();
    if (!active) throw new Error("尚未建立車輛配置");
    if (!context?.observedVehicle) throw new Error("尚未收到遊戲車輛資料");
    const profile = await vehicleProfileStore.bindSignature(active.id, context.observedVehicle);
    await onVehicleProfilesChange?.();
    return profile;
  });
  ipcMain.handle("app:open-active-profile-folder", async () => {
    const active = await vehicleProfileStore.getActiveProfile();
    if (!active) throw new Error("尚未建立車輛配置");
    const directory = await vehicleProfileStore.getProfileDirectory(active.id);
    return shell.openPath(directory);
  });
}

function profileReference(profile) {
  return {
    id: profile.id,
    name: profile.name,
    updatedAt: profile.updatedAt,
    hasAppliedTune: Boolean(profile.draft?.appliedTuneRevision?.revisionId),
    revisionCount: profile.revisionCount ?? 0
  };
}

module.exports = {
  registerDesktopIpc,
  registerTelemetryIpc
};
