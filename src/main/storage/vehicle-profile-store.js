"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { buildKey, modelKey, signatureMatch } = require("../vehicle-identity");

const PROFILE_SCHEMA = "fh6-tune-telemetry.vehicle-profiles.v2";
const LEGACY_PROFILE_SCHEMA = "fh6-tune-telemetry.vehicle-profiles.v1";
const VEHICLE_SCHEMA = "fh6-tune-telemetry.vehicle.v1";
const TUNING_SCHEMA = "fh6-tune-telemetry.vehicle-tuning.v1";
const REVISION_SCHEMA = "fh6-tune-telemetry.tune-revision.v1";
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;

class VehicleProfileStore {
  constructor(indexFilePath, { maxBytes = DEFAULT_MAX_BYTES, profilesRoot } = {}) {
    this.indexFilePath = indexFilePath;
    this.profilesRoot = profilesRoot ?? path.join(path.dirname(indexFilePath), "vehicles");
    this.maxBytes = maxBytes;
    this.data = null;
    this.saveQueue = Promise.resolve();
  }

  async initialize(savedDraft = null) {
    await this.loadData();
    if (!this.data.profiles.length && isPlainObject(savedDraft?.payload)) {
      const profile = createProfile(savedDraft.payload, profileName(savedDraft.payload, "目前車輛"));
      this.data.profiles.push(profile);
      this.data.activeProfileId = profile.id;
      await this.persist();
    }
    return this.list();
  }

  async list() {
    await this.loadData();
    return {
      schema: PROFILE_SCHEMA,
      activeProfileId: this.data.activeProfileId,
      profiles: this.data.profiles.map(profileSummary)
    };
  }

  async getProfile(profileId) {
    await this.loadData();
    const profile = this.data.profiles.find((item) => item.id === profileId);
    return profile ? clone(profile) : null;
  }

  async getActiveProfile() {
    await this.loadData();
    const profile = this.data.profiles.find((item) => item.id === this.data.activeProfileId);
    return profile ? clone(profile) : null;
  }

  async getProfileDirectory(profileId) {
    await this.loadData();
    const profile = this.data.profiles.find((item) => item.id === profileId);
    if (!profile) throw new Error("找不到指定的車輛配置");
    return this.profileDirectory(profile.id);
  }

