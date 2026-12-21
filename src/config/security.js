"use strict";

/**
 * Security configuration and middleware helpers.
 * Centralizes CSP, CORS, and other security-related settings.
 */

const { isProduction } = require("./env");

const ALLOWED_IMAGE_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ALLOWED_DOCUMENT_TYPES = Object.freeze(["application/pdf"]);

const ALLOWED_TAXPAYER_DOCUMENT_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const ALLOWED_PROOF_TYPES = Object.freeze(["image/jpeg", "image/png", "image/webp"]);

const MAX_FILENAME_LENGTH = 255;

const SUSPICIOUS_PATTERNS = [
  /\.\./,
  /[<>]/,
  /script:/i,
  /javascript:/i,
  /data:/i,
  /vbscript:/i,
  /onload=/i,
  /onerror=/i,
];

function isSafeFilename(filename) {
  if (!filename || typeof filename !== "string") return false;
  if (filename.length > MAX_FILENAME_LENGTH) return false;
  if (filename.includes("..")) return false;
  if (filename.startsWith("/") || filename.startsWith("\\")) return false;
  if (filename.includes("\\0")) return false;
  return true;
}

function containsSuspiciousContent(value) {
  if (typeof value !== "string") return false;
  return SUSPICIOUS_PATTERNS.some((pattern) => pattern.test(value));
}

function buildCsp({ isProd }) {
  const base = {
    defaultSrc: ["'self'"],
    imgSrc: ["'self'", "data:", "https:"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    scriptSrc: ["'self'"],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    upgradeInsecureRequests: isProd ? ["https:"] : [],
  };
  return base;
}

module.exports = {
  ALLOWED_IMAGE_TYPES,
  ALLOWED_DOCUMENT_TYPES,
  ALLOWED_TAXPAYER_DOCUMENT_TYPES,
  ALLOWED_PROOF_TYPES,
  isSafeFilename,
  containsSuspiciousContent,
  buildCsp,
};