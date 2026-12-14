// Database access layer.
// EVERY SQL statement the application runs goes through runLogged(), which
// records the SQL text, parameters, timestamp, duration and result in query_log.

const { Pool } = require('pg');
const { AsyncLocalStorage } = require('node:async_hooks');
const config = require('./config');

const pool = new Pool(config.db);

// Carries the logged-in user's id through a request so logs can show who ran the query.
const requestContext = new AsyncLocalStorage();

function currentUserId() {
  const store = requestContext.getStore();
  return store && store.userId ? store.userId : null;
}

// Collapse whitespace so the log reads as one line per statement.
function normalizeSql(text) {
  return text.replace(/\s+/g, ' ').trim();
}

async function writeLog(entry) {
  try {
    // The log insert itself is not logged (that would loop forever).
    await pool.query(
      `INSERT INTO query_log (user_id, sql_text, params, executed_at, duration_ms, row_count, success, error_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        entry.userId,
        entry.sql,
        entry.params && entry.params.length ? JSON.stringify(entry.params) : null,
        entry.executedAt,
        entry.durationMs,
        entry.rowCount,
        entry.success,
        entry.error,
      ]
    );
  } catch (err) {
    console.error('Could not write query_log:', err.message);
  }
}

// Runs one statement on a pool or a transaction client and logs it.
async function runLogged(executor, text, params = []) {
  const executedAt = new Date();
  const start = process.hrtime.bigint();
  let result;
  let error;
  try {
    result = await executor.query(text, params);
    return result;
  } catch (err) {
    error = err;
    throw err;
  } finally {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    await writeLog({
      userId: currentUserId(),
      sql: normalizeSql(text),
      params,
      executedAt,
      durationMs: durationMs.toFixed(2),
      rowCount: result ? result.rowCount : null,
      success: !error,
      error: error ? error.message : null,
    });
  }
}

// Single statement outside a transaction.
function query(text, params) {
  return runLogged(pool, text, params);
}

// Runs fn inside BEGIN ... COMMIT. fn receives tx.query(text, params).
// Any thrown error rolls the whole transaction back (atomic credit transfers).
async function withTransaction(fn) {
  const client = await pool.connect();
  const tx = { query: (text, params) => runLogged(client, text, params) };
  try {
    await tx.query('BEGIN');
    const value = await fn(tx);
    await tx.query('COMMIT');
    return value;
  } catch (err) {
    try {
      await tx.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('Rollback failed:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction, requestContext };
