"use strict";

/**
 * Environment variable validation and typed configuration.
 * Fails fast at startup if required variables are missing or invalid.
 */

const crypto = require("node:crypto");

function requiredString(name, fallback) {
  const value = process.env[name] || fallback || "";
  if (!value) {
    throw new Error(`Environment variable ${name} is required.`);
  }
  return value;
}

function optionalString(name, fallback = "") {
  return process.env[name] || fallback;
}

function requiredBoolean(name, fallback = "false") {
  const value = String(process.env[name] || fallback).toLowerCase();
  if (value !== "true" && value !== "false") {
    throw new Error(
      `Environment variable ${name} must be "true" or "false".`,
    );
  }
  return value === "true";
}

function optionalNumber(name, fallback) {
  const value = process.env[name];
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Environment variable ${name} must be a number.`);
  }
  return parsed;
}

function isProduction() {
  return process.env.NODE_ENV === "production";
}

function isDevelopment() {
  return process.env.NODE_ENV === "development";
}

function generateSessionSecret() {
  return crypto.randomBytes(32).toString("hex");
}

function validateEncryptionKey(name, value) {
  if (!value || !/^[a-f\\d]{64}$/i.test(value)) {
    throw new Error(
      `${name} must be a 64-character hexadecimal string (32 random bytes).`,
    );
  }
  return value;
}

const config = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProduction: isProduction(),
  isDevelopment: isDevelopment(),
  port: optionalNumber("PORT", 3000),
  host: optionalString("HOST", "0.0.0.0"),
  databaseUrl: requiredString("DATABASE_URL"),
  sessionSecret: requiredString("SESSION_SECRET"),
  sessionName: optionalString("SESSION_NAME", "sawla_admin"),
  sessionMaxAge: optionalNumber("SESSION_MAX_AGE", 8 * 60 * 60 * 1000),
  publicOrigin: optionalString("PUBLIC_ORIGIN"),
  trustProxy: requiredBoolean("TRUST_PROXY", isProduction() ? "true" : "false"),

  // Bcrypt
  bcryptSaltRounds: optionalNumber("BCRYPT_SALT_ROUNDS", 12),

  // Chapa
  chapaMode: optionalString("CHAPA_MODE", "sandbox"),
  chapaPublicKey: optionalString("CHAPA_PUBLIC_KEY", ""),
  chapaSecretKey: optionalString("CHAPA_SECRET_KEY", ""),
  chapaEncryptionKey: optionalString("CHAPA_ENCRYPTION_KEY", ""),
  chapaWebhookSecret: optionalString("CHAPA_WEBHOOK_SECRET", ""),
  chapaLivePaymentsApproved: requiredBoolean(
    "CHAPA_LIVE_PAYMENTS_APPROVED",
    "false",
  ),

  // ArifPay
  arifpayEncryptionKey: optionalString("ARIFPAY_ENCRYPTION_KEY", ""),
  arifpayLivePaymentsApproved: requiredBoolean(
    "ARIFPAY_LIVE_PAYMENTS_APPROVED",
    "false",
  ),

  // Bootstrap admin
  bootstrapAdminUsername: optionalString(
    "BOOTSTRAP_ADMIN_USERNAME",
    "admin",
  ),
  bootstrapAdminPassword: optionalString("BOOTSTRAP_ADMIN_PASSWORD", ""),

  // File upload limits
  maxProfilePhotoSize: optionalNumber("MAX_PROFILE_PHOTO_SIZE", 3 * 1024 * 1024),
  maxTaxpayerDocumentSize: optionalNumber(
    "MAX_TAXPAYER_DOCUMENT_SIZE",
    5 * 1024 * 1024,
  ),
  maxNewsFileSize: optionalNumber("MAX_NEWS_FILE_SIZE", 5 * 1024 * 1024),
  maxBankTransferProofSize: optionalNumber(
    "MAX_BANK_TRANSFER_PROOF_SIZE",
    5 * 1024 * 1024,
  ),

  // Security
  bcryptRounds: optionalNumber("BCRYPT_SALT_ROUNDS", 12),
  rateLimitWindowMs: optionalNumber("RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
  rateLimitMax: optionalNumber("RATE_LIMIT_MAX", 100),
  loginRateLimitMax: optionalNumber("LOGIN_RATE_LIMIT_MAX", 5),
  loginRateLimitWindowMs: optionalNumber("LOGIN_RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
  apiRateLimitMax: optionalNumber("API_RATE_LIMIT_MAX", 300),
  apiRateLimitWindowMs: optionalNumber("API_RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
};

module.exports = {
  config,
  isProduction,
  isDevelopment,
  generateSessionSecret,
  validateEncryptionKey,
  requiredString,
  optionalString,
  requiredBoolean,
  optionalNumber,
};