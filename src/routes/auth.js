"use strict";

/**
 * Authentication routes.
 */

const express = require("express");
const bcrypt = require("bcryptjs");
const { logger } = require("../config/logger");
const { AppError, asyncRoute } = require("../middleware/errorHandler");
const {
  accountFromRequest,
  requireAdmin,
} = require("../middleware/auth");
const {
  apiLimiter,
  loginLimiter,
  passwordChangeLimiter,
} = require("../middleware/rateLimit");
const {
  requiredString,
} = require("../middleware/validation");
const { query, withTransaction } = require("../services/db");
const { isValidPassword, isValidUsername, normalizeUsername } = require("../password-policy");

function createAuthRoutes({ pool }) {
  const router = express.Router();

  router.post(
    "/api/auth/login",
    loginLimiter,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const username = normalizeUsername(body.username);
      const password = body.password;

      if (!username || typeof password !== "string") {
        return res.status(400).json({ error: "Enter a username and password." });
      }

      const { rows } = await pool.query(
        `SELECT id, username, role, password_hash, is_active, is_trashed, must_change_password
         FROM admin_accounts WHERE LOWER(username) = $1`,
        [username],
      );
      const account = rows[0];
      const passwordMatches =
        account && (await bcrypt.compare(password, account.password_hash));

      if (!account || !account.is_active || account.is_trashed || !passwordMatches) {
        logger.warn("Failed login attempt", { username, ip: req.ip });
        return res.status(401).json({ error: "Invalid username or password." });
      }

      await new Promise((resolve, reject) =>
        req.session.regenerate((error) => (error ? reject(error) : resolve())),
      );
      req.session.adminId = account.id;
      await pool.query(
        "UPDATE admin_accounts SET last_login_at = NOW() WHERE id = $1",
        [account.id],
      );

      logger.info("User logged in", { userId: account.id, username: account.username });
      return res.json({
        authenticated: true,
        mustChangePassword: account.must_change_password,
      });
    }),
  );

  router.get(
    "/api/auth/session",
    asyncRoute(async (req, res) => {
      if (!req.session || !req.session.adminId) {
        return res.json({ authenticated: false });
      }

      const { rows } = await pool.query(
        `SELECT id, username, role, full_name, profile_photo, is_active, is_trashed, must_change_password
         FROM admin_accounts WHERE id = $1`,
        [req.session.adminId],
      );
      const account = rows[0];
      if (!account || !account.is_active) {
        await new Promise((resolve, reject) =>
          req.session.destroy((error) => (error ? reject(error) : resolve())),
        );
        return res.json({ authenticated: false });
      }

      return res.json({
        authenticated: true,
        account: {
          id: account.id,
          username: account.username,
          role: account.role,
          full_name: account.full_name,
          profile_photo: account.profile_photo,
          mustChangePassword: account.must_change_password,
        },
      });
    }),
  );

  router.post(
    "/api/auth/change-password",
    accountFromRequest(pool),
    passwordChangeLimiter,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const currentPassword = body.currentPassword;
      const newPassword = body.newPassword;

      if (!req.admin.must_change_password && typeof currentPassword !== "string") {
        return res.status(400).json({ error: "Enter your current password." });
      }

      const currentAccount = await pool.query(
        "SELECT password_hash FROM admin_accounts WHERE id = $1",
        [req.admin.id],
      );
      if (!currentAccount.rows[0]) {
        return res.status(401).json({ error: "Please log in again." });
      }

      if (!req.admin.must_change_password) {
        const currentMatches = await bcrypt.compare(
          currentPassword,
          currentAccount.rows[0].password_hash,
        );
        if (!currentMatches) {
          return res.status(401).json({ error: "Your current password is incorrect." });
        }
      }

      if (!isValidPassword(newPassword)) {
        return res.status(400).json({
          error: "Use a password with at least 12 characters and no more than 72 UTF-8 bytes.",
        });
      }

      const passwordHash = await bcrypt.hash(newPassword, 12);
      const { rows } = await pool.query(
        `UPDATE admin_accounts
         SET password_hash = $1, must_change_password = FALSE
         WHERE id = $2 AND is_active = TRUE
         RETURNING id, username, role`,
        [passwordHash, req.admin.id],
      );
      if (!rows[0]) {
        return res.status(401).json({ error: "Please log in again." });
      }

      await new Promise((resolve, reject) =>
        req.session.regenerate((error) => (error ? reject(error) : resolve())),
      );
      req.session.adminId = rows[0].id;

      logger.info("Password changed", { userId: rows[0].id });
      return res.json({
        account: {
          id: rows[0].id,
          username: rows[0].username,
          role: rows[0].role,
        },
      });
    }),
  );

  router.post(
    "/api/auth/logout",
    asyncRoute(async (req, res) => {
      if (req.session) {
        await new Promise((resolve, reject) =>
          req.session.destroy((error) => (error ? reject(error) : resolve())),
        );
      }
      res.clearCookie("sawla_admin", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
      });
      return res.json({ success: true });
    }),
  );

  return router;
}

module.exports = { createAuthRoutes };