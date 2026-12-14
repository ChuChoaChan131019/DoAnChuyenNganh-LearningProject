import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let db: PGlite;
const ids = {
  learner: '00000000-0000-4000-8000-000000000001',
  second: '00000000-0000-4000-8000-000000000002',
  course: '00000000-0000-4000-8000-000000000003',
  chapter: '00000000-0000-4000-8000-000000000004',
  lesson: '00000000-0000-4000-8000-000000000005',
  quiz: '00000000-0000-4000-8000-000000000006',
  code: '00000000-0000-4000-8000-000000000007',
  revision: '00000000-0000-4000-8000-000000000008',
  oldRevision: '00000000-0000-4000-8000-000000000009',
};

describe('admin learning statistics SQL', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table public.profiles(id uuid primary key, role text, disabled_at timestamptz);
      create table public.courses(id uuid primary key, title text, slug text, status text);
      create table public.chapters(id uuid primary key, course_id uuid, status text);
      create table public.lessons(id uuid primary key, chapter_id uuid, status text, counts_toward_progress boolean);
      create table public.quizzes(id uuid primary key, title text, course_id uuid, chapter_id uuid, is_active boolean, counts_toward_progress boolean);
      create table public.code_exercises(id uuid primary key, lesson_id uuid, published_revision_id uuid, archived_at timestamptz);
      create table public.learner_lesson_progress(learner_id uuid, lesson_id uuid, last_opened_at timestamptz, completed_at timestamptz);
      create table public.quiz_attempts(id uuid primary key, quiz_id uuid, user_id uuid, started_at timestamptz, completed_at timestamptz, is_passed boolean, score_percentage numeric);
      create table public.code_exercise_progress(learner_id uuid, exercise_id uuid, completed_revision_id uuid, updated_at timestamptz);
    `);
    await db.exec(readFileSync(new URL('../../../../database/migrations/20261214170000_admin_learning_statistics.sql', import.meta.url), 'utf8'));
    await db.query(`insert into public.profiles values ($1,'learner',null),($2,'learner',null)`, [ids.learner, ids.second]);
    await db.query(`insert into public.courses values ($1,'Python','python','published')`, [ids.course]);
    await db.query(`insert into public.chapters values ($1,$2,'published')`, [ids.chapter, ids.course]);
    await db.query(`insert into public.lessons values ($1,$2,'published',true)`, [ids.lesson, ids.chapter]);
    await db.query(`insert into public.quizzes values ($1,'Tổng hai số',$2,$3,true,true)`, [ids.quiz, ids.course, ids.chapter]);
    await db.query(`insert into public.code_exercises values ($1,$2,$3,null)`, [ids.code, ids.lesson, ids.revision]);
    await db.query(`insert into public.learner_lesson_progress values ($1,$2,now(),now()),($3,$2,now(),null)`, [ids.learner, ids.lesson, ids.second]);
    await db.query(`insert into public.quiz_attempts values (gen_random_uuid(),$1,$2,now()-interval '1 hour',now()-interval '1 hour',false,40),(gen_random_uuid(),$1,$2,now(),now(),true,90)`, [ids.quiz, ids.learner]);
    await db.query(`insert into public.code_exercise_progress values ($1,$2,$3,now()),($4,$2,$5,now())`, [ids.learner, ids.code, ids.revision, ids.second, ids.oldRevision]);
  });
  afterAll(async () => { await db?.close(); });

  it('counts learners, current revisions and the latest submitted quiz attempt', async () => {
    const { rows } = await db.query<{ admin_learning_statistics: any }>('select public.admin_learning_statistics(7)');
    const result = rows[0].admin_learning_statistics;
    expect(result.overview).toMatchObject({ total_learners: 2, active_learners: 2, started_learners: 2, completed_learners: 1 });
    expect(result.activity).toHaveLength(7);
    expect(result.activity[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.courses[0]).toMatchObject({ total_units: 3, started: 2, completed: 1, completion_rate: 50 });
    expect(result.quizzes[0]).toMatchObject({ participants: 1, passed: 1, pass_rate: 100, average_score: 90 });
  });

  it('rejects invalid period and denies authenticated users direct RPC access', async () => {
    await expect(db.query('select public.admin_learning_statistics(8)')).rejects.toThrow('Invalid statistics period');
    await db.exec('set role authenticated');
    try {
      await expect(db.query('select public.admin_learning_statistics(7)')).rejects.toThrow('permission denied');
    } finally { await db.exec('reset role'); }
  });
});
