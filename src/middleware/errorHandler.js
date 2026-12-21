"use strict";

/**
 * Centralized error handling middleware.
 * Provides consistent error responses, structured logging, and
 * production-safe error details.
 */

const { isProduction } = require("../config/env");
const { logger } = require("../config/logger");

class AppError extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

function isOperationalError(error) {
  return error.isOperational === true;
}

function handleError(error, req, res, next) {
  const statusCode = error.statusCode || error.status || 500;
  const isOperational = isOperationalError(error);

  // Log the error with context
  const logMeta = {
    requestId: req.id,
    method: req.method,
    url: req.url,
    ip: req.ip,
    userId: req.session && req.session.adminId ? req.session.adminId : null,
    statusCode,
    operational: isOperational,
  };

  if (statusCode >= 500 || !isOperational) {
    logger.error(error.message, {
      ...logMeta,
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack,
      },
    });
  } else {
    logger.warn(error.message, logMeta);
  }

  // Don't leak error details in production
  const response = {
    error: isProduction && statusCode >= 500
      ? "Internal server error"
      : error.message || "Internal server error",
  };

  if (!isProduction && statusCode >= 500) {
    response.stack = error.stack;
  }

  if (error.code) {
    response.code = error.code;
  }

  return res.status(statusCode).json(response);
}

function asyncRoute(handler) {
  return (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);
}

function notFoundHandler(req, res, next) {
  const error = new AppError(`Route ${req.method} ${req.url} not found`, 404);
  next(error);
}

module.exports = {
  AppError,
  asyncRoute,
  errorHandler: handleError,
  notFoundHandler,
};