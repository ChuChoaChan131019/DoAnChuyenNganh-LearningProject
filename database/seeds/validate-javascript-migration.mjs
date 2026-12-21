import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const fixture = `
CREATE SCHEMA private;
CREATE TABLE public.courses (
  id uuid PRIMARY KEY,
  programming_language text NOT NULL,
  CONSTRAINT courses_programming_language_check
    CHECK (programming_language IN ('csharp','java','python'))
);
CREATE FUNCTION private.phase2_language_row_guard()
RETURNS trigger LANGUAGE plpgsql AS $body$
DECLARE language_value text;
BEGIN
  IF NEW.programming_language NOT IN ('csharp','java','python')
    OR (language_value='python' AND NEW.language<>'python') THEN
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$body$;
CREATE FUNCTION private.phase2_prepare_draft_payload(jsonb,uuid,integer)
RETURNS jsonb LANGUAGE plpgsql AS $body$
DECLARE course_language text; execution_language text;
BEGIN
  execution_language:=CASE WHEN course_language='java' THEN 'java' WHEN course_language='python' THEN 'python' ELSE 'csharp' END;
  IF false OR (course_language='python' AND execution_language<>'python') THEN
    RETURN $1;
  END IF;
  RETURN $1;
END;
$body$;
CREATE FUNCTION public.list_learner_code_exercises_languages(
  uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text
) RETURNS integer LANGUAGE plpgsql AS $body$
DECLARE p_course_programming_language text;
BEGIN
  IF p_course_programming_language NOT IN ('csharp','java','python') THEN RETURN 0; END IF;
  RETURN 0;
END;
$body$;
CREATE FUNCTION public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)
RETURNS jsonb LANGUAGE plpgsql AS $body$
DECLARE v_language text; v_course_language text;
BEGIN
  IF v_language NOT IN ('csharp','java','python') OR v_course_language NOT IN ('','csharp','java','python') THEN
    RETURN '{}'::jsonb;
  END IF;
  RETURN '{}'::jsonb;
END;
$body$;`;
const migration = readFileSync(new URL('../migrations/20261217090000_enable_javascript_courses.sql', import.meta.url), 'utf8');

try {
  await db.exec(fixture);
  await db.exec(migration);
  await db.exec(migration);
  const check = await db.query(`
    SELECT pg_get_constraintdef(oid) AS definition
    FROM pg_constraint
    WHERE conrelid='public.courses'::regclass
      AND conname='courses_programming_language_check'
  `);
  assert.equal(check.rows.length, 1);
  assert.ok(check.rows[0].definition.includes('javascript'));
  await db.query("INSERT INTO public.courses VALUES ('40000000-0000-4000-8000-000000000001','javascript')");
  const sources = await db.query(`
    SELECT p.prosrc FROM pg_proc p
    WHERE p.oid IN (
      to_regprocedure('private.phase2_language_row_guard()'),
      to_regprocedure('private.phase2_prepare_draft_payload(jsonb,uuid,integer)'),
      to_regprocedure('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)'),
      to_regprocedure('public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)')
    )
  `);
  assert.equal(sources.rows.length, 4);
  for (const source of sources.rows) assert.ok(source.prosrc.includes('javascript'));
  console.log('JavaScript migration applies twice and permits JavaScript courses.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.close();
}
