-- READ ONLY. Run only AFTER an explicitly approved language migration.
-- Aggregate metadata only; no business RPC invocation or secret output.
BEGIN READ ONLY;
SELECT programming_language,status,count(*) row_count FROM public.courses GROUP BY 1,2 ORDER BY 1,2;
SELECT programming_language,status,count(*) row_count FROM public.code_exercise_revisions GROUP BY 1,2 ORDER BY 1,2;
SELECT 'revision_language_parent' check_name,count(*) violations
FROM public.code_exercise_revisions r LEFT JOIN public.code_exercises e ON e.id=r.exercise_id
LEFT JOIN public.lessons l ON l.id=e.lesson_id LEFT JOIN public.chapters ch ON ch.id=l.chapter_id
LEFT JOIN public.courses c ON c.id=ch.course_id
WHERE c.id IS NULL OR r.programming_language IS DISTINCT FROM e.language
 OR r.programming_language IS NULL OR r.programming_language NOT IN ('csharp','javascript','java')
 OR (c.programming_language='csharp' AND e.language='java')
 OR (c.programming_language='java' AND e.language<>'java')
UNION ALL
SELECT 'course_language',count(*) FROM public.courses WHERE programming_language IS NULL OR programming_language NOT IN ('csharp','java')
UNION ALL
SELECT 'java_course_not_draft',count(*) FROM public.courses WHERE programming_language='java' AND status IS DISTINCT FROM 'draft'
UNION ALL
SELECT 'java_chapter_not_draft',count(*) FROM public.chapters ch JOIN public.courses c ON c.id=ch.course_id
WHERE c.programming_language='java' AND ch.status IS DISTINCT FROM 'draft'
UNION ALL
SELECT 'java_lesson_not_draft',count(*) FROM public.lessons l JOIN public.chapters ch ON ch.id=l.chapter_id JOIN public.courses c ON c.id=ch.course_id
WHERE c.programming_language='java' AND l.status IS DISTINCT FROM 'draft'
UNION ALL
SELECT 'java_question_not_draft',count(*) FROM public.questions q JOIN public.courses c ON c.id=q.course_id
WHERE c.programming_language='java' AND q.status IS DISTINCT FROM 'draft'
UNION ALL
SELECT 'java_active_quiz',count(*) FROM public.quizzes q JOIN public.courses c ON c.id=q.course_id
WHERE c.programming_language='java' AND q.is_active IS TRUE
UNION ALL
SELECT 'java_revision_not_draft',count(*) FROM public.code_exercise_revisions WHERE programming_language='java' AND status IS DISTINCT FROM 'draft'
UNION ALL
SELECT 'java_published_pointer',count(*) FROM public.code_exercises e JOIN public.lessons l ON l.id=e.lesson_id
JOIN public.chapters ch ON ch.id=l.chapter_id JOIN public.courses c ON c.id=ch.course_id
WHERE c.programming_language='java' AND e.published_revision_id IS NOT NULL;
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) arguments,
 p.prosecdef,p.proconfig,
 coalesce(bool_or(a.grantee=0 AND a.privilege_type='EXECUTE'),false) public_execute,
 has_function_privilege('anon',p.oid,'EXECUTE') anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated_execute,
 has_function_privilege('service_role',p.oid,'EXECUTE') service_role_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
LEFT JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a ON true
WHERE (n.nspname='private' AND p.proname LIKE 'phase2_%') OR
 (n.nspname='public' AND p.proname IN ('content_catalog_page_languages','record_code_exercise_run_for_revision','copy_code_exercise_draft','list_learner_code_exercises_languages'))
GROUP BY n.nspname,p.proname,p.oid ORDER BY 1,2;
COMMIT;
-- Then rerun blocks 04–07 of phase2-programming-language-preflight.sql.
-- Data fingerprints/counts must equal the frozen baseline (excluding exactly
-- the two new metadata columns). Fingerprints are detection, not a backup.
