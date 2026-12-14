-- Read-only metadata. No passwords, IDs, hidden test answers, code or function body output.
BEGIN READ ONLY;
SELECT current_setting('server_version') server_version,current_setting('transaction_read_only') read_only;
SELECT table_name,column_name,data_type,is_nullable,column_default
FROM information_schema.columns WHERE table_schema='public' AND
 ((table_name='courses' AND column_name='programming_language') OR
  (table_name='code_exercises' AND column_name='language') OR
  (table_name='code_exercise_revisions' AND column_name='programming_language'))
ORDER BY table_name;
SELECT conname,pg_get_constraintdef(oid) definition FROM pg_constraint
WHERE conrelid IN (to_regclass('public.courses'),to_regclass('public.code_exercises'),to_regclass('public.code_exercise_revisions'))
 AND conname IN ('courses_programming_language_check','code_exercises_language_check','code_revisions_programming_language_check');
WITH expected(signature) AS (VALUES
 ('private.phase2_language_row_guard()'),
 ('private.phase2_rpc_entry(text,uuid,uuid,integer)'),
 ('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)'))
SELECT e.signature,p.oid IS NOT NULL present,p.prosecdef,p.proconfig,md5(p.prosrc) body_hash,
 position('Java is draft-only' IN p.prosrc)>0 has_course_draft_guard,
 position('Java learner writes are unavailable' IN p.prosrc)>0 has_learner_draft_guard,
 position('Java execution and publication are unavailable' IN p.prosrc)>0 has_rpc_draft_guard,
 has_function_privilege('anon',p.oid,'EXECUTE') anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated_execute,
 has_function_privilege('service_role',p.oid,'EXECUTE') service_role_execute
FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature);
-- Before enabling Java, all functions must exist with SECURITY INVOKER and empty search_path.
-- The row/RPC guards above should be present. After enabling, they must be false.
-- Run the phase2 preflight aggregate data fingerprints before/after activation too.
COMMIT;