  async listRevisions(profileId) {
    await this.loadData();
    const profile = this.data.profiles.find((item) => item.id === profileId);
    if (!profile) throw new Error("找不到指定的車輛配置");
    const revisionsDirectory = path.join(this.profileDirectory(profile.id), "revisions");
    const revisions = [];
    try {
      const entries = await fs.readdir(revisionsDirectory, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
        try {
          const revision = JSON.parse(await fs.readFile(path.join(revisionsDirectory, entry.name), "utf8"));
          if (revision?.schema === REVISION_SCHEMA && revision.profileId === profile.id && revision.revisionId) {
            revisions.push(revision);
          }
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
    revisions.sort((left, right) => Date.parse(left.savedAt ?? 0) - Date.parse(right.savedAt ?? 0));
    return {
      profileId: profile.id,
      currentRevisionId: normalizeName(profile.draft?.appliedTuneRevision?.revisionId) || null,
      revisions: revisions.map((revision, index) => revisionSummary(revision, index + 1)).reverse()
    };
  }

  async getRevision(profileId, revisionId) {
    await this.loadData();
    const profile = this.data.profiles.find((item) => item.id === profileId);
    if (!profile) throw new Error("找不到指定的車輛配置");
    const normalizedRevisionId = normalizeName(revisionId);
    if (!normalizedRevisionId) throw new TypeError("無效的調校版本 ID");
    const filePath = path.join(
      this.profileDirectory(profile.id),
      "revisions",
      revisionFileName(normalizedRevisionId)
    );
    try {
      const revision = JSON.parse(await fs.readFile(filePath, "utf8"));
      if (
        revision?.schema !== REVISION_SCHEMA ||
        revision.profileId !== profile.id ||
        revision.revisionId !== normalizedRevisionId
      ) {
        throw new Error("調校版本內容不符");
      }
      return clone(revision);
    } catch (error) {
      if (error?.code === "ENOENT") throw new Error("找不到指定的調校版本");
      throw error;
    }
  }

  async create({ name, draft } = {}) {
    await this.loadData();
    if (!isPlainObject(draft)) throw new TypeError("車輛配置內容無效");
    const profile = createProfile(draft, normalizeName(name) || profileName(draft, `新車輛配置 ${this.data.profiles.length + 1}`));
    this.data.profiles.push(profile);
    this.data.activeProfileId = profile.id;
    await this.persist();
    return clone(profile);
  }

  async select(profileId) {
    await this.loadData();
    const profile = this.data.profiles.find((item) => item.id === profileId);
    if (!profile) throw new Error("找不到指定的車輛配置");
    this.data.activeProfileId = profile.id;
    profile.lastUsedAt = new Date().toISOString();
    await this.persist();
    return clone(profile);
  }

  async saveActiveDraft(draft) {
    await this.loadData();
    if (!isPlainObject(draft)) throw new TypeError("車輛配置內容無效");
    let profile = this.data.profiles.find((item) => item.id === this.data.activeProfileId);
    if (!profile) {
      profile = createProfile(draft, profileName(draft, "目前車輛"));
      this.data.profiles.push(profile);
      this.data.activeProfileId = profile.id;
    } else {
      profile.draft = clone(draft);
      profile.updatedAt = new Date().toISOString();
      const nextName = profileName(draft, profile.name);
      if (nextName) profile.name = nextName;
    }
    await this.persist();
    return clone(profile);
  }

  async bindSignature(profileId, signature) {
    await this.loadData();
    if (!modelKey(signature)) throw new Error("尚未收到可用的遊戲車輛識別資料");
    const profile = this.data.profiles.find((item) => item.id === profileId);
    if (!profile) throw new Error("找不到指定的車輛配置");
    const key = buildKey(signature);
    profile.telemetrySignatures = profile.telemetrySignatures.filter((item) => buildKey(item) !== key);
    profile.telemetrySignatures.push(clone(signature));
    profile.updatedAt = new Date().toISOString();
    await this.persist();
    return clone(profile);
  }

  async resolve(signature) {
    await this.loadData();
    if (!modelKey(signature)) return { status: "unknown", profile: null, candidates: [] };
    const exact = [];
    const sameModel = [];
    for (const profile of this.data.profiles) {
      let profileMatch = "different-model";
      for (const stored of profile.telemetrySignatures) {
        const match = signatureMatch(stored, signature);
        if (match === "exact") {
          profileMatch = "exact";
          break;
        }
        if (match === "build-mismatch") profileMatch = "build-mismatch";
      }
      if (profileMatch === "exact") exact.push(profile);
      else if (profileMatch === "build-mismatch") sameModel.push(profile);
    }
    if (exact.length) {
      const activeMatch = exact.find((item) => item.id === this.data.activeProfileId);
      if (exact.length > 1 && !activeMatch) {
        return { status: "ambiguous", profile: null, candidates: exact.map(profileSummary) };
      }
      const profile = activeMatch ?? exact[0];
      return { status: "exact", profile: clone(profile), candidates: exact.map(profileSummary) };
    }
    return {
      status: sameModel.length ? "build-mismatch" : "unknown",
      profile: null,
      candidates: sameModel.map(profileSummary)
    };
  }

  async loadData() {
    if (this.data) return;
    try {
      const parsed = JSON.parse(await fs.readFile(this.indexFilePath, "utf8"));
      if (parsed?.schema === PROFILE_SCHEMA && Array.isArray(parsed.profiles)) {
        this.data = await this.hydrateIndex(parsed);
        return;
      }
      if (parsed?.schema === LEGACY_PROFILE_SCHEMA && Array.isArray(parsed.profiles)) {
        this.data = normalizeLegacyData(parsed);
        await this.persist();
        return;
      }
    } catch (error) {
      if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
    this.data = await this.recoverProfilesFromFolders();
  }

  async hydrateIndex(index) {
    const profiles = [];
    for (const entry of index.profiles.filter(isPlainObject)) {
      const profile = await this.readProfile(entry);
      if (profile) profiles.push(profile);
    }
    return {
      schema: PROFILE_SCHEMA,
      activeProfileId: profiles.some((profile) => profile.id === index.activeProfileId)
        ? index.activeProfileId
        : profiles[0]?.id ?? null,
      profiles
    };
  }

  async readProfile(indexEntry) {
    const id = normalizeProfileId(indexEntry.id);
    if (!id) return null;
    const directory = this.profileDirectory(id);
    let vehicle = indexEntry;
    let draft = {};
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(directory, "vehicle.json"), "utf8"));
      if (parsed?.schema === VEHICLE_SCHEMA) vehicle = parsed;
    } catch (error) {
      if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(directory, "tuning-setup.json"), "utf8"));
      if (parsed?.schema === TUNING_SCHEMA && isPlainObject(parsed.payload)) draft = parsed.payload;
    } catch (error) {
      if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
    return normalizeProfile({ ...indexEntry, ...vehicle, id, draft });
  }

