"use strict";

/**
 * Input validation middleware and helpers.
 * Replaces ad-hoc validation scattered throughout server.js.
 */

const { AppError } = require("./errorHandler");

function requiredString(value, label, { min = 1, max = 255 } = {}) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < min) {
    throw new AppError(`${label} is required.`, 400);
  }
  if (text.length > max) {
    throw new AppError(`${label} must be ${max} characters or fewer.`, 400);
  }
  return text;
}

function requiredId(value, label) {
  const id = String(value || "").trim();
  if (!/^[1-9]\d*$/.test(id)) {
    throw new AppError(`Select a valid ${label}.`, 400);
  }
  return id;
}

function optionalId(value, label) {
  if (value === undefined || value === null || value === "") return null;
  return requiredId(value, label);
}

function validDate(value, label) {
  const date = String(value || "").trim();
  const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.test(date)
    ? new Date(`${date}T00:00:00.000Z`)
    : null;
  if (!parsed || Number.isNaN(parsed.getTime())) {
    throw new AppError(`Enter a valid ${label}.`, 400);
  }
  if (parsed.toISOString().slice(0, 10) !== date) {
    throw new AppError(`Enter a valid ${label}.`, 400);
  }
  return date;
}

function optionalDate(value, label) {
  if (value === undefined || value === null || value === "") return null;
  return validDate(value, label);
}

function requiredNumber(value, label, { min = 0, max = Infinity } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new AppError(`${label} must be a valid number.`, 400);
  }
  if (num < min || num > max) {
    throw new AppError(`${label} must be between ${min} and ${max}.`, 400);
  }
  return num;
}

function optionalNumber(value, label, options = {}) {
  if (value === undefined || value === null || value === "") return null;
  return requiredNumber(value, label, options);
}

function booleanValue(value, label) {
  if (value === undefined || value === null) {
    throw new AppError(`${label} is required.`, 400);
  }
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  throw new AppError(`${label} must be true or false.`, 400);
}

function validatePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

function validateUuid(value, label) {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(String(value || ""))) {
    throw new AppError(`Invalid ${label}.`, 400);
  }
  return value;
}

module.exports = {
  requiredString,
  requiredId,
  optionalId,
  validDate,
  optionalDate,
  requiredNumber,
  optionalNumber,
  booleanValue,
  validatePagination,
  validateUuid,
};