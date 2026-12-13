-- PRODUCTION PREFLIGHT. Run each numbered block separately in SQL Editor.
-- Read-only; no business RPC calls. Never export passwords, tokens, code,
-- hidden test answers, user IDs, individual profiles or function bodies.
-- Save CSV results privately. Disable row limits / verify CSV row counts.

-- 01. Version, required columns and current language deployment state.
BEGIN READ ONLY;
SET LOCAL statement_timeout='30s';
SELECT current_setting('server_version') server_version,
  current_setting('transaction_read_only') read_only,current_user execution_role;
WITH required(table_name,column_name) AS (VALUES
 ('courses','id'),('courses','status'),('chapters','course_id'),
 ('lessons','chapter_id'),('questions','course_id'),('questions','chapter_id'),
 ('questions','lesson_id'),('questions','submitted_for_review_at'),('questions','version'),
 ('quizzes','course_id'),('quizzes','chapter_id'),('quiz_questions','question_id'),
 ('code_exercises','lesson_id'),('code_exercises','published_revision_id'),('code_exercises','language'),
 ('code_exercise_revisions','exercise_id'),('code_exercise_revisions','edit_version'),
 ('code_test_cases','revision_id'),('code_exercise_progress','exercise_id'),
 ('code_exercise_submissions','exercise_id'),('code_exercise_submissions','revision_id'),
 ('code_submissions','exercise_id'),('code_submissions','revision_id'),
 ('discussion_posts','chapter_id'),('discussion_posts','lesson_id'))
SELECT r.*,a.attname IS NOT NULL present,
  format_type(a.atttypid,a.atttypmod) column_type,a.attnotnull not_null
FROM required r LEFT JOIN pg_namespace n ON n.nspname='public'
LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=r.table_name
LEFT JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname=r.column_name
  AND a.attnum>0 AND NOT a.attisdropped ORDER BY r.table_name,r.column_name;
SELECT c.relname table_name,a.attname,format_type(a.atttypid,a.atttypmod) column_type,
  a.attnotnull,pg_get_expr(d.adbin,d.adrelid) column_default
FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
WHERE n.nspname='public' AND c.relname IN ('courses','code_exercise_revisions')
  AND a.attname='programming_language' AND NOT a.attisdropped;
-- Expected first deployment: the preceding SELECT returns zero rows.
SELECT e.language,e.archived_at IS NOT NULL archived,
  e.published_revision_id IS NOT NULL has_published_revision,count(*) row_count
FROM public.code_exercises e GROUP BY 1,2,3 ORDER BY 1,2,3;
SELECT e.language,r.status,count(*) revision_count
FROM public.code_exercise_revisions r JOIN public.code_exercises e ON e.id=r.exercise_id
GROUP BY 1,2 ORDER BY 1,2;
SELECT 'javascript_dependencies' observation,
 (SELECT count(*) FROM public.code_exercises WHERE language='javascript') exercises,
 (SELECT count(*) FROM public.code_exercise_revisions r JOIN public.code_exercises e ON e.id=r.exercise_id WHERE e.language='javascript') revisions,
 (SELECT count(*) FROM public.code_test_cases t JOIN public.code_exercise_revisions r ON r.id=t.revision_id JOIN public.code_exercises e ON e.id=r.exercise_id WHERE e.language='javascript') test_cases,
 (SELECT count(*) FROM public.code_exercise_progress p JOIN public.code_exercises e ON e.id=p.exercise_id WHERE e.language='javascript') progress,
 (SELECT count(*) FROM public.code_exercise_submissions s JOIN public.code_exercises e ON e.id=s.exercise_id WHERE e.language='javascript') active_submissions,
 (SELECT count(*) FROM public.code_submissions s JOIN public.code_exercises e ON e.id=s.exercise_id WHERE e.language='javascript') legacy_submissions;
SELECT conname,pg_get_constraintdef(oid) definition FROM pg_constraint
WHERE conrelid='public.code_exercises'::regclass AND conname='code_exercises_language_check';
COMMIT;

