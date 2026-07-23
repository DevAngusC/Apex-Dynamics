"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

const PREFERENCES_SCHEMA = "fh6-tune-helper.desktop-preferences.v1";
const DEFAULT_UI_SETTINGS = Object.freeze({
  scale: 0.9,
  density: "compact",
  helpMode: "hover",
  widgetLayouts: {
    live: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} },
    review: { order: [], hidden: [], sizes: {}, dimensions: {}, fields: {} }
  }
});

class DesktopPreferencesStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.saveQueue = Promise.resolve();
  }

  async getTheme() {
    const preferences = await this.load();
    return validTheme(preferences?.theme) ? preferences.theme : null;
  }

  async getControlDevice() {
    const preferences = await this.load();
    return validControlDevice(preferences?.controlDevice) ? preferences.controlDevice : "wheel";
  }

  async getTelemetryProfileLink() {
    const preferences = await this.load();
    return normalizeTelemetryProfileLink(preferences?.telemetryProfileLink);
  }

  async getUiSettings() {
    const preferences = await this.load();
    return normalizeUiSettings(preferences?.uiSettings);
  }

  async setTheme(theme) {
    if (!validTheme(theme)) {
      throw new TypeError("不支援的桌面主題");
    }
    await this.update({ theme });
    return theme;
  }

  async setControlDevice(controlDevice) {
    if (!validControlDevice(controlDevice)) {
      throw new TypeError("不支援的操控設備");
    }
    await this.update({ controlDevice });
    return controlDevice;
  }

  async setTelemetryProfileLink(value, revisionId = null) {
    const request = typeof value === "string" ? { profileId: value, revisionId } : value;
    const telemetryProfileLink = request?.profileId
      ? {
          profileId: normalizeProfileId(request.profileId),
          revisionId: normalizeRevisionId(request.revisionId),
          linkedAt: new Date().toISOString()
        }
      : null;
    if (request?.profileId && !telemetryProfileLink.profileId) {
      throw new TypeError("不支援的遙測車輛配置");
    }
    await this.update({ telemetryProfileLink });
    return telemetryProfileLink;
  }

  async setUiSettings(value) {
    const uiSettings = normalizeUiSettings(value);
    await this.update({ uiSettings });
    return uiSettings;
  }

  async update(patch) {
    const writePreferences = async () => {
      const current = await this.load() ?? {};
      const preferences = {
        schema: PREFERENCES_SCHEMA,
        theme: validTheme(patch.theme) ? patch.theme : validTheme(current.theme) ? current.theme : "dark",
        controlDevice: validControlDevice(patch.controlDevice)
          ? patch.controlDevice
          : validControlDevice(current.controlDevice) ? current.controlDevice : "wheel",
        telemetryProfileLink: Object.hasOwn(patch, "telemetryProfileLink")
          ? normalizeTelemetryProfileLink(patch.telemetryProfileLink)
          : normalizeTelemetryProfileLink(current.telemetryProfileLink),
        uiSettings: Object.hasOwn(patch, "uiSettings")
          ? normalizeUiSettings(patch.uiSettings)
          : normalizeUiSettings(current.uiSettings)
      };
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const temporaryPath = `${this.filePath}.${process.pid}.tmp`;
      await fs.writeFile(temporaryPath, JSON.stringify(preferences, null, 2), "utf8");
      await replaceFile(temporaryPath, this.filePath);
      return preferences;
    };
    const operation = this.saveQueue.then(writePreferences, writePreferences);
    this.saveQueue = operation.catch(() => {});
    return operation;
  }

  async load() {
    try {
      const preferences = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      return preferences?.schema === PREFERENCES_SCHEMA ? preferences : null;
    } catch (error) {
      if (error?.code === "ENOENT" || error instanceof SyntaxError) {
        return null;
      }
      throw error;
    }
  }
}

async function replaceFile(source, destination) {
  try {
    await fs.rename(source, destination);
  } catch (error) {
    if (!["EEXIST", "EPERM"].includes(error?.code)) {
      throw error;
    }
    await fs.rm(destination, { force: true });
    await fs.rename(source, destination);
  }
}

