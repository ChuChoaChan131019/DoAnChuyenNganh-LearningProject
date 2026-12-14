-- Enable Java learning only after Java 21 Runner image/application are ready.
-- Requires the reviewed phase2 migration and deployed JavaScript schema.
-- No data changes, no constraint relaxation on language/history, no ACL changes.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $enable_java$
DECLARE item record; routine record; source text; definition text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
('private.phase2_language_row_guard()',$java_old_0$    IF NEW.language='java' AND NEW.published_revision_id IS NOT NULL THEN
      RAISE EXCEPTION 'Java is draft-only' USING ERRCODE='23514';
    END IF;$java_old_0$,$java_new_0$$java_new_0$),
('private.phase2_language_row_guard()',$java_old_1$    IF language_value = 'java' THEN
      RAISE EXCEPTION
        'Java learner writes are unavailable in phase 2'
        USING ERRCODE = '23514';
    END IF;$java_old_1$,$java_new_1$$java_new_1$),
('private.phase2_language_row_guard()',$java_old_2$  IF language_value='java' THEN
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
$java_old_2$,$java_new_2$$java_new_2$),
('private.phase2_rpc_entry(text,uuid,uuid,integer)',$java_old_3$  IF private.phase2_execution_language(p_exercise_id)='java' THEN
    RAISE EXCEPTION 'Java execution and publication are unavailable in phase 2' USING ERRCODE='22023';
  END IF;$java_old_3$,$java_new_3$$java_new_3$),
('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)',$java_old_4$revision.programming_language IN ('csharp','javascript')$java_old_4$,$java_new_4$revision.programming_language IN ('csharp','javascript','java')$java_new_4$)
  ) AS patches(signature,old_text,new_text) LOOP
    -- Match SQL files checked out with either LF or Windows CRLF line endings.
    item.old_text:=replace(item.old_text,E'\r\n',E'\n');
    item.new_text:=replace(item.new_text,E'\r\n',E'\n');
    SELECT p.oid,p.prosrc,l.lanname,p.prosecdef INTO routine
      FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid=p.prolang
      WHERE p.oid=pg_catalog.to_regprocedure(item.signature);
    IF NOT FOUND OR routine.lanname<>'plpgsql' OR routine.prosecdef THEN
      RAISE EXCEPTION 'Expected invoker phase2 function missing: %',item.signature;
    END IF;
    source:=replace(routine.prosrc,E'\r\n',E'\n');
    -- Python may have been enabled before Java in an existing project. Its
    -- learner list may already contain Java or may need Java inserted after Python.
    IF item.signature='public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)'
      AND position(item.old_text IN source)=0 THEN
      IF array_length(string_to_array(source,$python_only$revision.programming_language IN ('csharp','javascript','python')$python_only$),1)=2 THEN
        item.old_text:=$python_only$revision.programming_language IN ('csharp','javascript','python')$python_only$;
        item.new_text:=$python_list$revision.programming_language IN ('csharp','javascript','java','python')$python_list$;
      ELSIF array_length(string_to_array(source,$java_list$revision.programming_language IN ('csharp','javascript','java')$java_list$),1)=2
        OR array_length(string_to_array(source,$python_java_list$revision.programming_language IN ('csharp','javascript','java','python')$python_java_list$),1)=2 THEN
        CONTINUE;
      END IF;
    END IF;
    IF position(item.old_text IN source)=0 OR
      array_length(string_to_array(source,item.old_text),1)<>2 THEN
      RAISE EXCEPTION 'Unexpected phase2 definition; inspect before enabling Java: %',item.signature;
    END IF;
    definition:=pg_get_functiondef(routine.oid);
    IF array_length(string_to_array(definition,routine.prosrc),1)<>2 THEN
      RAISE EXCEPTION 'Cannot preserve function metadata: %',item.signature;
    END IF;
    EXECUTE replace(definition,routine.prosrc,replace(source,item.old_text,item.new_text));
  END LOOP;
END;
$enable_java$;
COMMIT;