-- 02. Required RPC contracts and safe fingerprints; no function source output.
BEGIN READ ONLY;
WITH expected(signature,argument_names) AS (VALUES
 ('public.save_code_exercise_draft(uuid,jsonb,uuid,integer)',ARRAY['p_actor_id','p_payload','p_exercise_id','p_expected_version']),
 ('public.publish_code_exercise_draft(uuid,uuid,uuid,integer)',ARRAY['p_actor_id','p_exercise_id','p_revision_id','p_expected_edit_version']),
 ('public.list_learner_code_exercises(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer)',ARRAY['p_actor_id','p_search','p_course_id','p_chapter_id','p_lesson_id','p_difficulty','p_progress_status','p_cursor_updated_at','p_cursor_id','p_limit']),
 ('public.save_learner_code_progress(uuid,uuid,text,integer)',ARRAY['p_actor_id','p_exercise_id','p_code','p_expected_version']),
 ('public.record_code_exercise_run(uuid,uuid)',ARRAY['p_actor_id','p_exercise_id']),
 ('public.open_code_exercise_hint(uuid,uuid,integer)',ARRAY['p_actor_id','p_exercise_id','p_level']),
 ('public.submit_code_exercise(uuid,uuid,uuid,text,integer,integer,jsonb)',ARRAY['p_actor_id','p_exercise_id','p_revision_id','p_code','p_total_cases','p_passed_cases','p_results']))
SELECT e.signature,p.oid IS NOT NULL present,l.lanname,p.proargnames,
  p.proargnames @> e.argument_names expected_argument_names_present,
  pg_get_function_result(p.oid) return_contract,p.prosecdef security_definer,
  p.proconfig,pg_get_userbyid(p.proowner) owner,p.proacl,
  md5(p.prosrc) body_hash,
  CASE WHEN p.proname='save_code_exercise_draft' THEN
    md5(replace(replace(p.prosrc,E'\r\n',E'\n'),E'\n',E'\r\n'))='708d34e99a80d777a492645e6cee1fed'
  END deployed_javascript_body_matches_crlf,
  regexp_count(p.prosrc,'(?n)^[[:blank:]]*BEGIN[[:blank:]]*\r?$') standalone_begin_lines
FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
LEFT JOIN pg_language l ON l.oid=p.prolang ORDER BY e.signature;
SELECT p.oid::regprocedure signature,pg_get_function_result(p.oid) return_contract,
  p.prosecdef,p.proconfig,p.proacl,md5(p.prosrc) body_hash
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN
 ('code_exercise_published_revision','content_catalog_page','save_lesson_content');
-- Stop if signatures/parameter names differ or a to-be-patched RPC has an
-- ambiguous BEGIN. Fingerprints do not replace review of the actual definition.
COMMIT;

-- 03. Determine two-state semantics from actual objects, not migration filenames.
BEGIN READ ONLY;
SELECT conname,pg_get_constraintdef(oid) definition FROM pg_constraint
WHERE conrelid=to_regclass('public.questions') AND contype='c';
SELECT p.oid::regprocedure signature,md5(p.prosrc) body_hash,
  position('Only publication is supported' IN p.prosrc)>0 publication_only_guard,
  p.prosecdef,p.proconfig,p.proacl
FROM pg_proc p WHERE p.oid=to_regprocedure(
 'public.transition_shared_question_with_history(uuid,uuid,text,integer,text)');
SELECT status,count(*) row_count,count(*) FILTER(WHERE submitted_for_review_at IS NOT NULL) submitted_count
FROM public.questions GROUP BY status ORDER BY status;
SELECT to_regclass('supabase_migrations.schema_migrations') migration_history_table;
-- If the history table exists, the following prints version metadata only.
SELECT x.version FROM XMLTABLE('/table/row'
 PASSING query_to_xml(CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL
   THEN 'SELECT NULL::text AS version WHERE false'
   ELSE 'SELECT version::text AS version FROM supabase_migrations.schema_migrations ORDER BY version' END,
   false,false,'') COLUMNS version text PATH 'version') x;
-- A missing version entry is not proof that manually-applied SQL is absent.
COMMIT;

-- 04. Existing triggers and prospective advisory-gate scope. No trigger args
-- or function bodies are displayed, because those can contain hardcoded secrets.
BEGIN READ ONLY;
SELECT n.nspname schema_name,c.relname table_name,t.tgname,t.tgisinternal,t.tgenabled,
 fn.nspname function_schema,p.proname function_name,
 pg_get_userbyid(p.proowner) function_owner,p.prosecdef,p.proconfig,
 md5(pg_get_triggerdef(t.oid)) trigger_hash,md5(p.prosrc) function_body_hash
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid
JOIN pg_namespace fn ON fn.oid=p.pronamespace
WHERE n.nspname IN ('public','private','auth') AND NOT t.tgisinternal
ORDER BY n.nspname,c.relname,t.tgname;
WITH RECURSIVE related(oid) AS (
 SELECT to_regclass('public.courses')::oid UNION
 SELECT fk.conrelid FROM pg_constraint fk JOIN related r ON fk.confrelid=r.oid WHERE fk.contype='f')
