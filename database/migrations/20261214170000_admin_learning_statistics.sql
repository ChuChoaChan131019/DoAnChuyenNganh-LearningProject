begin;

create index if not exists learner_lesson_progress_opened_idx
  on public.learner_lesson_progress (last_opened_at, learner_id);
create index if not exists quiz_attempts_started_user_idx
  on public.quiz_attempts (started_at, user_id);
create index if not exists quiz_attempts_completed_quiz_user_idx
  on public.quiz_attempts (quiz_id, user_id, completed_at desc)
  where completed_at is not null;
create index if not exists code_exercise_progress_updated_learner_idx
  on public.code_exercise_progress (updated_at, learner_id);

create or replace function public.admin_learning_statistics(p_days integer default 30)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  result jsonb;
begin
  if p_days not in (7, 30, 90) or p_days is null then
    raise exception 'Invalid statistics period' using errcode = '22023';
  end if;

  with bounds as (
    select ((now() at time zone 'Asia/Ho_Chi_Minh')::date - (p_days - 1)) as first_day,
           (now() at time zone 'Asia/Ho_Chi_Minh')::date as last_day
  ), learners as (
    select id, disabled_at from public.profiles where role = 'learner'
  ), published_courses as (
    select id, title, slug from public.courses where status = 'published'
  ), published_chapters as (
    select ch.id, ch.course_id from public.chapters ch
    join published_courses c on c.id = ch.course_id where ch.status = 'published'
  ), published_lessons as (
    select l.id, ch.course_id, l.counts_toward_progress
    from public.lessons l join published_chapters ch on ch.id = l.chapter_id
    where l.status = 'published'
  ), published_quizzes as (
    select q.id, q.title, q.course_id, q.counts_toward_progress
    from public.quizzes q join published_courses c on c.id = q.course_id
    left join published_chapters ch on ch.id = q.chapter_id and ch.course_id = q.course_id
    where q.is_active = true and (q.chapter_id is null or ch.id is not null)
  ), published_code as (
    select e.id, l.course_id, e.published_revision_id
    from public.code_exercises e join published_lessons l on l.id = e.lesson_id
    where e.published_revision_id is not null and e.archived_at is null
  ), activity as (
    select lp.learner_id, lp.last_opened_at as at from public.learner_lesson_progress lp
      join learners u on u.id = lp.learner_id and u.disabled_at is null
    union all
    select qa.user_id, qa.started_at from public.quiz_attempts qa
      join learners u on u.id = qa.user_id and u.disabled_at is null
    union all
    select cp.learner_id, cp.updated_at from public.code_exercise_progress cp
      join learners u on u.id = cp.learner_id and u.disabled_at is null
  ), daily as (
    select (a.at at time zone 'Asia/Ho_Chi_Minh')::date as day,
           count(distinct a.learner_id) as learners
    from activity a, bounds b
    where a.at >= (b.first_day::timestamp at time zone 'Asia/Ho_Chi_Minh')
      and a.at < ((b.last_day + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
    group by 1
  ), latest_quiz as (
    select distinct on (qa.quiz_id, qa.user_id)
      qa.quiz_id, qa.user_id, qa.is_passed, qa.score_percentage
    from public.quiz_attempts qa
    join learners u on u.id = qa.user_id
    join published_quizzes q on q.id = qa.quiz_id
    cross join bounds b
    where qa.completed_at >= (b.first_day::timestamp at time zone 'Asia/Ho_Chi_Minh')
      and qa.completed_at < ((b.last_day + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
    order by qa.quiz_id, qa.user_id, qa.completed_at desc, qa.id desc
  ), quiz_stats as (
    select q.id, q.title, q.course_id, c.title as course_title,
      count(lq.quiz_id) as participants,
      count(lq.quiz_id) filter (where lq.is_passed) as passed,
      round(avg(lq.score_percentage), 1) as average_score
    from published_quizzes q join published_courses c on c.id = q.course_id
    left join latest_quiz lq on lq.quiz_id = q.id
    group by q.id, q.title, q.course_id, c.title
  ), units as (
    select 'lesson'::text as kind, id, course_id from published_lessons where counts_toward_progress
    union all select 'quiz', id, course_id from published_quizzes where counts_toward_progress
    union all select 'code', id, course_id from published_code
  ), started as (
    select distinct l.course_id, lp.learner_id from public.learner_lesson_progress lp
      join published_lessons l on l.id = lp.lesson_id join learners u on u.id = lp.learner_id
    union
    select distinct q.course_id, qa.user_id from public.quiz_attempts qa
      join published_quizzes q on q.id = qa.quiz_id join learners u on u.id = qa.user_id
    union
    select distinct e.course_id, cp.learner_id from public.code_exercise_progress cp
      join published_code e on e.id = cp.exercise_id join learners u on u.id = cp.learner_id
  ), completed as (
    select distinct l.course_id, lp.learner_id, 'lesson'::text as kind, l.id
    from public.learner_lesson_progress lp join published_lessons l on l.id = lp.lesson_id
    join learners u on u.id = lp.learner_id where lp.completed_at is not null
    union
    select distinct q.course_id, qa.user_id, 'quiz', q.id
    from public.quiz_attempts qa join published_quizzes q on q.id = qa.quiz_id
    join learners u on u.id = qa.user_id where qa.completed_at is not null and qa.is_passed
    union
    select distinct e.course_id, cp.learner_id, 'code', e.id
    from public.code_exercise_progress cp join published_code e on e.id = cp.exercise_id
    join learners u on u.id = cp.learner_id
    where cp.completed_revision_id = e.published_revision_id
  ), course_units as (
    select course_id, count(*) as total from units group by course_id
  ), course_progress as (
    select s.course_id, s.learner_id,
      count(u.id) filter (where done.id is not null) as completed_units
    from started s left join units u on u.course_id = s.course_id
    left join completed done on done.course_id = s.course_id and done.learner_id = s.learner_id
      and done.kind = u.kind and done.id = u.id
    group by s.course_id, s.learner_id
  ), course_stats as (
    select c.id, c.title, c.slug, coalesce(cu.total, 0) as total_units,
      count(cp.learner_id) as started,
      count(cp.learner_id) filter (where cu.total > 0 and cp.completed_units = cu.total) as completed
    from published_courses c left join course_units cu on cu.course_id = c.id
    left join course_progress cp on cp.course_id = c.id
    group by c.id, c.title, c.slug, cu.total
  )
  select jsonb_build_object(
    'days', p_days, 'generated_at', now(),
    'overview', jsonb_build_object(
      'total_learners', (select count(*) from learners),
      'active_accounts', (select count(*) from learners where disabled_at is null),
      'disabled_accounts', (select count(*) from learners where disabled_at is not null),
      'active_learners', (select count(distinct a.learner_id) from activity a, bounds b
        where a.at >= (b.first_day::timestamp at time zone 'Asia/Ho_Chi_Minh')
          and a.at < ((b.last_day + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')),
      'started_learners', (select count(distinct learner_id) from started),
      'completed_learners', (select count(distinct cp.learner_id) from course_progress cp
        join course_units cu on cu.course_id = cp.course_id
        where cu.total > 0 and cp.completed_units = cu.total)
    ),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('date', to_char(d.day::date, 'YYYY-MM-DD'),
      'learners', coalesce(a.learners, 0)) order by d.day), '[]'::jsonb)
      from bounds b cross join lateral generate_series(b.first_day, b.last_day, interval '1 day') d(day)
      left join daily a on a.day = d.day::date),
    'courses', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'slug', slug,
      'total_units', total_units, 'started', started, 'completed', completed,
      'completion_rate', case when started = 0 then 0 else round(completed * 100.0 / started, 1) end)
      order by started desc, title), '[]'::jsonb) from course_stats),
    'quizzes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title,
      'course_id', course_id, 'course_title', course_title, 'participants', participants,
      'passed', passed, 'pass_rate', case when participants = 0 then 0 else round(passed * 100.0 / participants, 1) end,
      'average_score', coalesce(average_score, 0)) order by participants desc, title), '[]'::jsonb)
      from quiz_stats)
  ) into result;
  return result;
end;
$$;

revoke all on function public.admin_learning_statistics(integer) from public, anon, authenticated;
grant execute on function public.admin_learning_statistics(integer) to service_role;
notify pgrst, 'reload schema';
commit;
