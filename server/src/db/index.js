import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { config } from '../config.js';

// Return DATE columns as 'YYYY-MM-DD' strings (no timezone shifting)
pg.types.setTypeParser(1082, (v) => v);
// BIGINT (counts, kobo amounts) as JS numbers
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));

const needsSsl = /\.render\.com|sslmode=require/.test(config.databaseUrl);

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: needsSsl ? { rejectUnauthorized: false } : false,
  max: 10,
});

const toCamel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const toSnake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

export function mapRow(row) {
  if (!row) return row;
  const out = {};
  for (const key of Object.keys(row)) out[toCamel(key)] = row[key];
  return out;
}

/** Run a query and return camelCased rows. */
export async function q(sql, params = [], client = pool) {
  const res = await client.query(sql, params);
  return res.rows.map(mapRow);
}

/** Run a query and return the first row (or null). */
export async function one(sql, params = [], client = pool) {
  const rows = await q(sql, params, client);
  return rows[0] ?? null;
}

/** INSERT a camelCased object into a table and return the new row. */
export async function insert(table, data, client = pool) {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  const cols = keys.map(toSnake).join(', ');
  const marks = keys.map((_, i) => `$${i + 1}`).join(', ');
  return one(`INSERT INTO ${table} (${cols}) VALUES (${marks}) RETURNING *`, keys.map((k) => data[k]), client);
}

/** UPDATE a row by id with a camelCased object and return it. */
export async function update(table, id, data, client = pool) {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (!keys.length) return one(`SELECT * FROM ${table} WHERE id = $1`, [id], client);
  const sets = keys.map((k, i) => `${toSnake(k)} = $${i + 1}`).join(', ');
  return one(
    `UPDATE ${table} SET ${sets} WHERE id = $${keys.length + 1} RETURNING *`,
    [...keys.map((k) => data[k]), id],
    client,
  );
}

/** Run fn(client) inside a transaction. */
export async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function applySchema() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const sql = fs.readFileSync(path.join(here, 'schema.sql'), 'utf8');
  await pool.query(sql);
}