SELECT n.nspname schema_name,c.relname table_name,c.relrowsecurity,c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p')
 AND (c.oid IN (SELECT oid FROM related) OR EXISTS (
 SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='course_id'
 AND a.atttypid='uuid'::regtype AND NOT a.attisdropped)) ORDER BY 1,2;
SELECT n.nspname,c.relname,t.tgname FROM pg_trigger t
JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE t.tgname LIKE 'phase2_%' ORDER BY 1,2,3;
COMMIT;

-- 05. ACL, RLS and default grants. These are SQL-role checks, not JWT tests.
BEGIN READ ONLY;
SELECT n.nspname schema_name,c.relname table_name,r.rolname role_name,
 c.relrowsecurity,c.relforcerowsecurity,r.rolbypassrls,
 has_schema_privilege(r.oid,n.oid,'USAGE') schema_usage,
 has_table_privilege(r.oid,c.oid,'SELECT') can_select,
 has_table_privilege(r.oid,c.oid,'INSERT') can_insert,
 has_table_privilege(r.oid,c.oid,'UPDATE') can_update,
 has_table_privilege(r.oid,c.oid,'DELETE') can_delete
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN pg_roles r WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p')
 AND r.rolname IN ('anon','authenticated','service_role') ORDER BY 1,2,3;
SELECT n.nspname,c.relname,a.attname,r.rolname,
 has_column_privilege(r.oid,c.oid,a.attnum,'SELECT') column_select
FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN pg_roles r
WHERE n.nspname='public' AND r.rolname IN ('anon','authenticated','service_role')
 AND ((c.relname='code_exercise_revisions' AND a.attname='solution_code')
 OR (c.relname='code_test_cases' AND a.attname IN ('input_text','expected_output')))
 AND NOT a.attisdropped ORDER BY 1,2,3,4;
SELECT p.oid::regprocedure signature,
 CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END grantee,
 a.privilege_type,a.is_grantable FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
WHERE n.nspname='public' AND p.proname IN
 ('save_code_exercise_draft','publish_code_exercise_draft','list_learner_code_exercises',
  'save_learner_code_progress','record_code_exercise_run','open_code_exercise_hint',
  'submit_code_exercise','code_exercise_published_revision','content_catalog_page','save_lesson_content')
ORDER BY 1,2;
SELECT coalesce(n.nspname,'<global>') schema_name,pg_get_userbyid(d.defaclrole) owner,
 d.defaclobjtype,d.defaclacl FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
WHERE d.defaclnamespace=0 OR n.nspname IN ('public','private') ORDER BY 1,2,3;
SELECT schemaname,tablename,policyname,roles,cmd,permissive,
 md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) policy_hash
FROM pg_policies WHERE schemaname IN ('public','private') ORDER BY 1,2,3;
COMMIT;

-- 06. Current placement integrity, aggregate counts only. Run after 01 confirms
-- required tables/columns. Historical observations are deliberately separate.
BEGIN READ ONLY;
SELECT 'revision_parent_chain' check_name,count(*) violations
FROM public.code_exercise_revisions r LEFT JOIN public.code_exercises e ON e.id=r.exercise_id
LEFT JOIN public.lessons l ON l.id=e.lesson_id LEFT JOIN public.chapters ch ON ch.id=l.chapter_id
LEFT JOIN public.courses c ON c.id=ch.course_id WHERE c.id IS NULL
UNION ALL
SELECT 'question_chapter_course',count(*) FROM public.questions q
LEFT JOIN public.chapters ch ON ch.id=q.chapter_id
WHERE q.chapter_id IS NOT NULL AND ch.course_id IS DISTINCT FROM q.course_id
UNION ALL
SELECT 'question_lesson_chapter',count(*) FROM public.questions q
LEFT JOIN public.lessons l ON l.id=q.lesson_id
WHERE q.lesson_id IS NOT NULL AND l.chapter_id IS DISTINCT FROM q.chapter_id
UNION ALL
SELECT 'quiz_chapter_course',count(*) FROM public.quizzes q
LEFT JOIN public.chapters ch ON ch.id=q.chapter_id
WHERE q.chapter_id IS NOT NULL AND ch.course_id IS DISTINCT FROM q.course_id
UNION ALL
SELECT 'quiz_question_course',count(*) FROM public.quiz_questions link
JOIN public.quizzes quiz ON quiz.id=link.quiz_id JOIN public.questions q ON q.id=link.question_id
WHERE quiz.course_id IS DISTINCT FROM q.course_id
UNION ALL
SELECT 'discussion_lesson_chapter',count(*) FROM public.discussion_posts p
LEFT JOIN public.lessons l ON l.id=p.lesson_id
WHERE p.lesson_id IS NOT NULL AND l.chapter_id IS DISTINCT FROM p.chapter_id
UNION ALL
SELECT 'legacy_submission_revision_exercise',count(*) FROM public.code_submissions s
LEFT JOIN public.code_exercise_revisions r ON r.id=s.revision_id
WHERE r.exercise_id IS DISTINCT FROM s.exercise_id
UNION ALL
SELECT 'active_submission_revision_exercise',count(*) FROM public.code_exercise_submissions s
LEFT JOIN public.code_exercise_revisions r ON r.id=s.revision_id
WHERE r.exercise_id IS DISTINCT FROM s.exercise_id
UNION ALL
SELECT 'published_revision_pointer',count(*) FROM public.code_exercises e
LEFT JOIN public.code_exercise_revisions r ON r.id=e.published_revision_id
WHERE e.published_revision_id IS NOT NULL AND
 (r.exercise_id IS DISTINCT FROM e.id OR r.status IS DISTINCT FROM 'published')
