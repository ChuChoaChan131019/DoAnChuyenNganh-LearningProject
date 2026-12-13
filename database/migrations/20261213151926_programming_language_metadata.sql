-- Phase 2 only. Review and run explicitly; never replay historical migrations.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- Drain writers during the approved deployment. Legacy RPCs do not yet take
-- our advisory locks; lock exercise metadata and revision snapshots together.
LOCK TABLE public.courses,public.code_exercises,public.code_exercise_revisions IN ACCESS EXCLUSIVE MODE;

-- Additive metadata only. Existing code/history is not rewritten.
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS programming_language text NOT NULL DEFAULT 'csharp';
ALTER TABLE public.code_exercise_revisions
  ADD COLUMN IF NOT EXISTS programming_language text;

DO $audit$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a
    WHERE (a.attrelid,a.attname) IN
      (('public.courses'::regclass,'programming_language'),
       ('public.code_exercise_revisions'::regclass,'programming_language'))
      AND a.atttypid<>'text'::regtype AND NOT a.attisdropped) THEN
    RAISE EXCEPTION 'Unexpected language column type; review partial deployment' USING ERRCODE='42804';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.code_exercise_revisions r
    LEFT JOIN public.code_exercises e ON e.id = r.exercise_id
    LEFT JOIN public.lessons l ON l.id = e.lesson_id
    LEFT JOIN public.chapters ch ON ch.id = l.chapter_id
    LEFT JOIN public.courses c ON c.id = ch.course_id
    WHERE c.id IS NULL OR c.programming_language IS NULL
      OR c.programming_language NOT IN ('csharp','java')
      OR e.language IS NULL OR e.language NOT IN ('csharp','javascript','java')
      OR (c.programming_language='java' AND e.language<>'java')
      OR (c.programming_language='csharp' AND e.language='java')
      OR (r.programming_language IS NOT NULL AND r.programming_language IS DISTINCT FROM e.language)
  ) THEN
    RAISE EXCEPTION 'Cannot classify legacy revision: missing parent or non-Csharp course';
  END IF;
END;
$audit$;
ALTER TABLE public.courses ALTER COLUMN programming_language SET NOT NULL,
  ALTER COLUMN programming_language SET DEFAULT 'csharp';
DO $backfill$
DECLARE relation record; before_hashes jsonb := '{}'::jsonb;
  current_hash text; row_expression text; object_key text;
BEGIN
  -- Fingerprint application tables, without returning any personal data, code,
  -- hidden tests or hashes to the client. Detect trigger side effects as well
  -- as timestamp edits. Maintenance must pause unrelated application writes.
  FOR relation IN SELECT n.nspname,c.relname,c.oid FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p')
  LOOP
    row_expression := CASE WHEN relation.oid IN ('public.courses'::regclass,'public.code_exercise_revisions'::regclass)
      THEN '(to_jsonb(t)-''programming_language'')' ELSE 'to_jsonb(t)' END;
    EXECUTE format('SELECT md5(coalesce(string_agg(md5(%s::text),'''' ORDER BY md5(%s::text)),'''')) FROM %I.%I t',
      row_expression,row_expression,relation.nspname,relation.relname) INTO current_hash;
    object_key := relation.nspname||'.'||relation.relname;
    before_hashes := before_hashes || jsonb_build_object(object_key,current_hash);
  END LOOP;
  UPDATE public.code_exercise_revisions r
    SET programming_language=e.language FROM public.code_exercises e
    WHERE r.exercise_id=e.id AND r.programming_language IS NULL;
  FOR relation IN SELECT n.nspname,c.relname,c.oid FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p')
  LOOP
    row_expression := CASE WHEN relation.oid IN ('public.courses'::regclass,'public.code_exercise_revisions'::regclass)
      THEN '(to_jsonb(t)-''programming_language'')' ELSE 'to_jsonb(t)' END;
    EXECUTE format('SELECT md5(coalesce(string_agg(md5(%s::text),'''' ORDER BY md5(%s::text)),'''')) FROM %I.%I t',
      row_expression,row_expression,relation.nspname,relation.relname) INTO current_hash;
    object_key := relation.nspname||'.'||relation.relname;
    IF before_hashes->>object_key IS DISTINCT FROM current_hash THEN
      RAISE EXCEPTION 'Backfill changed application fields or history; review existing triggers';
    END IF;
  END LOOP;
END;
$backfill$;
ALTER TABLE public.code_exercise_revisions
  ALTER COLUMN programming_language SET NOT NULL;

