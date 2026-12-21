"use strict";

/**
 * Rate limiting configuration for different endpoint types.
 */

const rateLimit = require("express-rate-limit");
const { config } = require("../config/env");

function createRateLimit(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || config.rateLimitWindowMs,
    max: options.max || config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Please try again later." },
    ...options,
  });
}

const apiLimiter = createRateLimit({
  max: config.apiRateLimitMax,
  windowMs: config.apiRateLimitWindowMs,
  message: { error: "API rate limit exceeded. Please slow down." },
});

const loginLimiter = createRateLimit({
  max: config.loginRateLimitMax,
  windowMs: config.loginRateLimitWindowMs,
  message: { error: "Too many login attempts. Try again later." },
});

const uploadLimiter = createRateLimit({
  max: 20,
  windowMs: 15 * 60 * 1000,
  message: { error: "Too many file uploads. Try again later." },
});

const passwordChangeLimiter = createRateLimit({
  max: 5,
  windowMs: 60 * 60 * 1000,
  message: { error: "Too many password change attempts. Try again later." },
});

module.exports = {
  createRateLimit,
  apiLimiter,
  loginLimiter,
  uploadLimiter,
  passwordChangeLimiter,
};