UNION ALL
SELECT 'progress_last_seen_exercise',count(*) FROM public.code_exercise_progress p
LEFT JOIN public.code_exercise_revisions r ON r.id=p.last_seen_revision_id
WHERE p.last_seen_revision_id IS NOT NULL AND r.exercise_id IS DISTINCT FROM p.exercise_id
UNION ALL
SELECT 'progress_completed_exercise',count(*) FROM public.code_exercise_progress p
LEFT JOIN public.code_exercise_revisions r ON r.id=p.completed_revision_id
WHERE p.completed_revision_id IS NOT NULL AND r.exercise_id IS DISTINCT FROM p.exercise_id;
SELECT 'quick_cross_course_details_observation' observation,count(*) row_count
FROM public.practice_attempt_details d JOIN public.practice_attempts a ON a.id=d.attempt_id
WHERE a.mode='quick' AND a.course_id IS NOT NULL AND d.course_id IS DISTINCT FROM a.course_id;
SELECT 'quick_global_attempts_observation' observation,count(*) row_count
FROM public.practice_attempts WHERE mode='quick' AND course_id IS NULL;
-- Known orphan users are observations, never a cleanup instruction. auth.users
-- is not queried or exported. This counts missing public profiles only.
SELECT 'quiz_attempt_missing_profile_observation' observation,count(*) row_count
FROM public.quiz_attempts a LEFT JOIN public.profiles p ON p.id=a.user_id WHERE p.id IS NULL;
COMMIT;

-- 07. Before/after aggregate fingerprints. NOT a recoverable backup.
-- Hash application rows internally; return no row-level data, code or answers.
-- Pause application writes. If two-state is needed, run and validate that
-- separately, then capture a fresh baseline BEFORE the language migration.
BEGIN READ ONLY;
SET LOCAL statement_timeout='60s';
WITH relations AS (
 SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p'))
SELECT r.nspname schema_name,r.relname table_name,x.row_count,x.data_hash
FROM relations r CROSS JOIN LATERAL XMLTABLE('/table/row'
 PASSING query_to_xml(format(
 'SELECT count(*) row_count,md5(coalesce(string_agg(md5(%s::text),'''' ORDER BY md5(%s::text)),'''')) data_hash FROM %I.%I t',
 CASE WHEN r.nspname='public' AND r.relname IN ('courses','code_exercise_revisions')
 THEN '(to_jsonb(t)-''programming_language'')' ELSE 'to_jsonb(t)' END,
 CASE WHEN r.nspname='public' AND r.relname IN ('courses','code_exercise_revisions')
 THEN '(to_jsonb(t)-''programming_language'')' ELSE 'to_jsonb(t)' END,
 r.nspname,r.relname),false,false,'')
 COLUMNS row_count bigint PATH 'row_count',data_hash text PATH 'data_hash') x ORDER BY 1,2;
-- Cross-check the XML layout; this must return n=1.
SELECT x.n FROM XMLTABLE('/table/row' PASSING query_to_xml('SELECT count(*) AS n FROM (VALUES(1)) t(n)',false,false,'') COLUMNS n bigint PATH 'n') x;
COMMIT;