  async recoverProfilesFromFolders() {
    const profiles = [];
    try {
      const entries = await fs.readdir(this.profilesRoot, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || !normalizeProfileId(entry.name)) continue;
        const profile = await this.readProfile({ id: entry.name, name: "未命名車輛" });
        if (profile) profiles.push(profile);
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
    profiles.sort((left, right) => Date.parse(right.lastUsedAt) - Date.parse(left.lastUsedAt));
    return { schema: PROFILE_SCHEMA, activeProfileId: profiles[0]?.id ?? null, profiles };
  }

  async persist() {
    const snapshot = clone(this.data);
    const operation = this.saveQueue.then(
      () => this.writeSnapshot(snapshot),
      () => this.writeSnapshot(snapshot)
    );
    this.saveQueue = operation.catch(() => {});
    await operation;
    const revisionCounts = new Map(snapshot.profiles.map((profile) => [profile.id, profile.revisionCount ?? 0]));
    for (const profile of this.data.profiles) {
      if (revisionCounts.has(profile.id)) profile.revisionCount = revisionCounts.get(profile.id);
    }
  }

  async writeSnapshot(snapshot) {
    await fs.mkdir(this.profilesRoot, { recursive: true });
    for (const profile of snapshot.profiles) {
      await this.writeProfile(profile);
    }
    const index = {
      schema: PROFILE_SCHEMA,
      activeProfileId: snapshot.activeProfileId,
      updatedAt: new Date().toISOString(),
      profiles: snapshot.profiles.map((profile) => ({
        ...profileSummary(profile),
        directory: path.join("vehicles", profile.id)
      }))
    };
    await writeJsonAtomic(this.indexFilePath, index, this.maxBytes);
  }

  async writeProfile(profile) {
    const directory = this.profileDirectory(profile.id);
    const revisionsDirectory = path.join(directory, "revisions");
    await fs.mkdir(revisionsDirectory, { recursive: true });
    const vehicleFile = {
      schema: VEHICLE_SCHEMA,
      id: profile.id,
      name: profile.name,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
      lastUsedAt: profile.lastUsedAt,
      telemetrySignatures: clone(profile.telemetrySignatures),
      files: {
        tuning: "tuning-setup.json",
        revisions: "revisions"
      }
    };
    const tuningFile = {
      schema: TUNING_SCHEMA,
      profileId: profile.id,
      savedAt: profile.updatedAt,
      payload: clone(profile.draft)
    };
    await writeJsonAtomic(path.join(directory, "vehicle.json"), vehicleFile, this.maxBytes);
    await writeJsonAtomic(path.join(directory, "tuning-setup.json"), tuningFile, this.maxBytes);
    await this.writeAppliedRevision(profile, revisionsDirectory);
    profile.revisionCount = await countRevisionFiles(revisionsDirectory);
  }

  async writeAppliedRevision(profile, revisionsDirectory) {
    const revision = profile.draft?.appliedTuneRevision;
    if (!isPlainObject(revision) || !normalizeName(revision.revisionId)) return;
    const filePath = path.join(revisionsDirectory, revisionFileName(revision.revisionId));
    try {
      await fs.access(filePath);
      return;
    } catch {
      // A revision is immutable once written.
    }
    await writeJsonAtomic(filePath, {
      schema: REVISION_SCHEMA,
      profileId: profile.id,
      vehicleName: profile.name,
      savedAt: revision.confirmedAt ?? profile.updatedAt,
      revisionId: revision.revisionId,
      snapshot: clone(profile.draft)
    }, this.maxBytes);
  }

  profileDirectory(profileId) {
    const id = normalizeProfileId(profileId);
    if (!id) throw new Error("車輛配置 ID 無效");
    return path.join(this.profilesRoot, id);
  }
}

function emptyData() {
  return { schema: PROFILE_SCHEMA, activeProfileId: null, profiles: [] };
}

function createProfile(draft, name) {
  const now = new Date().toISOString();
  return {
    id: `vehicle-${crypto.randomUUID()}`,
    name: normalizeName(name) || "未命名車輛",
    createdAt: now,
    updatedAt: now,
    lastUsedAt: now,
    telemetrySignatures: [],
    revisionCount: 0,
    draft: clone(draft)
  };
}

function normalizeLegacyData(value) {
  const profiles = value.profiles.filter(isPlainObject).map(normalizeProfile);
  return {
    schema: PROFILE_SCHEMA,
    activeProfileId: profiles.some((profile) => profile.id === value.activeProfileId)
      ? value.activeProfileId
      : profiles[0]?.id ?? null,
    profiles
  };
}

function normalizeProfile(profile) {
  return {
    id: normalizeProfileId(profile.id) || `vehicle-${crypto.randomUUID()}`,
    name: normalizeName(profile.name) || "未命名車輛",
    createdAt: profile.createdAt ?? new Date().toISOString(),
    updatedAt: profile.updatedAt ?? new Date().toISOString(),
    lastUsedAt: profile.lastUsedAt ?? profile.updatedAt ?? new Date().toISOString(),
    telemetrySignatures: Array.isArray(profile.telemetrySignatures)
      ? profile.telemetrySignatures.filter(isPlainObject).map(clone)
      : [],
    revisionCount: Number.isInteger(profile.revisionCount) ? Math.max(0, profile.revisionCount) : 0,
    draft: isPlainObject(profile.draft) ? clone(profile.draft) : {}
  };
}

function profileSummary(profile) {
  const appliedRevision = profile.draft?.appliedTuneRevision;
  return {
    id: profile.id,
    name: profile.name,
    updatedAt: profile.updatedAt,
    lastUsedAt: profile.lastUsedAt,
    telemetrySignatures: clone(profile.telemetrySignatures),
    hasTuneData: Object.keys(profile.draft ?? {}).length > 0,
    hasAppliedTune: Boolean(appliedRevision?.revisionId),
    appliedRevisionId: normalizeName(appliedRevision?.revisionId) || null,
    appliedRevisionConfirmedAt: typeof appliedRevision?.confirmedAt === "string" ? appliedRevision.confirmedAt : null,
    revisionCount: profile.revisionCount ?? 0
  };
}

function revisionSummary(revision, ordinal) {
  const applied = revision.snapshot?.appliedTuneRevision ?? {};
  return {
    revisionId: revision.revisionId,
    ordinal,
    label: `版本 ${ordinal}`,
    savedAt: revision.savedAt ?? applied.confirmedAt ?? null,
    parentRevisionId: normalizeName(applied.parentRevisionId) || null,
    note: normalizeName(applied.note) || "",
    source: applied.source === "manual" ? "manual" : "recommended",
    manualOverrideCount: Array.isArray(applied.manualOverrideKeys) ? applied.manualOverrideKeys.length : 0,
    linkedRecommendationCount: Array.isArray(applied.linkedRecommendationKeys) ? applied.linkedRecommendationKeys.length : 0
  };
}

function profileName(draft, fallback) {
  return normalizeName(draft?.vehicle?.vehicleName) || normalizeName(fallback);
}

function normalizeName(value) {
  return typeof value === "string" ? value.trim().slice(0, 100) : "";
}

function normalizeProfileId(value) {
  const id = typeof value === "string" ? value.trim() : "";
  return /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : "";
}

function revisionFileName(revisionId) {
  const label = normalizeName(revisionId).replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "revision";
  const hash = crypto.createHash("sha256").update(String(revisionId)).digest("hex").slice(0, 12);
  return `${label}-${hash}.json`;
}

async function countRevisionFiles(directory) {
  try {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() && entry.name.endsWith(".json")).length;
  } catch (error) {
    if (error?.code === "ENOENT") return 0;
    throw error;
  }
}

async function writeJsonAtomic(filePath, value, maxBytes) {
  const serialized = `${JSON.stringify(value, null, 2)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > maxBytes) throw new RangeError("車輛配置資料超過大小限制");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporary, serialized, "utf8");
  try {
    await fs.rename(temporary, filePath);
  } catch (error) {
    if (!["EEXIST", "EPERM"].includes(error?.code)) throw error;
    await fs.rm(filePath, { force: true });
    await fs.rename(temporary, filePath);
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

module.exports = {
  LEGACY_PROFILE_SCHEMA,
  PROFILE_SCHEMA,
  REVISION_SCHEMA,
  TUNING_SCHEMA,
  VEHICLE_SCHEMA,
  VehicleProfileStore
};
