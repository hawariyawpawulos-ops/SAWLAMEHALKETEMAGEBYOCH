"use strict";

/**
 * Database service layer.
 * Provides typed query helpers, transaction management, and connection pooling.
 */

const { Pool } = require("pg");
const { config, isProduction } = require("../config/env");
const { logger } = require("../config/logger");

const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: isProduction
    ? { rejectUnauthorized: false }
    : undefined,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Log slow queries
pool.on("connect", () => {
  logger.debug("Database client connected");
});

pool.on("error", (error) => {
  logger.error("Unexpected database client error", { error });
});

function query(text, params) {
  const start = Date.now();
  return pool.query(text, params).then((result) => {
    const duration = Date.now() - start;
    if (duration > 1000) {
      logger.warn("Slow query detected", {
        duration,
        query: text.substring(0, 200),
        params: params ? params.length : 0,
      });
    }
    return result;
  });
}

function getClient() {
  return pool.connect();
}

async function withTransaction(action) {
  const client = await getClient();
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function close() {
  await pool.end();
}

module.exports = {
  pool,
  query,
  getClient,
  withTransaction,
  close,
};