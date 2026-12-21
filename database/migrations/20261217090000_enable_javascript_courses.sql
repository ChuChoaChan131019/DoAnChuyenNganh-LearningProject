-- Publish JavaScript courses and their own JavaScript exercises.
-- The existing C# course may still contain historical JavaScript exercises.
-- Preserve deployed routine signatures, grants and unrelated behavior.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.courses DROP CONSTRAINT courses_programming_language_check;
ALTER TABLE public.courses ADD CONSTRAINT courses_programming_language_check
  CHECK (programming_language IN ('csharp', 'javascript', 'java', 'python'));

DO $javascript_patch$
DECLARE
  patch record;
  routine record;
  definition text;
  count_matches integer;
BEGIN
  FOR patch IN
    SELECT * FROM (VALUES
      ('private.phase2_language_row_guard()', 1,
       'NEW.programming_language NOT IN (''csharp'',''java'',''python'')',
       'NEW.programming_language NOT IN (''csharp'',''javascript'',''java'',''python'')'),
      ('private.phase2_language_row_guard()', 1,
       'OR (language_value=''python'' AND NEW.language<>''python'')',
       'OR (language_value=''javascript'' AND NEW.language<>''javascript'')
      OR (language_value=''python'' AND NEW.language<>''python'')'),
      ('private.phase2_prepare_draft_payload(jsonb,uuid,integer)', 1,
       'CASE WHEN course_language=''java'' THEN ''java'' WHEN course_language=''python'' THEN ''python'' ELSE ''csharp'' END',
       'CASE WHEN course_language=''javascript'' THEN ''javascript'' WHEN course_language=''java'' THEN ''java'' WHEN course_language=''python'' THEN ''python'' ELSE ''csharp'' END'),
      ('private.phase2_prepare_draft_payload(jsonb,uuid,integer)', 1,
       'OR (course_language=''python'' AND execution_language<>''python'')',
       'OR (course_language=''javascript'' AND execution_language<>''javascript'')
    OR (course_language=''python'' AND execution_language<>''python'')'),
      ('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)', 1,
       'p_course_programming_language NOT IN (''csharp'',''java'',''python'')',
       'p_course_programming_language NOT IN (''csharp'',''javascript'',''java'',''python'')'),
      ('public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)', 1,
       'v_language NOT IN (''csharp'',''java'',''python'')',
       'v_language NOT IN (''csharp'',''javascript'',''java'',''python'')'),
      ('public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)', 1,
       'v_course_language NOT IN ('''',''csharp'',''java'',''python'')',
       'v_course_language NOT IN ('''',''csharp'',''javascript'',''java'',''python'')')
    ) AS changes(signature, expected_matches, old_fragment, new_fragment)
  LOOP
    SELECT p.oid, p.prosrc, l.lanname INTO routine
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_language l ON l.oid = p.prolang
    WHERE p.oid = to_regprocedure(patch.signature);
    IF NOT FOUND OR routine.lanname <> 'plpgsql' THEN
      RAISE EXCEPTION 'Expected PL/pgSQL function missing: %', patch.signature;
    END IF;
    count_matches := (length(routine.prosrc) - length(replace(routine.prosrc, patch.new_fragment, ''))) / length(patch.new_fragment);
    IF count_matches = patch.expected_matches THEN
      CONTINUE;
    END IF;
    count_matches := (length(routine.prosrc) - length(replace(routine.prosrc, patch.old_fragment, ''))) / length(patch.old_fragment);
    IF count_matches <> patch.expected_matches THEN
      RAISE EXCEPTION 'Expected % JavaScript patch targets in %, found %: %',
        patch.expected_matches, patch.signature, count_matches, patch.old_fragment;
    END IF;
    definition := pg_get_functiondef(routine.oid);
    IF (length(definition) - length(replace(definition, routine.prosrc, ''))) / length(routine.prosrc) <> 1 THEN
      RAISE EXCEPTION 'Cannot safely preserve function definition: %', patch.signature;
    END IF;
    EXECUTE replace(definition, routine.prosrc, replace(routine.prosrc, patch.old_fragment, patch.new_fragment));
  END LOOP;
END;
$javascript_patch$;

COMMIT;
