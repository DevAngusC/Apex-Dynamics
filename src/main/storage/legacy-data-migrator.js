"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

const MIGRATION_MARKER = ".legacy-data-migration.v1.json";
const ROOT_FILES = ["desktop-preferences.v1.json", "tuning-draft.v1.json", "window-state.json"];

async function migrateLegacyData({ currentDirectory, legacyDirectories = [] }) {
  await fs.mkdir(currentDirectory, { recursive: true });
  const markerPath = path.join(currentDirectory, MIGRATION_MARKER);
  if (await exists(markerPath)) {
    return { migrated: false, reason: "already-checked", copied: [] };
  }

  const copied = [];
  for (const legacyDirectory of legacyDirectories) {
    if (!legacyDirectory || path.resolve(legacyDirectory) === path.resolve(currentDirectory)) continue;
    if (!(await exists(legacyDirectory))) continue;

    for (const fileName of ROOT_FILES) {
      const source = path.join(legacyDirectory, fileName);
      const destination = path.join(currentDirectory, fileName);
      if ((await exists(source)) && !(await exists(destination))) {
        await fs.copyFile(source, destination, fs.constants.COPYFILE_EXCL);
        copied.push(fileName);
      }
    }

  }

  await fs.writeFile(
    markerPath,
    `${JSON.stringify({
      schema: "fh6-tune-telemetry.legacy-migration.v1",
      checkedAt: new Date().toISOString(),
      copied,
      sessionsPolicy: "preserved-in-legacy-location"
    }, null, 2)}\n`,
    "utf8"
  );
  return { migrated: copied.length > 0, reason: copied.length ? "copied" : "nothing-to-copy", copied };
}

async function exists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  MIGRATION_MARKER,
  migrateLegacyData
};
