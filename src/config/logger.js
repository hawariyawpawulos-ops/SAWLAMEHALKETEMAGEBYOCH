"use strict";

/**
 * Structured logger for the application.
 * In production, logs JSON to stdout for log aggregators.
 * In development, logs human-readable output.
 */

const { isProduction, isDevelopment } = require("./env");

const LEVELS = Object.freeze({
  error: 30,
  warn: 40,
  info: 50,
  debug: 60,
});

const LEVEL_COLORS = {
  error: "\x1b[31m",
  warn: "\x1b[33m",
  info: "\x1b[36m",
  debug: "\x1b[90m",
  reset: "\x1b[0m",
};

function formatTimestamp() {
  return new Date().toISOString();
}

function serializeError(error) {
  if (!error) return null;
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
    ...(error.status ? { status: error.status } : {}),
    ...(error.code ? { code: error.code } : {}),
  };
}

function createLogger(level = isProduction() ? "info" : "debug") {
  const levelValue = LEVELS[level] || LEVELS.info;

  function log(levelName, message, meta = {}) {
    if (LEVELS[levelName] > levelValue) return;

    const entry = {
      timestamp: formatTimestamp(),
      level: levelName,
      message,
      ...meta,
    };

    if (isProduction()) {
      process.stdout.write(JSON.stringify(entry) + "\\n");
    } else {
      const color = LEVEL_COLORS[levelName] || "";
      const metaStr = Object.keys(meta).length
        ? ` ${JSON.stringify(meta)}`
        : "";
      console.log(
        `${color}[${levelName.toUpperCase()}]\x1b[0m ${entry.timestamp} ${message}${metaStr}`,
      );
    }
  }

  return {
    error: (message, meta) => log("error", message, { ...meta, error: serializeError(meta.error) }),
    warn: (message, meta) => log("warn", message, meta),
    info: (message, meta) => log("info", message, meta),
    debug: (message, meta) => log("debug", message, meta),
    child: (bindings) => ({
      error: (message, meta) => log("error", message, { ...bindings, ...meta }),
      warn: (message, meta) => log("warn", message, { ...bindings, ...meta }),
      info: (message, meta) => log("info", message, { ...bindings, ...meta }),
      debug: (message, meta) => log("debug", message, { ...bindings, ...meta }),
    }),
  };
}

const logger = createLogger();

module.exports = { logger, createLogger, LEVELS };