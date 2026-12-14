-- Python courses and exercises are publishable; preserve Java's current state.
-- Keep deployed RPC identities, defaults and grants by replacing only guarded
-- fragments of their current definitions. Abort on any unexpected drift.
BEGIN;

ALTER TABLE public.courses DROP CONSTRAINT courses_programming_language_check;
ALTER TABLE public.courses ADD CONSTRAINT courses_programming_language_check
  CHECK (programming_language IN ('csharp', 'java', 'python'));
ALTER TABLE public.code_exercises DROP CONSTRAINT code_exercises_language_check;
ALTER TABLE public.code_exercises ADD CONSTRAINT code_exercises_language_check
  CHECK (language IN ('csharp', 'javascript', 'java', 'python'));
ALTER TABLE public.code_exercise_revisions DROP CONSTRAINT code_revisions_programming_language_check;
ALTER TABLE public.code_exercise_revisions ADD CONSTRAINT code_revisions_programming_language_check
  CHECK (programming_language IN ('csharp', 'javascript', 'java', 'python'));

DO $python_patch$
DECLARE
  patch record;
  routine record;
  definition text;
  count_matches integer;
BEGIN
  FOR patch IN
    SELECT * FROM (VALUES
      ('private.phase2_execution_language(uuid)', 1,
       'result NOT IN (''csharp'',''javascript'',''java'')',
       'result NOT IN (''csharp'',''javascript'',''java'',''python'')'),
      ('private.phase2_language_row_guard()', 1,
       'NEW.programming_language NOT IN (''csharp'',''java'')',
       'NEW.programming_language NOT IN (''csharp'',''java'',''python'')'),
      ('private.phase2_language_row_guard()', 1,
       'NEW.language NOT IN (''csharp'',''javascript'',''java'')',
       'NEW.language NOT IN (''csharp'',''javascript'',''java'',''python'')'),
      ('private.phase2_language_row_guard()', 1,
       'OR (language_value=''csharp'' AND NEW.language=''java'')',
       'OR (language_value=''python'' AND NEW.language<>''python'')
      OR (language_value=''csharp'' AND NEW.language IN (''java'',''python''))'),
      ('private.phase2_prepare_draft_payload(jsonb,uuid,integer)', 1,
       'CASE WHEN course_language=''java'' THEN ''java'' ELSE ''csharp'' END',
       'CASE WHEN course_language=''java'' THEN ''java'' WHEN course_language=''python'' THEN ''python'' ELSE ''csharp'' END'),
      ('private.phase2_prepare_draft_payload(jsonb,uuid,integer)', 1,
       'execution_language NOT IN (''csharp'',''javascript'',''java'')',
       'execution_language NOT IN (''csharp'',''javascript'',''java'',''python'')'),
      ('private.phase2_prepare_draft_payload(jsonb,uuid,integer)', 1,
       'OR (course_language=''csharp'' AND execution_language=''java'')',
       'OR (course_language=''python'' AND execution_language<>''python'')
    OR (course_language=''csharp'' AND execution_language IN (''java'',''python''))'),
      ('public.save_code_exercise_draft(uuid,jsonb,uuid,integer)', 1,
       'v_language NOT IN (''csharp'', ''javascript'', ''java'')',
       'v_language NOT IN (''csharp'', ''javascript'', ''java'', ''python'')'),
      ('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)', 1,
       'p_language NOT IN (''csharp'',''javascript'',''java'')',
       'p_language NOT IN (''csharp'',''javascript'',''java'',''python'')'),
      ('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)', 1,
       'p_course_programming_language NOT IN (''csharp'',''java'')',
       'p_course_programming_language NOT IN (''csharp'',''java'',''python'')'),
      ('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)', 1,
       'revision.programming_language IN (''csharp'',''javascript'')',
       'revision.programming_language IN (''csharp'',''javascript'',''python'')'),
      ('public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)', 2,
       'v_language NOT IN (''csharp'',''javascript'',''java'')',
       'v_language NOT IN (''csharp'',''javascript'',''java'',''python'')'),
      ('public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)', 1,
       'v_language NOT IN (''csharp'',''java'')',
       'v_language NOT IN (''csharp'',''java'',''python'')'),
      ('public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)', 1,
       'v_course_language NOT IN ('''',''csharp'',''java'')',
       'v_course_language NOT IN ('''',''csharp'',''java'',''python'')')
    ) AS changes(signature, expected_matches, old_fragment, new_fragment)
  LOOP
    SELECT p.oid, p.prosrc, l.lanname INTO routine
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_language l ON l.oid=p.prolang
    WHERE p.oid=to_regprocedure(patch.signature);
    IF NOT FOUND OR routine.lanname <> 'plpgsql' THEN
      RAISE EXCEPTION 'Expected PL/pgSQL function missing: %', patch.signature;
    END IF;
    -- Production already includes Java in this learner list; the local fixture
    -- still has the older C#/JavaScript form. Preserve either exact version.
    IF patch.signature = 'public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)'
      AND patch.old_fragment = 'revision.programming_language IN (''csharp'',''javascript'')'
      AND position(patch.old_fragment IN routine.prosrc) = 0 THEN
      patch.old_fragment := 'revision.programming_language IN (''csharp'',''javascript'',''java'')';
      patch.new_fragment := 'revision.programming_language IN (''csharp'',''javascript'',''java'',''python'')';
    END IF;
    count_matches := (length(routine.prosrc)-length(replace(routine.prosrc,patch.old_fragment,''))) / length(patch.old_fragment);
    IF count_matches <> patch.expected_matches THEN
      RAISE EXCEPTION 'Expected % Python patch targets in %, found %: %', patch.expected_matches, patch.signature, count_matches, patch.old_fragment;
    END IF;
    definition := pg_get_functiondef(routine.oid);
    IF (length(definition)-length(replace(definition,routine.prosrc,''))) / length(routine.prosrc) <> 1 THEN
      RAISE EXCEPTION 'Cannot safely preserve function definition: %', patch.signature;
    END IF;
    EXECUTE replace(definition,routine.prosrc,replace(routine.prosrc,patch.old_fragment,patch.new_fragment));
  END LOOP;
END;
$python_patch$;

COMMIT;
