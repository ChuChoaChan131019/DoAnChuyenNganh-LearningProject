import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';

assert.ok(process.env.PGPASSWORD, 'Thiếu mật khẩu database trong phiên chạy.');
const client = new pg.Client({
  host: 'aws-0-ap-southeast-1.pooler.supabase.com',
  port: 5432,
  database: 'postgres',
  user: 'postgres.houautxgrcxyjpvcrtng',
  password: process.env.PGPASSWORD,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 15_000,
});
const migration = readFileSync(new URL('../database/migrations/20261217090000_enable_javascript_courses.sql', import.meta.url), 'utf8');

try {
  await client.connect();
  await client.query(migration);
  const check = await client.query(`
    SELECT pg_get_constraintdef(oid) AS definition
    FROM pg_constraint
    WHERE conrelid = 'public.courses'::regclass
      AND conname = 'courses_programming_language_check'
  `);
  assert.equal(check.rowCount, 1);
  assert.ok(check.rows[0].definition.includes('javascript'));
  console.log(JSON.stringify({ status: 'MIGRATED', javascriptCoursesAllowed: true }));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
