"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

const PREFERENCES_SCHEMA = "fh6-tune-helper.desktop-preferences.v1";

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
          : normalizeTelemetryProfileLink(current.telemetryProfileLink)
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

function normalizeProfileId(value) {
  const profileId = String(value ?? "").trim();
  return profileId && profileId.length <= 160 ? profileId : null;
}

function normalizeRevisionId(value) {
  const revisionId = String(value ?? "").trim();
  return revisionId && revisionId.length <= 160 ? revisionId : null;
}

module.exports = {
  DesktopPreferencesStore,
  PREFERENCES_SCHEMA
};
