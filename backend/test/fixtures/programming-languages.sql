-- Synthetic data only, used exclusively by the isolated PostgreSQL test script.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA private;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,role text NOT NULL);
INSERT INTO public.profiles VALUES
 ('00000000-0000-4000-8000-000000000001','content_manager'),
 ('00000000-0000-4000-8000-000000000002','learner'),
 ('00000000-0000-4000-8000-000000000003','admin');
CREATE TABLE public.courses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title text NOT NULL,slug text UNIQUE NOT NULL,
 description text,level text DEFAULT 'beginner',thumbnail_url text,status text DEFAULT 'draft',
 created_by uuid REFERENCES public.profiles(id),created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.chapters (
 id uuid PRIMARY KEY,course_id uuid REFERENCES public.courses(id),title text,description text,
 order_index integer DEFAULT 1,status text DEFAULT 'draft',created_at timestamptz DEFAULT now()
);
CREATE TABLE public.lessons (
 id uuid PRIMARY KEY,chapter_id uuid REFERENCES public.chapters(id),title text,content text,code_example text,
 estimated_duration_minutes integer DEFAULT 15,is_required boolean DEFAULT true,counts_toward_progress boolean DEFAULT true,
 status text DEFAULT 'draft',order_index integer DEFAULT 1,is_ai_generated boolean DEFAULT false,
 created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),version integer DEFAULT 1,
 created_by uuid REFERENCES public.profiles(id),updated_by uuid REFERENCES public.profiles(id)
);
CREATE TABLE public.materials(id uuid PRIMARY KEY,lesson_id uuid REFERENCES public.lessons(id));
CREATE TABLE public.discussion_posts(id uuid PRIMARY KEY,chapter_id uuid REFERENCES public.chapters(id),lesson_id uuid REFERENCES public.lessons(id));
CREATE TABLE public.questions (
 id uuid PRIMARY KEY,course_id uuid REFERENCES public.courses(id),chapter_id uuid REFERENCES public.chapters(id),
 lesson_id uuid REFERENCES public.lessons(id),content text,question_type text DEFAULT 'single_choice',difficulty text DEFAULT 'easy',
 explanation text,status text DEFAULT 'draft',is_ai_generated boolean DEFAULT false,generated_for_user_id uuid,
 deleted_at timestamptz,created_at timestamptz DEFAULT now(),
 version integer NOT NULL DEFAULT 1, submitted_for_review_at timestamptz,
 reviewed_by uuid,reviewed_at timestamptz,updated_by uuid,updated_at timestamptz DEFAULT now(),
 CONSTRAINT questions_status_check CHECK(status IN ('draft','approved','rejected'))
);
CREATE TABLE public.question_options (
 id uuid PRIMARY KEY,question_id uuid REFERENCES public.questions(id),option_text text,is_correct boolean,order_index integer
);
CREATE TABLE public.quizzes (
 id uuid PRIMARY KEY,course_id uuid REFERENCES public.courses(id),chapter_id uuid REFERENCES public.chapters(id),
 title text,description text,is_active boolean DEFAULT false,quiz_type text DEFAULT 'exam',duration_minutes integer DEFAULT 15,
 pass_percentage numeric DEFAULT 50,shuffle_questions boolean DEFAULT true,shuffle_options boolean DEFAULT true,
 is_required boolean DEFAULT true,counts_toward_progress boolean DEFAULT true,created_at timestamptz DEFAULT now()
);
CREATE TABLE public.quiz_questions (
 quiz_id uuid REFERENCES public.quizzes(id),question_id uuid REFERENCES public.questions(id),score_weight float DEFAULT 1,
 order_index integer,PRIMARY KEY(quiz_id,question_id)
);
CREATE TABLE public.quiz_attempts(id uuid PRIMARY KEY,quiz_id uuid REFERENCES public.quizzes(id),user_id uuid,started_at timestamptz,completed_at timestamptz);
CREATE TABLE private.quiz_attempt_snapshots(attempt_id uuid PRIMARY KEY REFERENCES public.quiz_attempts(id),questions jsonb NOT NULL);
CREATE TABLE public.practice_attempts(id uuid PRIMARY KEY,user_id uuid,course_id uuid REFERENCES public.courses(id),mode text);
CREATE TABLE public.practice_attempt_details (
 id uuid PRIMARY KEY,attempt_id uuid REFERENCES public.practice_attempts(id),question_id uuid REFERENCES public.questions(id),
 course_id uuid REFERENCES public.courses(id),is_correct boolean
);
CREATE TABLE public.learner_lesson_progress(learner_id uuid,lesson_id uuid REFERENCES public.lessons(id),completed_at timestamptz,PRIMARY KEY(learner_id,lesson_id));
CREATE TABLE public.lesson_validation_runs(id uuid PRIMARY KEY,lesson_id uuid REFERENCES public.lessons(id),created_at timestamptz,lesson_version integer,status text);
CREATE TABLE public.lesson_review_events(id uuid PRIMARY KEY,lesson_id uuid REFERENCES public.lessons(id),snapshot jsonb);
CREATE TABLE public.ai_tutor_conversations(id uuid PRIMARY KEY,course_id uuid REFERENCES public.courses(id));
CREATE TABLE public.ai_tutor_messages(id uuid PRIMARY KEY,conversation_id uuid REFERENCES public.ai_tutor_conversations(id),created_at timestamptz);

INSERT INTO public.courses(id,title,slug,status,created_by) VALUES
 ('00000000-0000-4000-8000-000000000010','Csharp one','csharp-one','published','00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000011','Csharp two','csharp-two','published','00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000012','History only','history-only','draft','00000000-0000-4000-8000-000000000001');
INSERT INTO public.chapters(id,course_id,title,status) VALUES
 ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000010','One','published'),
 ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000011','Two','published');
INSERT INTO public.lessons(id,chapter_id,title,content,status) VALUES
 ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000020','One','Fixture lesson','published'),
 ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000021','Two','Fixture lesson','published');
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,content,status)
 SELECT ('00000000-0000-4000-8000-'||lpad((300+i)::text,12,'0'))::uuid,
 '00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000021',
 '00000000-0000-4000-8000-000000000031','Fixture question '||i,'approved' FROM generate_series(1,5) i;
INSERT INTO public.quizzes(id,course_id,chapter_id,title,is_active)
 VALUES ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020','Fixture quiz',false);
-- Deliberately preserve the approved historical exceptions.
INSERT INTO public.quiz_attempts(id,quiz_id,user_id) VALUES
 ('00000000-0000-4000-8000-000000000050','00000000-0000-4000-8000-000000000040','ffffffff-ffff-4fff-8fff-ffffffffffff');
INSERT INTO private.quiz_attempt_snapshots VALUES ('00000000-0000-4000-8000-000000000050','[]');
INSERT INTO public.practice_attempts VALUES
 ('00000000-0000-4000-8000-000000000060','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010','quick');
INSERT INTO public.practice_attempt_details
 SELECT ('00000000-0000-4000-8000-'||lpad((400+i)::text,12,'0'))::uuid,
 '00000000-0000-4000-8000-000000000060',('00000000-0000-4000-8000-'||lpad((300+i)::text,12,'0'))::uuid,
 '00000000-0000-4000-8000-000000000011',true FROM generate_series(1,5) i;
INSERT INTO public.ai_tutor_conversations VALUES
 ('00000000-0000-4000-8000-000000000070','00000000-0000-4000-8000-000000000012');