function validTheme(theme) {
  return theme === "light" || theme === "dark";
}

function validControlDevice(value) {
  return value === "wheel" || value === "controller";
}

function normalizeTelemetryProfileLink(value) {
  const profileId = normalizeProfileId(value?.profileId);
  if (!profileId) return null;
  return {
    profileId,
    revisionId: normalizeRevisionId(value?.revisionId),
    linkedAt: typeof value.linkedAt === "string" ? value.linkedAt : null
  };
}

function normalizeUiSettings(value) {
  const scaleValue = Number(value?.scale);
  const scale = Number.isFinite(scaleValue)
    ? Math.round(Math.max(0.75, Math.min(1.25, scaleValue)) * 100) / 100
    : DEFAULT_UI_SETTINGS.scale;
  const density = ["compact", "standard", "comfortable"].includes(value?.density)
    ? value.density
    : DEFAULT_UI_SETTINGS.density;
  const helpMode = ["hidden", "hover", "always"].includes(value?.helpMode)
    ? value.helpMode
    : DEFAULT_UI_SETTINGS.helpMode;
  return {
    scale,
    density,
    helpMode,
    widgetLayouts: {
      live: normalizeWidgetLayout(value?.widgetLayouts?.live),
      review: normalizeWidgetLayout(value?.widgetLayouts?.review)
    }
  };
}

function normalizeWidgetLayout(value) {
  const order = normalizeWidgetIds(value?.order, 32);
  const hidden = normalizeWidgetIds(value?.hidden, 32);
  const sizes = {};
  const dimensions = {};
  const fields = {};
  if (value?.sizes && typeof value.sizes === "object" && !Array.isArray(value.sizes)) {
    for (const [widgetId, size] of Object.entries(value.sizes)) {
      if (validWidgetId(widgetId) && ["compact", "standard", "wide"].includes(size)) {
        sizes[widgetId] = size;
      }
      if (Object.keys(sizes).length >= 32) break;
    }
  }
  if (value?.dimensions && typeof value.dimensions === "object" && !Array.isArray(value.dimensions)) {
    for (const [widgetId, dimension] of Object.entries(value.dimensions)) {
      if (!validWidgetId(widgetId) || !dimension || typeof dimension !== "object") continue;
      const columns = dimension.columns == null ? NaN : Math.round(Number(dimension.columns));
      const heightValue = dimension.height == null ? NaN : Number(dimension.height);
      dimensions[widgetId] = {
        columns: Number.isFinite(columns) ? Math.max(2, Math.min(12, columns)) : null,
        height: Number.isFinite(heightValue) ? Math.max(160, Math.min(3200, Math.round(heightValue))) : null
      };
      if (Object.keys(dimensions).length >= 32) break;
    }
  }
  if (value?.fields && typeof value.fields === "object" && !Array.isArray(value.fields)) {
    for (const [widgetId, hiddenFields] of Object.entries(value.fields)) {
      if (!validWidgetId(widgetId)) continue;
      fields[widgetId] = normalizeFieldIds(hiddenFields, 128);
      if (Object.keys(fields).length >= 32) break;
    }
  }
  return { order, hidden, sizes, dimensions, fields };
}

function normalizeWidgetIds(value, limit) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(validWidgetId))].slice(0, limit);
}

function validWidgetId(value) {
  return typeof value === "string" && /^[a-z0-9-]{1,64}$/.test(value);
}

function normalizeFieldIds(value, limit) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(validFieldId))].slice(0, limit);
}

function validFieldId(value) {
  return typeof value === "string" && /^[a-z0-9:.-]{1,96}$/.test(value);
}

function normalizeProfileId(value) {
  const profileId = String(value ?? "").trim();
  return profileId && profileId.length <= 160 ? profileId : null;
}

function normalizeRevisionId(value) {
  const revisionId = String(value ?? "").trim();
  return revisionId && revisionId.length <= 160 ? revisionId : null;
}

module.exports = {
  DEFAULT_UI_SETTINGS,
  DesktopPreferencesStore,
  PREFERENCES_SCHEMA,
  normalizeUiSettings
};
