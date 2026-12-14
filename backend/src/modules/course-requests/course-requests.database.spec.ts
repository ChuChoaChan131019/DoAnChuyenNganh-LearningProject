import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const learner = '00000000-0000-4000-8000-000000000001';
const voter = '00000000-0000-4000-8000-000000000002';
const admin = '00000000-0000-4000-8000-000000000003';
let db: PGlite;
let requestId: string;

describe('course request database migration', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.profiles (
        id uuid PRIMARY KEY, role text NOT NULL, disabled_at timestamptz
      );
      CREATE TABLE public.user_notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient_id uuid NOT NULL,
        event_type text NOT NULL CONSTRAINT user_notifications_event_type_check
          CHECK (event_type IN ('discussion_reply','discussion_moderation','report_resolved','authoring_change','content_published','discussion_report')),
        target_type text NOT NULL CONSTRAINT user_notifications_target_type_check
          CHECK (target_type IN ('post','comment','report','lesson','question','quiz','code_exercise','course')),
        target_id uuid NOT NULL, title text NOT NULL, body text NOT NULL, href text NOT NULL,
        actor_id uuid, event_key text UNIQUE NOT NULL, metadata jsonb NOT NULL, created_at timestamptz NOT NULL
      );
      CREATE FUNCTION public.create_user_notification(
        p_recipient uuid, p_event_type text, p_target_type text, p_target_id uuid,
        p_title text, p_body text, p_href text, p_actor uuid, p_event_key text,
        p_metadata jsonb DEFAULT '{}'::jsonb, p_created_at timestamptz DEFAULT now()
      ) RETURNS void LANGUAGE sql AS $$
        INSERT INTO public.user_notifications(recipient_id,event_type,target_type,target_id,title,body,href,actor_id,event_key,metadata,created_at)
        SELECT p_recipient,p_event_type,p_target_type,p_target_id,p_title,p_body,p_href,p_actor,p_event_key,p_metadata,p_created_at
        WHERE p_recipient <> p_actor ON CONFLICT(event_key) DO NOTHING
      $$;
    `);
    await db.exec(readFileSync(new URL('../../../../database/migrations/20261214160000_course_requests.sql', import.meta.url), 'utf8'));
    await db.query('INSERT INTO public.profiles(id,role) VALUES ($1,\'learner\'),($2,\'learner\'),($3,\'admin\')', [learner, voter, admin]);
    const created = await db.query<{ id: string }>(
      'INSERT INTO public.course_requests(author_id,title,description) VALUES ($1,$2,$3) RETURNING id',
      [learner, 'Python nâng cao', 'Học cách viết chương trình Python hoàn chỉnh'],
    );
    requestId = created.rows[0].id;
  });

  afterAll(async () => { await db?.close(); });

  it('notifies admins on a new request', async () => {
    const result = await db.query<{ recipient_id: string; href: string }>(
      "SELECT recipient_id,href FROM public.user_notifications WHERE event_type='course_request_created'",
    );
    expect(result.rows).toEqual([{ recipient_id: admin, href: `/admin/course-requests/${requestId}` }]);
  });

  it('keeps votes idempotent and rejects self votes', async () => {
    const cast = async (active: boolean) => db.query<{ vote_count: number; voted: boolean }>(
      'SELECT * FROM public.set_course_request_vote($1,$2,$3)', [requestId, voter, active],
    );
    expect((await cast(true)).rows[0]).toEqual({ vote_count: 1, voted: true });
    expect((await cast(true)).rows[0]).toEqual({ vote_count: 1, voted: true });
    expect((await cast(false)).rows[0]).toEqual({ vote_count: 0, voted: false });
    await expect(db.query('SELECT * FROM public.set_course_request_vote($1,$2,true)', [requestId, learner])).rejects.toThrow('Cannot vote for own request');
  });

  it('notifies the author on another user comment and rejects comments after completion', async () => {
    await db.query('INSERT INTO public.course_request_comments(request_id,author_id,content) VALUES ($1,$2,$3)', [requestId, admin, 'Tôi sẽ xem đề xuất này.']);
    const result = await db.query<{ recipient_id: string; href: string }>(
      "SELECT recipient_id,href FROM public.user_notifications WHERE event_type='course_request_comment'",
    );
    expect(result.rows).toEqual([{ recipient_id: learner, href: `/learner/course-requests/${requestId}` }]);
    await db.query("UPDATE public.course_requests SET status='completed' WHERE id=$1", [requestId]);
    await expect(db.query('INSERT INTO public.course_request_comments(request_id,author_id,content) VALUES ($1,$2,$3)', [requestId, voter, 'Tôi cũng quan tâm.'])).rejects.toThrow('does not accept comments');
  });
});
