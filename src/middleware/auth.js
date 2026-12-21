"use strict";

/**
 * Authentication and authorization middleware.
 * Extracted from server.js into a reusable, testable module.
 */

const { asyncRoute, AppError } = require("./errorHandler");

function accountFromRequest(pool) {
  return asyncRoute(async (req, res, next) => {
    if (!req.session || !req.session.adminId) {
      return res.status(401).json({ error: "Please log in." });
    }

    const { rows } = await pool.query(
      `SELECT id, username, role, full_name, profile_photo, is_active, is_trashed, must_change_password
       FROM admin_accounts WHERE id = $1`,
      [req.session.adminId],
    );

    const account = rows[0];
    if (!account || !account.is_active || account.is_trashed) {
      await new Promise((resolve, reject) =>
        req.session.destroy((error) => (error ? reject(error) : resolve())),
      );
      return res.status(401).json({ error: "Please log in." });
    }

    req.admin = account;
    next();
  });
}

function requireChangedPassword() {
  return (req, res, next) => {
    if (!req.admin) {
      return res.status(401).json({ error: "Please log in." });
    }
    if (req.admin.must_change_password) {
      return res.status(403).json({
        error: "Change your temporary password before continuing.",
        code: "PASSWORD_CHANGE_REQUIRED",
      });
    }
    next();
  };
}

function requireAdmin(pool) {
  return [accountFromRequest(pool), requireChangedPassword()];
}

function requireRoles(pool, roles) {
  return [
    ...requireAdmin(pool),
    (req, res, next) => {
      if (!roles.includes(req.admin.role)) {
        return res.status(403).json({
          error: "You do not have access to this dashboard.",
        });
      }
      next();
    },
  ];
}

function requireSystemAdministrator(pool) {
  return requireRoles(pool, ["system_administrator"]);
}

function requireManager(pool) {
  return requireRoles(pool, ["manager", "system_administrator"]);
}

function requireFinanceOfficer(pool) {
  return requireRoles(pool, ["finance_officer", "system_administrator", "manager"]);
}

function requireRegistrarOfficer(pool) {
  return requireRoles(pool, ["registrar_officer", "system_administrator", "manager"]);
}

function requireTaxAssessmentOfficer(pool) {
  return requireRoles(pool, ["tax_assessment_officer", "system_administrator", "manager"]);
}

module.exports = {
  accountFromRequest,
  requireChangedPassword,
  requireAdmin,
  requireRoles,
  requireSystemAdministrator,
  requireManager,
  requireFinanceOfficer,
  requireRegistrarOfficer,
  requireTaxAssessmentOfficer,
};