import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const migration = readFileSync(
  new URL(
    '../../../../database/migrations/20261211090000_two_state_question_publication.sql',
    import.meta.url,
  ),
  'utf8',
);

const actor = '00000000-0000-4000-8000-000000000001';
const questionId = '00000000-0000-4000-8000-000000000002';

describe('two-state question publication migration', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text NOT NULL);
      CREATE TABLE public.questions (
        id uuid PRIMARY KEY, course_id uuid, chapter_id uuid, lesson_id uuid,
        question_type text, difficulty text, content text, explanation text,
        status text NOT NULL, generated_for_user_id uuid, deleted_at timestamptz,
        submitted_for_review_at timestamptz, version integer NOT NULL DEFAULT 1,
        reviewed_by uuid, reviewed_at timestamptz, updated_by uuid, updated_at timestamptz,
        CONSTRAINT questions_status_check CHECK (status IN ('draft', 'approved', 'rejected'))
      );
      CREATE TABLE public.question_options (
        question_id uuid NOT NULL, option_text text, is_correct boolean, order_index integer
      );
      CREATE TABLE public.question_history (
        question_id uuid, version integer, action text, from_status text, to_status text,
        actor_id uuid, reason text, snapshot jsonb
      );
      INSERT INTO public.profiles VALUES ('${actor}', 'content_manager');
      INSERT INTO public.questions
        (id, content, status, submitted_for_review_at)
      VALUES ('${questionId}', 'Old rejected question', 'rejected', now());
    `);
    await db.exec(migration);
  }, 30_000);

  afterAll(async () => {
    await db?.close();
  });

  it('converts rejected and pending questions into drafts', async () => {
    const result = await db.query<{ status: string; submitted_for_review_at: string | null }>(
      'SELECT status, submitted_for_review_at FROM public.questions WHERE id = $1',
      [questionId],
    );
    expect(result.rows).toEqual([{ status: 'draft', submitted_for_review_at: null }]);
  });

  it('rejects a third status and the old review actions', async () => {
    await expect(db.exec("UPDATE public.questions SET status = 'rejected'")).rejects.toMatchObject({ code: '23514' });
    await expect(
      db.query('SELECT * FROM public.transition_shared_question_with_history($1::uuid, $2::uuid, $3)', [actor, questionId, 'reject']),
    ).rejects.toMatchObject({ code: '22023' });
    await expect(
      db.query('SELECT * FROM public.transition_shared_question_with_history($1::uuid, $2::uuid, $3)', [actor, questionId, 'submit']),
    ).rejects.toMatchObject({ code: '22023' });
  });

  it('publishes a draft and records its history', async () => {
    const result = await db.query<{ status: string; version: number }>(
      'SELECT * FROM public.transition_shared_question_with_history($1::uuid, $2::uuid, $3)',
      [actor, questionId, 'approve'],
    );
    expect(result.rows).toEqual([{ id: questionId, version: 2, status: 'approved' }]);
    const history = await db.query<{ action: string; from_status: string; to_status: string }>(
      'SELECT action, from_status, to_status FROM public.question_history',
    );
    expect(history.rows).toEqual([{ action: 'approved', from_status: 'draft', to_status: 'approved' }]);
  });
});
