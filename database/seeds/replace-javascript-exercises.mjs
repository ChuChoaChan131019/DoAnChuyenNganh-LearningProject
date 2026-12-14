import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import pg from 'pg';
import { exercises } from './javascript-fundamentals.dataset.mjs';
import { validateDataset } from './validate-javascript-fundamentals.mjs';

const { Client } = pg;
const manifest = validateDataset();
const client = new Client({ host: 'aws-0-ap-southeast-1.pooler.supabase.com', port: 5432, database: 'postgres', user: 'postgres.houautxgrcxyjpvcrtng', password: process.env.PGPASSWORD, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15_000 });
const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const backupDir = path.resolve(`SupabaseBackup-JavaScript-${stamp}`);

async function backupRows(ids) {
  await fs.mkdir(backupDir, { recursive: true });
  const rows = {};
  rows.exercises = (await client.query('SELECT * FROM public.code_exercises WHERE id = ANY($1::uuid[])', [ids])).rows;
  rows.revisions = (await client.query('SELECT * FROM public.code_exercise_revisions WHERE exercise_id = ANY($1::uuid[])', [ids])).rows;
  const revisionIds = rows.revisions.map((r) => r.id);
  rows.test_cases = revisionIds.length ? (await client.query('SELECT * FROM public.code_test_cases WHERE revision_id = ANY($1::uuid[])', [revisionIds])).rows : [];
  rows.progress = (await client.query('SELECT * FROM public.code_exercise_progress WHERE exercise_id = ANY($1::uuid[])', [ids])).rows;
  rows.submissions = (await client.query('SELECT * FROM public.code_exercise_submissions WHERE exercise_id = ANY($1::uuid[])', [ids])).rows;
  await fs.writeFile(path.join(backupDir, 'javascript-data.json'), JSON.stringify(rows, null, 2), 'utf8');
}

async function main() {
  assert.ok(process.env.PGPASSWORD, 'Thiếu mật khẩu database.');
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '90s'");
    await client.query("SET LOCAL lock_timeout = '5s'");
    const existing = await client.query("SELECT id FROM public.code_exercises WHERE language='javascript' FOR UPDATE");
    await backupRows(existing.rows.map((r) => r.id));
    if (existing.rowCount) {
      const ids = existing.rows.map((r) => r.id);
      await client.query('DELETE FROM public.code_exercise_submissions WHERE exercise_id = ANY($1::uuid[])', [ids]);
      await client.query('DELETE FROM public.code_exercise_progress WHERE exercise_id = ANY($1::uuid[])', [ids]);
      await client.query('DELETE FROM public.code_exercises WHERE id = ANY($1::uuid[])', [ids]);
    }
    const actor = await client.query("SELECT id FROM public.profiles WHERE role IN ('content_manager','admin') ORDER BY CASE role WHEN 'content_manager' THEN 0 ELSE 1 END, created_at LIMIT 1");
    assert.ok(actor.rowCount, 'Cần tài khoản content_manager hoặc admin.');
    const lessons = await client.query(`SELECT l.id FROM public.lessons l JOIN public.chapters ch ON ch.id=l.chapter_id JOIN public.courses c ON c.id=ch.course_id WHERE c.slug='lap-trinh-csharp-co-ban' AND l.status='published' ORDER BY ch.order_index,l.order_index LIMIT 8`);
    assert.equal(lessons.rowCount, 8, 'Không tìm đủ 8 bài học C# để gắn bài thực hành JavaScript.');
    for (const [index, exercise] of exercises.entries()) {
      const lessonId = lessons.rows[index].id;
      const payload = { lesson_id: lessonId, language: 'javascript', title: exercise.title, objective: exercise.objective, description: exercise.description, difficulty: exercise.difficulty, input_format: exercise.inputFormat, output_format: exercise.outputFormat, starter_code: exercise.starter, hint_1: 'Đọc toàn bộ stdin rồi tách token bằng khoảng trắng.', hint_2: 'Chuyển dữ liệu bằng Number và kiểm tra điều kiện biên.', hint_3: 'So sánh chính xác từng ký tự đầu ra với test công khai.', solution_code: exercise.solution, solution_explanation: exercise.explanation, test_cases: exercise.cases.map(([input, expected_output], i) => ({ input, expected_output, is_public: i === 0 })) };
      const saved = await client.query('SELECT public.save_code_exercise_draft($1,$2::jsonb,NULL,0) result', [actor.rows[0].id, JSON.stringify(payload)]);
      const draft = saved.rows[0].result;
      await client.query('SELECT public.publish_code_exercise_draft($1,$2,$3,$4)', [actor.rows[0].id, draft.id, draft.revision_id, draft.edit_version]);
    }
    const count = await client.query("SELECT count(*)::int n FROM public.code_exercises WHERE language='javascript' AND published_revision_id IS NOT NULL");
    assert.equal(count.rows[0].n, manifest.exercises);
    await client.query('COMMIT');
    console.log(JSON.stringify({ status: 'REPLACED', deleted: existing.rowCount, created: count.rows[0].n, testCases: manifest.testCases, backupDir }));
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; } finally { await client.end(); }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
