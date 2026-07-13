"use strict";

const SIGNATURE_SCHEMA = "fh6-tune-telemetry.vehicle-signature.v1";

function createVehicleSignature(sample, observedAt = new Date()) {
  const car = sample?.car ?? {};
  const ordinal = integerOrNull(car.ordinal);
  if (ordinal === null || ordinal <= 0) return null;
  return {
    schema: SIGNATURE_SCHEMA,
    observedAt: observedAt.toISOString(),
    ordinal,
    class: integerOrNull(car.class),
    performanceIndex: integerOrNull(car.performanceIndex),
    drivetrainType: integerOrNull(car.drivetrainType),
    numCylinders: integerOrNull(car.numCylinders),
    maxRpmBand: rpmBand(sample?.engine?.maxRpm)
  };
}

function modelKey(signature) {
  return signature?.ordinal > 0 ? `car:${signature.ordinal}` : null;
}

function buildKey(signature) {
  const model = modelKey(signature);
  if (!model) return null;
  return [
    model,
    valueKey(signature.class),
    valueKey(signature.performanceIndex),
    valueKey(signature.drivetrainType),
    valueKey(signature.numCylinders),
    valueKey(signature.maxRpmBand)
  ].join("|");
}

function signatureMatch(stored, observed) {
  if (!modelKey(stored) || modelKey(stored) !== modelKey(observed)) return "different-model";
  const fields = ["class", "performanceIndex", "drivetrainType", "numCylinders", "maxRpmBand"];
  const conflict = fields.some(
    (field) => stored[field] !== null && observed[field] !== null && stored[field] !== observed[field]
  );
  return conflict ? "build-mismatch" : "exact";
}

function describeVehicle(signature) {
  if (!signature) return "尚未偵測車輛";
  const classes = ["D", "C", "B", "A", "S1", "S2", "X"];
  const drives = ["FWD", "RWD", "AWD"];
  const classLabel = classes[signature.class] ?? "-";
  const pi = signature.performanceIndex ?? "-";
  const drive = drives[signature.drivetrainType] ?? "-";
  return `#${signature.ordinal} · ${classLabel} ${pi} · ${drive}`;
}

function rpmBand(value) {
  const rpm = Number(value);
  return Number.isFinite(rpm) && rpm > 0 ? Math.round(rpm / 100) * 100 : null;
}

function integerOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : null;
}

function valueKey(value) {
  return value === null || value === undefined ? "?" : String(value);
}

module.exports = {
  SIGNATURE_SCHEMA,
  buildKey,
  createVehicleSignature,
  describeVehicle,
  modelKey,
  signatureMatch
};