-- The sentinel is resolved by the BEFORE trigger, and can never be stored.
-- Unlike DEFAULT csharp, it distinguishes omitted SQL values from explicit NULL.
ALTER TABLE public.code_exercise_revisions
  ALTER COLUMN programming_language SET DEFAULT '__derive_from_exercise__';

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.courses'::regclass AND conname='courses_programming_language_check') THEN
    ALTER TABLE public.courses ADD CONSTRAINT courses_programming_language_check
      CHECK (programming_language IN ('csharp', 'java'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.code_exercise_revisions'::regclass AND conname='code_revisions_programming_language_check') THEN
    ALTER TABLE public.code_exercise_revisions ADD CONSTRAINT code_revisions_programming_language_check
      CHECK (programming_language IN ('csharp', 'javascript', 'java'));
  END IF;
END;
$constraints$;
ALTER TABLE public.code_exercises DROP CONSTRAINT IF EXISTS code_exercises_language_check;
ALTER TABLE public.code_exercises ADD CONSTRAINT code_exercises_language_check
  CHECK (language IN ('csharp','javascript','java'));

CREATE SCHEMA IF NOT EXISTS private;

-- Ordinary descendant writes share the global gate. Course UPDATE statements
-- take it exclusively before row locks. Unrelated exercises remain concurrent.
CREATE OR REPLACE FUNCTION private.phase2_language_write_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  -- UPDATE takes a row lock before its row trigger runs. Course updates must
  -- obtain the exclusive gate here, before any descendant can lock the parent.
  IF TG_TABLE_NAME='courses' AND TG_OP='UPDATE' THEN
    IF NOT pg_catalog.pg_try_advisory_xact_lock(20261213,2) THEN
      RAISE EXCEPTION 'Concurrent content update; retry the entire transaction'
        USING ERRCODE='40001';
    END IF;
  ELSIF NOT pg_catalog.pg_try_advisory_xact_lock_shared(20261213, 2) THEN
    RAISE EXCEPTION 'Concurrent content update; retry the entire transaction'
      USING ERRCODE = '40001';
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private.phase2_exercise_write_lock(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  -- Nonblocking because a direct DML caller may already own a row lock.
  IF NOT pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended('phase2:exercise:' || p_id::text, 0)) THEN
    RAISE EXCEPTION 'Concurrent exercise update; retry the entire transaction'
      USING ERRCODE='40001';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.phase2_parent_language(p_kind text, p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE parent_id uuid; language_value text;
BEGIN
  IF p_kind = 'courses' THEN
    SELECT programming_language INTO language_value FROM public.courses
      WHERE id = p_id FOR SHARE;
    IF FOUND THEN RETURN language_value; END IF;
  ELSIF p_kind = 'chapters' THEN
    SELECT course_id INTO parent_id FROM public.chapters WHERE id = p_id FOR SHARE;
    IF FOUND THEN RETURN private.phase2_parent_language('courses', parent_id); END IF;
  ELSIF p_kind = 'lessons' THEN
    SELECT chapter_id INTO parent_id FROM public.lessons WHERE id = p_id FOR SHARE;
    IF FOUND THEN RETURN private.phase2_parent_language('chapters', parent_id); END IF;
  ELSIF p_kind = 'code_exercises' THEN
    SELECT lesson_id INTO parent_id FROM public.code_exercises WHERE id = p_id FOR SHARE;
    IF FOUND THEN RETURN private.phase2_parent_language('lessons', parent_id); END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported parent kind' USING ERRCODE = '22023';
  END IF;
  RAISE EXCEPTION 'Language parent not found' USING ERRCODE = 'P0002';
END;
$$;

CREATE OR REPLACE FUNCTION private.phase2_execution_language(p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result text;
BEGIN
  SELECT language INTO result FROM public.code_exercises WHERE id=p_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Exercise not found' USING ERRCODE='P0002'; END IF;
  IF result IS NULL OR result NOT IN ('csharp','javascript','java') THEN
    RAISE EXCEPTION 'Invalid execution language' USING ERRCODE='23514';
  END IF;
  RETURN result;
END; $$;

CREATE OR REPLACE FUNCTION private.phase2_exercise_language_frozen(p_id uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.code_exercise_revisions WHERE exercise_id=p_id AND status<>'draft')
 OR EXISTS(SELECT 1 FROM public.code_exercise_progress WHERE exercise_id=p_id)
 OR EXISTS(SELECT 1 FROM public.code_exercise_submissions WHERE exercise_id=p_id)
 OR EXISTS(SELECT 1 FROM public.code_submissions WHERE exercise_id=p_id);
$$;

CREATE OR REPLACE FUNCTION private.phase2_revision_used(p_id uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.code_exercise_progress WHERE last_seen_revision_id=p_id OR completed_revision_id=p_id)
 OR EXISTS(SELECT 1 FROM public.code_exercise_submissions WHERE revision_id=p_id)
 OR EXISTS(SELECT 1 FROM public.code_submissions WHERE revision_id=p_id);
$$;

CREATE OR REPLACE FUNCTION private.phase2_language_row_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  language_value text; previous_language text; parent_id uuid;
  dependency record; has_dependency boolean; parent_changed boolean := false;
BEGIN
  IF TG_OP='UPDATE' THEN
    CASE TG_TABLE_NAME
      WHEN 'chapters' THEN parent_changed := NEW.course_id IS DISTINCT FROM OLD.course_id;
      WHEN 'lessons' THEN parent_changed := NEW.chapter_id IS DISTINCT FROM OLD.chapter_id;
      WHEN 'questions' THEN parent_changed := NEW.course_id IS DISTINCT FROM OLD.course_id
        OR NEW.chapter_id IS DISTINCT FROM OLD.chapter_id OR NEW.lesson_id IS DISTINCT FROM OLD.lesson_id;
      WHEN 'quizzes' THEN parent_changed := NEW.course_id IS DISTINCT FROM OLD.course_id
        OR NEW.chapter_id IS DISTINCT FROM OLD.chapter_id;
      WHEN 'code_exercises' THEN parent_changed := NEW.lesson_id IS DISTINCT FROM OLD.lesson_id;
      ELSE NULL;
    END CASE;
    IF parent_changed AND NOT pg_catalog.pg_try_advisory_xact_lock(20261213,2) THEN
      RAISE EXCEPTION 'Concurrent parent update; retry the entire transaction' USING ERRCODE='40001';
    END IF;
  END IF;
  IF TG_TABLE_NAME='code_exercises' THEN
    PERFORM private.phase2_exercise_write_lock(NEW.id);
  ELSIF TG_TABLE_NAME IN (
    'code_exercise_revisions',
    'code_exercise_progress',
    'code_exercise_submissions',
    'code_submissions'
  ) THEN
    PERFORM private.phase2_exercise_write_lock(NEW.exercise_id);
  END IF;
  IF TG_TABLE_NAME = 'courses' THEN
    IF NEW.programming_language IS NULL THEN
      RAISE EXCEPTION 'Programming language cannot be NULL' USING ERRCODE='23502';
    END IF;
    IF NEW.programming_language NOT IN ('csharp','java') THEN
      RAISE EXCEPTION 'Unsupported programming language' USING ERRCODE='23514';
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.programming_language IS DISTINCT FROM OLD.programming_language THEN
      IF NOT pg_catalog.pg_try_advisory_xact_lock(20261213,2) THEN
        RAISE EXCEPTION 'Concurrent content update; retry the entire transaction' USING ERRCODE='40001';
      END IF;
      -- An old REPEATABLE READ snapshot cannot establish that a course is empty.
      IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'Change course language in a READ COMMITTED transaction' USING ERRCODE='40001';
      END IF;
      -- Includes archived content and history, including logical course_id links.
      FOR dependency IN
        SELECT n.nspname, c.relname, a.attname
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
        WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p')
          AND c.oid <> 'public.courses'::regclass
          AND a.atttypid = 'uuid'::regtype
          AND (a.attname='course_id' OR EXISTS (
            SELECT 1 FROM pg_catalog.pg_constraint fk
            CROSS JOIN LATERAL unnest(fk.conkey, fk.confkey) AS keys(local_att, remote_att)
            JOIN pg_catalog.pg_attribute target ON target.attrelid=fk.confrelid AND target.attnum=keys.remote_att
            WHERE fk.contype='f' AND fk.conrelid=c.oid AND fk.confrelid='public.courses'::regclass
              AND keys.local_att=a.attnum AND target.attname='id'
          ))
      LOOP
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I=$1)',
          dependency.nspname, dependency.relname, dependency.attname)
          INTO has_dependency USING OLD.id;
        IF has_dependency THEN
          RAISE EXCEPTION 'Cannot change language of a course with content or history' USING ERRCODE='23514';
        END IF;
      END LOOP;
    END IF;
    language_value := NEW.programming_language;

  ELSIF TG_TABLE_NAME = 'chapters' THEN
    language_value := private.phase2_parent_language('courses', NEW.course_id);
    IF TG_OP='UPDATE' AND NEW.course_id IS DISTINCT FROM OLD.course_id THEN
      previous_language := private.phase2_parent_language('courses', OLD.course_id);
      IF EXISTS (SELECT 1 FROM public.questions q
        WHERE (q.chapter_id=NEW.id OR q.lesson_id IN
          (SELECT l.id FROM public.lessons l WHERE l.chapter_id=NEW.id))
          AND q.course_id IS DISTINCT FROM NEW.course_id)
        OR EXISTS (SELECT 1 FROM public.quizzes q WHERE q.chapter_id=NEW.id
          AND q.course_id IS DISTINCT FROM NEW.course_id) THEN
        RAISE EXCEPTION 'Chapter move would invalidate dependent course placement' USING ERRCODE='23514';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'lessons' THEN
    language_value := private.phase2_parent_language('chapters', NEW.chapter_id);
    IF TG_OP='UPDATE' AND NEW.chapter_id IS DISTINCT FROM OLD.chapter_id THEN
      previous_language := private.phase2_parent_language('chapters', OLD.chapter_id);
      IF EXISTS (SELECT 1 FROM public.questions q WHERE q.lesson_id=NEW.id
        AND q.chapter_id IS DISTINCT FROM NEW.chapter_id) THEN
        RAISE EXCEPTION 'Lesson move would invalidate question placement' USING ERRCODE='23514';
      END IF;
      IF to_regclass('public.discussion_posts') IS NOT NULL THEN
        EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.discussion_posts WHERE lesson_id=$1 AND chapter_id IS DISTINCT FROM $2)'
          INTO has_dependency USING NEW.id,NEW.chapter_id;
        IF has_dependency THEN
          RAISE EXCEPTION 'Lesson move would invalidate discussion placement' USING ERRCODE='23514';
        END IF;
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME IN ('questions','quizzes') THEN
    language_value := private.phase2_parent_language('courses', NEW.course_id);
    IF TG_OP='UPDATE' AND NEW.course_id IS DISTINCT FROM OLD.course_id THEN
      previous_language := private.phase2_parent_language('courses', OLD.course_id);
      IF TG_TABLE_NAME='questions' THEN
        IF EXISTS (SELECT 1 FROM public.quiz_questions link JOIN public.quizzes q ON q.id=link.quiz_id
          WHERE link.question_id=NEW.id AND q.course_id IS DISTINCT FROM NEW.course_id) THEN
          RAISE EXCEPTION 'Question move would invalidate quiz course placement' USING ERRCODE='23514';
        END IF;
      ELSIF EXISTS (SELECT 1 FROM public.quiz_questions link JOIN public.questions q ON q.id=link.question_id
        WHERE link.quiz_id=NEW.id AND q.course_id IS DISTINCT FROM NEW.course_id) THEN
        RAISE EXCEPTION 'Quiz move would invalidate question course placement' USING ERRCODE='23514';
      END IF;
    END IF;
    IF NEW.chapter_id IS NOT NULL THEN
      SELECT course_id INTO parent_id FROM public.chapters WHERE id=NEW.chapter_id FOR SHARE;
      IF parent_id IS DISTINCT FROM NEW.course_id THEN
        RAISE EXCEPTION 'Chapter belongs to another course' USING ERRCODE='23514';
      END IF;
    END IF;
    IF TG_TABLE_NAME='questions' THEN
      IF NEW.lesson_id IS NOT NULL THEN
        SELECT chapter_id INTO parent_id FROM public.lessons WHERE id=NEW.lesson_id FOR SHARE;
        IF parent_id IS DISTINCT FROM NEW.chapter_id THEN
          RAISE EXCEPTION 'Lesson belongs to another chapter' USING ERRCODE='23514';
        END IF;
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'code_exercises' THEN
    language_value := private.phase2_parent_language('lessons',NEW.lesson_id);
    IF NEW.language IS NULL THEN RAISE EXCEPTION 'Execution language cannot be NULL' USING ERRCODE='23502'; END IF;
    IF NEW.language NOT IN ('csharp','javascript','java')
      OR (language_value='java' AND NEW.language<>'java')
      OR (language_value='csharp' AND NEW.language='java') THEN
      RAISE EXCEPTION 'Execution language does not match course policy' USING ERRCODE='23514';
    END IF;
    IF TG_OP='UPDATE' THEN
      IF NEW.lesson_id IS DISTINCT FROM OLD.lesson_id THEN
        IF OLD.published_revision_id IS NOT NULL THEN
          RAISE EXCEPTION 'Cannot move a published exercise' USING ERRCODE='23514';
        END IF;
        previous_language := private.phase2_parent_language('lessons',OLD.lesson_id);
      END IF;
      IF NEW.language IS DISTINCT FROM OLD.language AND private.phase2_exercise_language_frozen(OLD.id) THEN
        RAISE EXCEPTION 'Published or used exercise language is immutable' USING ERRCODE='23514';
      END IF;
      IF NEW.language IS DISTINCT FROM OLD.language AND current_setting('transaction_isolation')<>'read committed' THEN
        RAISE EXCEPTION 'Change draft language in READ COMMITTED' USING ERRCODE='40001';
      END IF;
    END IF;
    IF NEW.language='java' AND NEW.published_revision_id IS NOT NULL THEN
      RAISE EXCEPTION 'Java is draft-only' USING ERRCODE='23514';
    END IF;

  ELSIF TG_TABLE_NAME = 'code_exercise_revisions' THEN
    language_value := private.phase2_execution_language(NEW.exercise_id);
    IF NEW.programming_language IS NULL THEN
      RAISE EXCEPTION 'Revision language cannot be NULL' USING ERRCODE='23502';
    END IF;
    IF TG_OP='INSERT' AND NEW.programming_language='__derive_from_exercise__' THEN NEW.programming_language:=language_value; END IF;
    IF TG_OP='UPDATE' THEN
      IF OLD.status<>'draft' AND NEW.status='draft' THEN
        RAISE EXCEPTION 'Published snapshots cannot become unused drafts' USING ERRCODE='23514';
      END IF;
      IF NEW.exercise_id IS DISTINCT FROM OLD.exercise_id THEN
        RAISE EXCEPTION 'Revision exercise is immutable' USING ERRCODE='23514';
      END IF;
      IF NEW.programming_language IS DISTINCT FROM OLD.programming_language
        OR language_value IS DISTINCT FROM OLD.programming_language THEN
        IF current_setting('transaction_isolation')<>'read committed' THEN
          RAISE EXCEPTION 'Change draft language in READ COMMITTED' USING ERRCODE='40001';
        END IF;
        IF OLD.status<>'draft' OR NEW.status<>'draft'
          OR private.phase2_revision_used(OLD.id)
          OR private.phase2_exercise_language_frozen(OLD.exercise_id)
          OR NEW.edit_version<=OLD.edit_version THEN
          RAISE EXCEPTION 'Used revision language is immutable; draft edits require a newer version' USING ERRCODE='23514';
        END IF;
        IF NEW.programming_language IS DISTINCT FROM OLD.programming_language
          AND NEW.programming_language IS DISTINCT FROM language_value THEN
          RAISE EXCEPTION 'Forged revision language' USING ERRCODE='23514';
        END IF;
        NEW.programming_language:=language_value;
      END IF;
    END IF;
    IF NEW.programming_language IS DISTINCT FROM language_value THEN
      RAISE EXCEPTION 'Revision language does not match exercise' USING ERRCODE='23514';
    END IF;

  ELSIF TG_TABLE_NAME IN (
    'code_exercise_progress',
    'code_exercise_submissions',
    'code_submissions'
  ) THEN
    language_value := private.phase2_execution_language(NEW.exercise_id);

    IF language_value = 'java' THEN
      RAISE EXCEPTION
        'Java learner writes are unavailable in phase 2'
        USING ERRCODE = '23514';
    END IF;

    IF TG_TABLE_NAME = 'code_submissions' THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.code_exercise_revisions r
        WHERE r.id = NEW.revision_id
          AND r.exercise_id = NEW.exercise_id
      ) THEN
        RAISE EXCEPTION
          'Submission revision does not belong to exercise'
          USING ERRCODE = '23514';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME='quiz_questions' THEN
    SELECT course_id INTO parent_id FROM public.quizzes WHERE id=NEW.quiz_id FOR SHARE;
    language_value := private.phase2_parent_language('courses', parent_id);
    IF EXISTS (SELECT 1 FROM public.questions q WHERE q.id=NEW.question_id
      AND q.course_id IS DISTINCT FROM parent_id) THEN
      RAISE EXCEPTION 'Quiz and question belong to different courses' USING ERRCODE='23514';
    END IF;
    SELECT course_id INTO parent_id FROM public.questions WHERE id=NEW.question_id FOR SHARE;
    IF language_value IS DISTINCT FROM private.phase2_parent_language('courses', parent_id) THEN
      RAISE EXCEPTION 'Quiz and question have different languages' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF previous_language IS NOT NULL AND previous_language<>language_value THEN
    RAISE EXCEPTION 'Cannot move content between programming languages' USING ERRCODE='23514';
  END IF;
  IF language_value='java' THEN
    IF TG_TABLE_NAME='quizzes' THEN
      IF coalesce(NEW.is_active,false) THEN
        RAISE EXCEPTION 'Java is draft-only in phase 2' USING ERRCODE='23514';
      END IF;
    ELSIF TG_TABLE_NAME IN ('courses','chapters','lessons','questions','code_exercise_revisions') THEN
      IF NEW.status IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'Java is draft-only in phase 2' USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.phase2_prepare_draft_payload(p_payload jsonb,p_exercise_id uuid,p_expected_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE course_language text; execution_language text;
BEGIN
  IF p_expected_version IS NULL THEN RAISE EXCEPTION 'Expected version is required' USING ERRCODE='22023'; END IF;
  IF NOT pg_catalog.pg_try_advisory_xact_lock_shared(20261213,2) THEN
    RAISE EXCEPTION 'Concurrent content update' USING ERRCODE='40001';
  END IF;
  IF p_exercise_id IS NOT NULL THEN PERFORM private.phase2_exercise_write_lock(p_exercise_id); END IF;
  course_language:=private.phase2_parent_language('lessons',(p_payload->>'lesson_id')::uuid);
  IF p_payload->'language' IS NOT NULL AND jsonb_typeof(p_payload->'language') NOT IN ('null','string') THEN
    RAISE EXCEPTION 'Invalid execution language type' USING ERRCODE='22023';
  END IF;
  execution_language:=p_payload->>'language';
  IF execution_language IS NULL AND p_exercise_id IS NOT NULL THEN execution_language:=private.phase2_execution_language(p_exercise_id); END IF;
  execution_language:=coalesce(execution_language,CASE WHEN course_language='java' THEN 'java' ELSE 'csharp' END);
  IF execution_language NOT IN ('csharp','javascript','java')
    OR (course_language='java' AND execution_language<>'java')
    OR (course_language='csharp' AND execution_language='java') THEN
    RAISE EXCEPTION 'Execution language does not match course policy' USING ERRCODE='23514';
  END IF;
  IF p_payload ? 'programming_language' AND
    (jsonb_typeof(p_payload->'programming_language') IS DISTINCT FROM 'string'
      OR p_payload->>'programming_language' IS DISTINCT FROM execution_language) THEN
    RAISE EXCEPTION 'Conflicting execution metadata' USING ERRCODE='23514';
  END IF;
  RETURN p_payload||jsonb_build_object('language',execution_language);
END; $$;

-- Insert a single validation call into the existing PL/pgSQL body. Preserve
-- OID, signature, defaults, return type, SECURITY, search_path and EXECUTE ACL.
-- Fail closed if the expected top-level BEGIN cannot be identified. Never
-- replace the remainder of an unverified production RPC with a repo snapshot.
DO $rpc_guard$
DECLARE routine record; patched text; definition text;
BEGIN
  SELECT p.oid,p.prosrc,p.prokind,l.lanname INTO routine
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid=p.prolang
  WHERE p.oid=to_regprocedure('public.save_code_exercise_draft(uuid,jsonb,uuid,integer)');
  IF NOT FOUND OR routine.lanname <> 'plpgsql' OR routine.prokind <> 'f' THEN
    RAISE EXCEPTION 'Expected save_code_exercise_draft PL/pgSQL RPC missing';
  END IF;
  IF position('private.phase2_prepare_draft_payload' IN routine.prosrc)=0 THEN
    IF regexp_count(routine.prosrc,'(?n)^[[:blank:]]*BEGIN[[:blank:]]*\r?$')<>1 THEN
      RAISE EXCEPTION 'Ambiguous draft RPC BEGIN blocks; review actual definition';
    END IF;
    patched := regexp_replace(routine.prosrc,
      '(?n)^[[:blank:]]*BEGIN[[:blank:]]*\r?$',
      E'BEGIN\n    p_payload := private.phase2_prepare_draft_payload(p_payload,p_exercise_id,p_expected_version);');
    IF position('v_language NOT IN (''csharp'', ''javascript'')' IN patched)=0 THEN
      RAISE EXCEPTION 'Expected deployed Csharp/JavaScript authoring RPC missing';
    END IF;
    patched:=replace(patched,'v_language NOT IN (''csharp'', ''javascript'')','v_language NOT IN (''csharp'', ''javascript'', ''java'')');
    IF patched=routine.prosrc THEN RAISE EXCEPTION 'Unrecognized draft RPC body; review SQL definition before deployment'; END IF;
    definition := pg_get_functiondef(routine.oid);
    IF array_length(string_to_array(definition,routine.prosrc),1)<>2 THEN
      RAISE EXCEPTION 'Cannot safely preserve draft RPC definition';
    END IF;
    EXECUTE replace(definition,routine.prosrc,patched);
  END IF;
END;
$rpc_guard$;

CREATE OR REPLACE FUNCTION private.phase2_rpc_entry(p_kind text, p_exercise_id uuid, p_revision_id uuid, p_version integer)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT pg_catalog.pg_try_advisory_xact_lock_shared(20261213,2) THEN
    RAISE EXCEPTION 'Concurrent content update; retry the entire transaction' USING ERRCODE='40001';
  END IF;
  PERFORM private.phase2_exercise_write_lock(p_exercise_id);
  IF p_kind IN ('publish','submit') AND p_revision_id IS NULL THEN
    RAISE EXCEPTION 'Revision ID is required' USING ERRCODE='22023';
  END IF;
  IF p_kind IN ('publish','save') AND p_version IS NULL THEN
    RAISE EXCEPTION 'Expected version is required' USING ERRCODE='22023';
  END IF;
  IF private.phase2_execution_language(p_exercise_id)='java' THEN
    RAISE EXCEPTION 'Java execution and publication are unavailable in phase 2' USING ERRCODE='22023';
  END IF;
END;
$$;

DO $rpc_entries$
DECLARE entry record; routine record; patched text; definition text;
BEGIN
  FOR entry IN SELECT * FROM (VALUES
    ('public.publish_code_exercise_draft(uuid,uuid,uuid,integer)', 'PERFORM private.phase2_rpc_entry(''publish'',p_exercise_id,p_revision_id,p_expected_edit_version);'),
    ('public.save_learner_code_progress(uuid,uuid,text,integer)', 'PERFORM private.phase2_rpc_entry(''save'',p_exercise_id,NULL,p_expected_version);'),
    ('public.record_code_exercise_run(uuid,uuid)', 'PERFORM private.phase2_rpc_entry(''run'',p_exercise_id,NULL,NULL);'),
    ('public.open_code_exercise_hint(uuid,uuid,integer)', 'PERFORM private.phase2_rpc_entry(''hint'',p_exercise_id,NULL,NULL);'),
    ('public.submit_code_exercise(uuid,uuid,uuid,text,integer,integer,jsonb)', 'PERFORM private.phase2_rpc_entry(''submit'',p_exercise_id,p_revision_id,NULL);')
  ) AS items(signature,call_sql) LOOP
    SELECT p.oid,p.prosrc,l.lanname INTO routine
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid=p.prolang
    WHERE p.oid=to_regprocedure(entry.signature);
    IF NOT FOUND OR routine.lanname<>'plpgsql' THEN
      RAISE EXCEPTION 'Expected PL/pgSQL RPC missing: %',entry.signature;
    END IF;
    IF position('private.phase2_rpc_entry' IN routine.prosrc)=0 THEN
      IF regexp_count(routine.prosrc,'(?n)^[[:blank:]]*BEGIN[[:blank:]]*\r?$')<>1 THEN
        RAISE EXCEPTION 'Ambiguous RPC BEGIN blocks; review actual definition: %',entry.signature;
      END IF;
      patched := regexp_replace(routine.prosrc,'(?n)^[[:blank:]]*BEGIN[[:blank:]]*\r?$',E'BEGIN\n    '||entry.call_sql);
      definition := pg_get_functiondef(routine.oid);
      IF patched=routine.prosrc OR array_length(string_to_array(definition,routine.prosrc),1)<>2 THEN
        RAISE EXCEPTION 'Unrecognized RPC body; review SQL definition: %',entry.signature;
      END IF;
      EXECUTE replace(definition,routine.prosrc,patched);
    END IF;
  END LOOP;
END;
$rpc_entries$;

-- Keep RETURNS TABLE unchanged; reject NULL rather than removing LIMIT.
DO $list_limit$
DECLARE routine record; patched text; definition text;
BEGIN
  SELECT p.oid,p.prosrc,l.lanname INTO routine
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid=p.prolang
    WHERE p.oid=to_regprocedure('public.list_learner_code_exercises(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer)');
  IF NOT FOUND OR routine.lanname<>'plpgsql' THEN
    RAISE EXCEPTION 'Expected learner list PL/pgSQL RPC missing';
  END IF;
  IF position('phase2_null_page_guard' IN routine.prosrc)=0 THEN
    IF regexp_count(routine.prosrc,'(?n)^[[:blank:]]*BEGIN[[:blank:]]*\r?$')<>1 THEN
      RAISE EXCEPTION 'Ambiguous learner list BEGIN blocks; review actual definition';
    END IF;
    patched := regexp_replace(routine.prosrc,'(?n)^[[:blank:]]*BEGIN[[:blank:]]*\r?$',
      E'BEGIN\n    -- phase2_null_page_guard\n    IF p_limit IS NULL THEN RAISE EXCEPTION ''Page size is required'' USING ERRCODE=''22023''; END IF;');
    definition := pg_get_functiondef(routine.oid);
    IF patched=routine.prosrc OR array_length(string_to_array(definition,routine.prosrc),1)<>2 THEN
      RAISE EXCEPTION 'Unrecognized learner list definition';
    END IF;
    EXECUTE replace(definition,routine.prosrc,patched);
  END IF;
END;
$list_limit$;

CREATE OR REPLACE FUNCTION public.record_code_exercise_run_for_revision(p_actor_id uuid,p_exercise_id uuid,p_revision_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  PERFORM private.phase2_rpc_entry('submit',p_exercise_id,p_revision_id,NULL);
  IF public.code_exercise_published_revision(p_exercise_id) IS DISTINCT FROM p_revision_id THEN
    RAISE EXCEPTION 'Exercise has a newer revision' USING ERRCODE='PT409';
  END IF;
  RETURN public.record_code_exercise_run(p_actor_id,p_exercise_id);
END;
$$;
REVOKE ALL ON FUNCTION public.record_code_exercise_run_for_revision(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_code_exercise_run_for_revision(uuid,uuid,uuid) TO service_role;

-- Serialize all existing course-linked tables, including history. Only triggers
-- prefixed phase2_ are installed; no existing RLS, policies, ACL or rows change.
DO $triggers$
DECLARE relation record; table_name text;
BEGIN
  FOR relation IN
    WITH RECURSIVE related(oid) AS (
      SELECT 'public.courses'::regclass::oid
      UNION
      SELECT fk.conrelid FROM pg_catalog.pg_constraint fk
      JOIN related r ON fk.confrelid=r.oid WHERE fk.contype='f'
    )
    SELECT DISTINCT n.nspname,c.relname
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p')
      AND (c.oid IN (SELECT oid FROM related) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid
          AND a.attname='course_id' AND a.atttypid='uuid'::regtype AND NOT a.attisdropped))
  LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER phase2_00_language_serialization BEFORE INSERT OR UPDATE OR DELETE ON %I.%I FOR EACH STATEMENT EXECUTE FUNCTION private.phase2_language_write_lock()', relation.nspname,relation.relname);
  END LOOP;
  FOREACH table_name IN ARRAY ARRAY[
    'courses',
    'chapters',
    'lessons',
    'questions',
    'quizzes',
    'quiz_questions',
    'code_exercises',
    'code_exercise_revisions',
    'code_exercise_progress',
    'code_exercise_submissions',
    'code_submissions'
  ] LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER phase2_10_language_invariants BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.phase2_language_row_guard()',table_name);
  END LOOP;
END;
$triggers$;


REVOKE ALL ON FUNCTION private.phase2_language_write_lock() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.phase2_exercise_write_lock(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.phase2_parent_language(text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.phase2_language_row_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.phase2_prepare_draft_payload(jsonb,uuid,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.phase2_rpc_entry(text,uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.phase2_language_write_lock(), private.phase2_parent_language(text,uuid), private.phase2_language_row_guard(), private.phase2_prepare_draft_payload(jsonb,uuid,integer), private.phase2_rpc_entry(text,uuid,uuid,integer) TO service_role;
GRANT EXECUTE ON FUNCTION private.phase2_exercise_write_lock(uuid) TO service_role;

-- Versioned JSON catalog; the original RPC and its return contract are untouched.
CREATE OR REPLACE FUNCTION public.content_catalog_page_languages(
  p_kind text, p_actor_id uuid, p_filters jsonb DEFAULT '{}'::jsonb,
  p_page integer DEFAULT 1, p_page_size integer DEFAULT 10
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_language text := coalesce(CASE WHEN p_kind='code' THEN p_filters->>'language' END,p_filters->>'programming_language','');
  v_course_language text := coalesce(p_filters->>'course_programming_language','');
  v_search text := '%' || lower(trim(coalesce(p_filters->>'search', ''))) || '%';
  v_level text := lower(coalesce(p_filters->>'level', ''));
  v_status text := lower(coalesce(p_filters->>'status', ''));
  v_source text := coalesce(p_filters->>'source', 'all');
  v_offset bigint;
  v_result jsonb;
  v_stats jsonb := '{}'::jsonb;
BEGIN
  IF jsonb_typeof(p_filters) IS DISTINCT FROM 'object'
    OR (p_filters ? 'programming_language' AND
      (jsonb_typeof(p_filters->'programming_language') IS DISTINCT FROM 'string'
        OR (p_kind='code' AND v_language NOT IN ('csharp','javascript','java'))
        OR (p_kind<>'code' AND v_language NOT IN ('csharp','java'))))
    OR v_course_language NOT IN ('','csharp','java')
    OR (p_filters ? 'language' AND (p_kind<>'code' OR jsonb_typeof(p_filters->'language')<>'string' OR v_language NOT IN ('csharp','javascript','java')))
    OR (p_filters ? 'course_programming_language' AND jsonb_typeof(p_filters->'course_programming_language') IS DISTINCT FROM 'string')
    OR (p_kind='code' AND p_filters ? 'language' AND p_filters ? 'programming_language' AND p_filters->>'language' IS DISTINCT FROM p_filters->>'programming_language') THEN
    RAISE EXCEPTION 'Invalid language filter' USING ERRCODE='22023';
  END IF;
  IF p_page IS NULL OR p_page < 1 OR p_page > 1000000 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 50 THEN
    RAISE EXCEPTION 'Invalid pagination' USING ERRCODE = '22023';
  END IF;
  SELECT role INTO v_role FROM public.profiles WHERE id = p_actor_id;
  IF v_role IS NULL OR NOT (v_role IN ('admin', 'content_manager') OR (v_role = 'learner' AND p_kind IN ('courses', 'lessons'))) THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;
  v_offset := (p_page::bigint - 1) * p_page_size;

  IF p_kind = 'courses' THEN
    WITH filtered AS NOT MATERIALIZED (
      SELECT c.*,
        (SELECT count(*) FROM public.chapters ch WHERE ch.course_id = c.id AND (v_role <> 'learner' OR ch.status = 'published')) AS chapter_count,
        (SELECT count(*) FROM public.lessons l JOIN public.chapters ch ON ch.id = l.chapter_id
          WHERE ch.course_id = c.id AND (v_role <> 'learner' OR (ch.status = 'published' AND l.status = 'published'))) AS lesson_count
      FROM public.courses c
      WHERE (v_language='' OR c.programming_language=v_language)
        AND (v_role <> 'learner' OR c.status = 'published')
        AND lower(c.title || ' ' || c.slug || ' ' || coalesce(c.description, '')) LIKE v_search
        AND (v_level = '' OR lower(c.level) = v_level)
        AND (v_status = '' OR (v_status = 'published' AND c.status = 'published') OR (v_status = 'draft' AND c.status <> 'published'))
    ), selected AS (
      SELECT * FROM filtered ORDER BY
        CASE WHEN p_filters->>'sort' = 'Title A-Z' THEN title END ASC,
        CASE WHEN p_filters->>'sort' = 'Most lessons' THEN lesson_count END DESC,
        CASE WHEN coalesce(p_filters->>'sort', '') NOT IN ('Title A-Z', 'Most lessons') THEN updated_at END DESC,
        title, id LIMIT p_page_size OFFSET v_offset
    ) SELECT jsonb_build_object('total', (SELECT count(*) FROM filtered), 'items', coalesce((SELECT jsonb_agg(
      jsonb_build_object('id', id, 'title', title, 'slug', slug, 'programming_language', programming_language, 'description', coalesce(description, ''),
        'level', initcap(coalesce(level, 'beginner')), 'status', CASE WHEN status = 'published' THEN 'Published' ELSE 'Draft' END,
        'chapters', chapter_count, 'lessons', lesson_count, 'updated', to_char(updated_at, 'YYYY-MM-DD'),
        'gradient', 'from-[#d9eef0] to-[#fbe8e4]')
    ) FROM selected), '[]'::jsonb)) INTO v_result;

  ELSIF p_kind = 'lessons' THEN
    WITH filtered AS NOT MATERIALIZED (
      SELECT l.id, l.title, l.status, l.order_index, l.is_ai_generated, l.estimated_duration_minutes,
        l.created_at, c.programming_language, ch.title AS chapter_title, c.title AS course_title, c.slug AS course_slug
      FROM public.lessons l JOIN public.chapters ch ON ch.id = l.chapter_id JOIN public.courses c ON c.id = ch.course_id
      WHERE (v_language='' OR c.programming_language=v_language) AND (v_role <> 'learner' OR (l.status = 'published' AND ch.status = 'published' AND c.status = 'published'))
        AND lower(l.title || ' ' || ch.title || ' ' || c.title || ' ' || l.id::text) LIKE v_search
    ), selected AS (SELECT * FROM filtered ORDER BY course_title, chapter_title, order_index, id LIMIT p_page_size OFFSET v_offset)
    SELECT jsonb_build_object('total', (SELECT count(*) FROM filtered), 'items', coalesce((SELECT jsonb_agg(
      jsonb_build_object('id', id, 'title', title, 'programming_language', programming_language, 'slug', id::text, 'code', 'L' || lpad(order_index::text, 2, '0'),
        'duration', coalesce(estimated_duration_minutes, 0)::text || 'm', 'ai', coalesce(is_ai_generated, false),
        'status', CASE WHEN status = 'published' THEN 'Published' ELSE 'Draft' END,
        'course', course_title, 'chapter', chapter_title, 'courseTitle', course_title, 'courseSlug', course_slug, 'chapterTitle', chapter_title)
    ) FROM selected), '[]'::jsonb)) INTO v_result;

  ELSIF p_kind = 'questions' THEN
    WITH filtered AS NOT MATERIALIZED (
      SELECT q.*, c.programming_language, c.title AS course_title, ch.title AS chapter_title, l.title AS lesson_title
      FROM public.questions q JOIN public.courses c ON c.id = q.course_id
      LEFT JOIN public.chapters ch ON ch.id = q.chapter_id LEFT JOIN public.lessons l ON l.id = q.lesson_id
      WHERE (v_language='' OR c.programming_language=v_language) AND q.generated_for_user_id IS NULL AND q.deleted_at IS NULL
        AND lower(q.content || ' ' || c.title || ' ' || coalesce(ch.title, '') || ' ' || coalesce(l.title, '')) LIKE v_search
        AND (coalesce(p_filters->>'course_id', '') = '' OR q.course_id = (p_filters->>'course_id')::uuid)
        AND (coalesce(p_filters->>'chapter_id', '') = '' OR q.chapter_id = (p_filters->>'chapter_id')::uuid)
        AND (coalesce(p_filters->>'lesson_id', '') = '' OR q.lesson_id = (p_filters->>'lesson_id')::uuid)
        AND (coalesce(p_filters->>'question_type', '') = '' OR q.question_type = p_filters->>'question_type')
        AND (coalesce(p_filters->>'difficulty', '') = '' OR q.difficulty = p_filters->>'difficulty')
        AND (v_status = '' OR q.status = v_status)
        AND (v_source = 'all' OR coalesce(q.is_ai_generated, false) = (v_source = 'ai'))
        AND NOT (q.id::text = ANY(string_to_array(coalesce(p_filters->>'exclude_ids', ''), ',')))
    ), selected AS (SELECT * FROM filtered ORDER BY created_at DESC, id DESC LIMIT p_page_size OFFSET v_offset)
    SELECT jsonb_build_object('total', (SELECT count(*) FROM filtered), 'items', coalesce((SELECT jsonb_agg(
      (to_jsonb(q) - 'course_title' - 'chapter_title' - 'lesson_title') || jsonb_build_object(
        'course', jsonb_build_object('id', course_id, 'title', course_title),
        'chapter', CASE WHEN chapter_id IS NULL THEN NULL ELSE jsonb_build_object('id', chapter_id, 'title', chapter_title) END,
        'lesson', CASE WHEN lesson_id IS NULL THEN NULL ELSE jsonb_build_object('id', lesson_id, 'title', lesson_title) END,
        'options', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'option_text', o.option_text, 'is_correct', o.is_correct, 'order_index', o.order_index) ORDER BY o.order_index, o.id)
          FROM public.question_options o WHERE o.question_id = q.id), '[]'::jsonb))
    ) FROM selected q), '[]'::jsonb)) INTO v_result;
    SELECT jsonb_build_object('total', count(*), 'drafts', count(*) FILTER (WHERE status = 'draft'),
      'approved', count(*) FILTER (WHERE status = 'approved'), 'rejected', count(*) FILTER (WHERE status = 'rejected'))
      INTO v_stats FROM public.questions WHERE generated_for_user_id IS NULL AND deleted_at IS NULL;

  ELSIF p_kind = 'quizzes' THEN
    WITH filtered AS NOT MATERIALIZED (
      SELECT q.*, c.programming_language, c.title AS course_title,
        q.is_active AND EXISTS(SELECT 1 FROM public.quiz_questions qq JOIN public.questions x ON x.id = qq.question_id WHERE qq.quiz_id = q.id AND x.status = 'approved') AS published,
        (SELECT count(*) FROM public.quiz_questions qq WHERE qq.quiz_id = q.id) AS questions_count
      FROM public.quizzes q JOIN public.courses c ON c.id = q.course_id
      WHERE (v_language='' OR c.programming_language=v_language) AND lower(q.title || ' ' || c.title) LIKE v_search
    ), selected AS (SELECT * FROM filtered ORDER BY created_at DESC, id DESC LIMIT p_page_size OFFSET v_offset)
    SELECT jsonb_build_object('total', (SELECT count(*) FROM filtered), 'items', coalesce((SELECT jsonb_agg(
      (to_jsonb(q) - 'published') || jsonb_build_object('is_active', coalesce(published, false),
        'status', CASE WHEN published THEN 'published' ELSE 'draft' END, 'pass_score', pass_percentage, 'attempts_count', 0, 'difficulty', 'medium')
    ) FROM selected q), '[]'::jsonb)) INTO v_result;

  ELSIF p_kind = 'code' THEN
    WITH filtered AS NOT MATERIALIZED (
      SELECT e.*, r.title, r.difficulty, r.status, r.revision_no, r.edit_version, r.programming_language,
        EXISTS(SELECT 1 FROM public.code_exercise_revisions d WHERE d.exercise_id = e.id AND d.status = 'draft') AS has_draft
      FROM public.code_exercises e
      JOIN public.lessons lesson ON lesson.id=e.lesson_id
      JOIN public.chapters chapter ON chapter.id=lesson.chapter_id
      JOIN public.courses course ON course.id=chapter.course_id
      LEFT JOIN LATERAL (SELECT x.* FROM public.code_exercise_revisions x WHERE x.exercise_id = e.id AND x.status IN ('draft', 'published')
        ORDER BY (x.status = 'draft') DESC, (x.id = e.published_revision_id) DESC NULLS LAST, x.revision_no DESC, x.id LIMIT 1) r ON true
      WHERE (v_language='' OR r.programming_language=v_language) AND (v_course_language='' OR course.programming_language=v_course_language) AND e.archived_at IS NULL AND lower(coalesce(r.title, '')) LIKE v_search
    ), selected AS (SELECT * FROM filtered ORDER BY updated_at DESC, id DESC LIMIT p_page_size OFFSET v_offset)
    SELECT jsonb_build_object('total', (SELECT count(*) FROM filtered), 'items', coalesce((SELECT jsonb_agg(
      to_jsonb(e) || jsonb_build_object('can_edit', v_role = 'admin' OR created_by = p_actor_id,
        'is_published', published_revision_id IS NOT NULL, 'title', coalesce(title, ''), 'difficulty', coalesce(difficulty, 'easy'),
        'status', coalesce(status, 'draft'), 'revision_no', coalesce(revision_no, 1), 'edit_version', coalesce(edit_version, 1))
    ) FROM selected e), '[]'::jsonb)) INTO v_result;

  ELSIF p_kind = 'review' THEN
    -- Paginate review targets, rather than serializing every lesson below 5 courses.
    WITH targets AS NOT MATERIALIZED (
      SELECT c.id, c.title AS sort_course, -1 AS sort_chapter, -1 AS sort_lesson,
        jsonb_build_object('course', jsonb_build_object('id', c.id, 'title', c.title, 'slug', c.slug, 'status', c.status, 'programming_language', c.programming_language)) AS item
        FROM public.courses c WHERE (v_language='' OR c.programming_language=v_language) AND lower(c.title) LIKE v_search
      UNION ALL
      SELECT ch.id, c.title, ch.order_index, -1,
        jsonb_build_object('course', jsonb_build_object('id', c.id, 'title', c.title, 'slug', c.slug, 'status', c.status, 'programming_language', c.programming_language),
          'chapter', jsonb_build_object('id', ch.id, 'title', ch.title, 'status', ch.status, 'order_index', ch.order_index))
        FROM public.chapters ch JOIN public.courses c ON c.id = ch.course_id WHERE (v_language='' OR c.programming_language=v_language) AND lower(ch.title || ' ' || c.title) LIKE v_search
      UNION ALL
      SELECT l.id, c.title, ch.order_index, l.order_index,
        jsonb_build_object('course', jsonb_build_object('id', c.id, 'title', c.title, 'slug', c.slug, 'status', c.status, 'programming_language', c.programming_language),
          'chapter', jsonb_build_object('id', ch.id, 'title', ch.title, 'status', ch.status, 'order_index', ch.order_index),
          'lesson', jsonb_build_object('id', l.id, 'title', l.title, 'status', l.status, 'version', l.version,
            'is_ai_generated', coalesce(l.is_ai_generated, false), 'order_index', l.order_index,
            'validation', (SELECT to_jsonb(v) FROM public.lesson_validation_runs v WHERE v.lesson_id = l.id ORDER BY v.created_at DESC, v.id DESC LIMIT 1)))
        FROM public.lessons l JOIN public.chapters ch ON ch.id = l.chapter_id JOIN public.courses c ON c.id = ch.course_id
        WHERE (v_language='' OR c.programming_language=v_language) AND lower(l.title || ' ' || ch.title || ' ' || c.title) LIKE v_search
          AND (v_source = 'all' OR coalesce(l.is_ai_generated, false) = (v_source = 'ai'))
    ), selected AS (SELECT * FROM targets ORDER BY sort_course, sort_chapter, sort_lesson, id LIMIT p_page_size OFFSET v_offset)
    SELECT jsonb_build_object('total', (SELECT count(*) FROM targets), 'items', coalesce((SELECT jsonb_agg(item) FROM selected), '[]'::jsonb)) INTO v_result;
    SELECT jsonb_build_object('courses', (SELECT count(*) FROM public.courses), 'chapters', (SELECT count(*) FROM public.chapters),
      'lessons', (SELECT count(*) FROM public.lessons), 'drafts', (SELECT count(*) FROM public.courses WHERE status <> 'published')
        + (SELECT count(*) FROM public.chapters WHERE status <> 'published') + (SELECT count(*) FROM public.lessons WHERE status <> 'published')) INTO v_stats;
  ELSE
    RAISE EXCEPTION 'Invalid catalog' USING ERRCODE = '22023';
  END IF;
  RETURN v_result || jsonb_build_object('page', p_page, 'page_size', p_page_size,
    'total_pages', ceil((v_result->>'total')::numeric / p_page_size), 'stats', v_stats);
END;
$$;

REVOKE ALL ON FUNCTION public.content_catalog_page_languages(text, uuid, jsonb, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.content_catalog_page_languages(text, uuid, jsonb, integer, integer) TO service_role;



REVOKE ALL ON FUNCTION private.phase2_execution_language(uuid),private.phase2_exercise_language_frozen(uuid),private.phase2_revision_used(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.phase2_execution_language(uuid),private.phase2_exercise_language_frozen(uuid),private.phase2_revision_used(uuid) TO service_role;


-- Validate the final transaction state, allowing exercise then draft updates.
CREATE OR REPLACE FUNCTION private.phase2_revision_language_consistency()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME='code_exercises' THEN target:=NEW.id;
  ELSE target:=NEW.exercise_id; END IF;
  IF EXISTS(SELECT 1 FROM public.code_exercise_revisions r JOIN public.code_exercises e ON e.id=r.exercise_id
    WHERE e.id=target AND r.programming_language IS DISTINCT FROM e.language) THEN
    RAISE EXCEPTION 'Exercise and revision languages must change atomically' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS phase2_revision_language_consistency ON public.code_exercise_revisions;
CREATE CONSTRAINT TRIGGER phase2_revision_language_consistency
AFTER INSERT OR UPDATE ON public.code_exercise_revisions DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION private.phase2_revision_language_consistency();
DROP TRIGGER IF EXISTS phase2_exercise_language_consistency ON public.code_exercises;
CREATE CONSTRAINT TRIGGER phase2_exercise_language_consistency
AFTER INSERT OR UPDATE ON public.code_exercises DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION private.phase2_revision_language_consistency();
REVOKE ALL ON FUNCTION private.phase2_revision_language_consistency() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.phase2_revision_language_consistency() TO service_role;

-- Copy one locked source snapshot. Hidden cases remain backend-only.
CREATE OR REPLACE FUNCTION public.copy_code_exercise_draft(p_actor_id uuid,p_exercise_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE e public.code_exercises%ROWTYPE; r public.code_exercise_revisions%ROWTYPE;
  actor_role text; body jsonb; cases jsonb;
BEGIN
  IF NOT pg_catalog.pg_try_advisory_xact_lock_shared(20261213,2) THEN
    RAISE EXCEPTION 'Concurrent content update' USING ERRCODE='40001'; END IF;
  PERFORM private.phase2_exercise_write_lock(p_exercise_id);
  SELECT role INTO actor_role FROM public.profiles WHERE id=p_actor_id;
  SELECT * INTO e FROM public.code_exercises WHERE id=p_exercise_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Exercise not found' USING ERRCODE='P0002'; END IF;
  IF actor_role IS NULL OR actor_role NOT IN ('admin','content_manager') OR
    (actor_role<>'admin' AND e.created_by<>p_actor_id) THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.code_exercise_revisions WHERE exercise_id=e.id
    ORDER BY (status='draft') DESC,(id=e.published_revision_id) DESC NULLS LAST,revision_no DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Revision not found' USING ERRCODE='P0002'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('input',input_text,'expected_output',expected_output,'is_public',is_public)
    ORDER BY order_index,id),'[]'::jsonb) INTO cases FROM public.code_test_cases WHERE revision_id=r.id;
  body:=to_jsonb(r)||jsonb_build_object('lesson_id',e.lesson_id,'language',r.programming_language,
    'title',left(r.title,145)||' (bản sao)','test_cases',cases);
  RETURN public.save_code_exercise_draft(p_actor_id,body,NULL,0);
END; $$;
REVOKE ALL ON FUNCTION public.copy_code_exercise_draft(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.copy_code_exercise_draft(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.list_learner_code_exercises_languages(
  p_actor_id uuid,
  p_search text DEFAULT NULL::text,
  p_course_id uuid DEFAULT NULL::uuid,
  p_chapter_id uuid DEFAULT NULL::uuid,
  p_lesson_id uuid DEFAULT NULL::uuid,
  p_difficulty text DEFAULT NULL::text,
  p_progress_status text DEFAULT NULL::text,
  p_cursor_updated_at timestamp with time zone DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL::uuid,
  p_limit integer DEFAULT 21,
  p_language text DEFAULT NULL,
  p_course_programming_language text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  title text,
  difficulty text,
  course_id uuid,
  course_slug text,
  course_title text,
  chapter_id uuid,
  chapter_title text,
  lesson_id uuid,
  lesson_title text,
  published_revision_id uuid,
  progress_status text,
  requires_resubmission boolean,
  last_saved_at timestamp with time zone,
  published_updated_at timestamp with time zone,
  language text,
  course_programming_language text
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_role text;
BEGIN
  SELECT profile.role INTO v_role
  FROM public.profiles AS profile
  WHERE profile.id = p_actor_id;

  IF v_role IS DISTINCT FROM 'learner' THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;

  IF p_difficulty IS NOT NULL
     AND p_difficulty NOT IN ('easy', 'medium', 'hard') THEN
    RAISE EXCEPTION 'Invalid difficulty' USING ERRCODE = '22023';
  END IF;

  IF p_progress_status IS NOT NULL
     AND p_progress_status NOT IN ('not_started', 'in_progress', 'completed') THEN
    RAISE EXCEPTION 'Invalid progress status' USING ERRCODE = '22023';
  END IF;

  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 51 THEN
    RAISE EXCEPTION 'Invalid page size' USING ERRCODE = '22023';
  END IF;

  IF (p_cursor_updated_at IS NULL) <> (p_cursor_id IS NULL) THEN
    RAISE EXCEPTION 'Invalid cursor' USING ERRCODE = '22023';
  END IF;

  IF p_course_id IS NOT NULL AND p_chapter_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.chapters AS chapter
       WHERE chapter.id = p_chapter_id AND chapter.course_id = p_course_id
     ) THEN
    RAISE EXCEPTION 'Chapter does not belong to course' USING ERRCODE = '22023';
  END IF;

  IF p_chapter_id IS NOT NULL AND p_lesson_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.lessons AS lesson
       WHERE lesson.id = p_lesson_id AND lesson.chapter_id = p_chapter_id
     ) THEN
    RAISE EXCEPTION 'Lesson does not belong to chapter' USING ERRCODE = '22023';
  END IF;

  IF p_course_id IS NOT NULL AND p_lesson_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.lessons AS lesson
       JOIN public.chapters AS chapter ON chapter.id = lesson.chapter_id
       WHERE lesson.id = p_lesson_id AND chapter.course_id = p_course_id
     ) THEN
    RAISE EXCEPTION 'Lesson does not belong to course' USING ERRCODE = '22023';
  END IF;

  IF p_language IS NOT NULL AND p_language NOT IN ('csharp','javascript','java') OR
     p_course_programming_language IS NOT NULL AND p_course_programming_language NOT IN ('csharp','java') THEN
    RAISE EXCEPTION 'Invalid language filter' USING ERRCODE='22023'; END IF;
  RETURN QUERY
  SELECT
    exercise.id,
    revision.title,
    revision.difficulty,
    course.id,
    course.slug::text,
    course.title::text,
    chapter.id,
    chapter.title::text,
    lesson.id,
    lesson.title::text,
    exercise.published_revision_id,
    CASE
      WHEN progress.id IS NULL THEN 'not_started'::text
      WHEN progress.completed_revision_id = exercise.published_revision_id
        THEN 'completed'::text
      ELSE 'in_progress'::text
    END,
    progress.completed_revision_id IS NOT NULL
      AND progress.completed_revision_id <> exercise.published_revision_id,
    progress.updated_at,
    revision.updated_at,revision.programming_language,course.programming_language
  FROM public.code_exercises AS exercise
  JOIN public.code_exercise_revisions AS revision
    ON revision.id = exercise.published_revision_id
   AND revision.exercise_id = exercise.id
   AND revision.status = 'published'
  JOIN public.lessons AS lesson
    ON lesson.id = exercise.lesson_id
   AND lesson.status = 'published'
  JOIN public.chapters AS chapter
    ON chapter.id = lesson.chapter_id
   AND chapter.status = 'published'
  JOIN public.courses AS course
    ON course.id = chapter.course_id
   AND course.status = 'published'
  LEFT JOIN public.code_exercise_progress AS progress
    ON progress.exercise_id = exercise.id
   AND progress.learner_id = p_actor_id
  WHERE exercise.archived_at IS NULL
    AND revision.programming_language=exercise.language AND revision.programming_language IN ('csharp','javascript')
    AND (p_language IS NULL OR revision.programming_language=p_language)
    AND (p_course_programming_language IS NULL OR course.programming_language=p_course_programming_language)
    AND (p_search IS NULL OR revision.title ILIKE ('%' || p_search || '%'))
    AND (p_course_id IS NULL OR course.id = p_course_id)
    AND (p_chapter_id IS NULL OR chapter.id = p_chapter_id)
    AND (p_lesson_id IS NULL OR lesson.id = p_lesson_id)
    AND (p_difficulty IS NULL OR revision.difficulty = p_difficulty)
    AND (
      p_progress_status IS NULL
      OR p_progress_status = CASE
        WHEN progress.id IS NULL THEN 'not_started'::text
        WHEN progress.completed_revision_id = exercise.published_revision_id
          THEN 'completed'::text
        ELSE 'in_progress'::text
      END
    )
    AND (
      p_cursor_updated_at IS NULL
      OR (revision.updated_at, exercise.id) < (p_cursor_updated_at, p_cursor_id)
    )
  ORDER BY revision.updated_at DESC, exercise.id DESC
  LIMIT p_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text) TO service_role;

COMMIT;
