BEGIN;

CREATE TABLE public.course_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 10 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','planned','completed','hidden')),
  vote_count integer NOT NULL DEFAULT 0 CHECK (vote_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX course_requests_top_idx ON public.course_requests (vote_count DESC, created_at DESC, id DESC) WHERE status = 'open';
CREATE INDEX course_requests_new_idx ON public.course_requests (created_at DESC, id DESC) WHERE status <> 'hidden';
CREATE INDEX course_requests_author_idx ON public.course_requests (author_id, created_at DESC);
ALTER TABLE public.course_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.course_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.course_requests TO service_role;

CREATE TABLE public.course_request_votes (
  request_id uuid NOT NULL REFERENCES public.course_requests(id) ON DELETE RESTRICT,
  learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, learner_id)
);
CREATE INDEX course_request_votes_learner_idx ON public.course_request_votes (learner_id, request_id) WHERE active;
ALTER TABLE public.course_request_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.course_request_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.course_request_votes TO service_role;

CREATE TABLE public.course_request_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.course_requests(id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 1000),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX course_request_comments_request_idx ON public.course_request_comments (request_id, created_at ASC, id ASC) WHERE status = 'visible';
ALTER TABLE public.course_request_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.course_request_comments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.course_request_comments TO service_role;

ALTER TABLE public.user_notifications DROP CONSTRAINT user_notifications_event_type_check;
ALTER TABLE public.user_notifications ADD CONSTRAINT user_notifications_event_type_check CHECK (event_type IN (
  'discussion_reply','discussion_moderation','report_resolved','authoring_change',
  'content_published','discussion_report','course_request_created','course_request_comment'
));
ALTER TABLE public.user_notifications DROP CONSTRAINT user_notifications_target_type_check;
ALTER TABLE public.user_notifications ADD CONSTRAINT user_notifications_target_type_check CHECK (target_type IN (
  'post','comment','report','lesson','question','quiz','code_exercise','course',
  'course_request','course_request_comment'
));

CREATE FUNCTION public.notify_course_request_created() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE administrator record;
BEGIN
  FOR administrator IN SELECT id FROM public.profiles WHERE role = 'admin' AND disabled_at IS NULL LOOP
    PERFORM public.create_user_notification(
      administrator.id, 'course_request_created', 'course_request', NEW.id,
      'Yêu cầu môn học mới', NEW.title, '/admin/course-requests/' || NEW.id::text,
      NEW.author_id, 'course-request:new:' || NEW.id::text || ':' || administrator.id::text
    );
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_course_request_created() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER course_request_created_notification AFTER INSERT ON public.course_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_course_request_created();

CREATE FUNCTION public.notify_course_request_comment() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE request_author uuid;
BEGIN
  IF NEW.status <> 'visible' THEN RETURN NEW; END IF;
  SELECT author_id INTO request_author FROM public.course_requests WHERE id = NEW.request_id AND status <> 'hidden';
  IF request_author IS NOT NULL THEN
    PERFORM public.create_user_notification(
      request_author, 'course_request_comment', 'course_request_comment', NEW.id,
      'Yêu cầu môn học của bạn có bình luận mới', left(NEW.content, 160),
      '/learner/course-requests/' || NEW.request_id::text,
      NEW.author_id, 'course-request:comment:' || NEW.id::text || ':' || request_author::text
    );
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_course_request_comment() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER course_request_comment_notification AFTER INSERT ON public.course_request_comments
FOR EACH ROW EXECUTE FUNCTION public.notify_course_request_comment();

CREATE FUNCTION public.validate_course_request_comment() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE request_status text;
BEGIN
  SELECT status INTO request_status FROM public.course_requests WHERE id = NEW.request_id FOR SHARE;
  IF request_status IS NULL OR request_status NOT IN ('open', 'planned') THEN
    RAISE EXCEPTION 'Course request does not accept comments' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = NEW.author_id AND role IN ('learner', 'admin') AND disabled_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Only active learners and admins can comment' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_course_request_comment() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER course_request_comment_validation BEFORE INSERT ON public.course_request_comments
FOR EACH ROW EXECUTE FUNCTION public.validate_course_request_comment();

CREATE FUNCTION public.count_course_request_votes() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.active THEN
    UPDATE public.course_requests SET vote_count = vote_count + 1 WHERE id = NEW.request_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.active IS DISTINCT FROM NEW.active THEN
    UPDATE public.course_requests SET vote_count = vote_count + CASE WHEN NEW.active THEN 1 ELSE -1 END WHERE id = NEW.request_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.count_course_request_votes() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER course_request_vote_count AFTER INSERT OR UPDATE OF active ON public.course_request_votes
FOR EACH ROW EXECUTE FUNCTION public.count_course_request_votes();

CREATE FUNCTION public.set_course_request_vote(p_request_id uuid, p_learner_id uuid, p_active boolean)
RETURNS TABLE(vote_count integer, voted boolean)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE item public.course_requests%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.course_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR item.status <> 'open' THEN
    RAISE EXCEPTION 'Course request is not open' USING ERRCODE = 'P0002';
  END IF;
  IF item.author_id = p_learner_id THEN
    RAISE EXCEPTION 'Cannot vote for own request' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_learner_id AND role = 'learner' AND disabled_at IS NULL) THEN
    RAISE EXCEPTION 'Only active learners can vote' USING ERRCODE = '42501';
  END IF;
  IF p_active THEN
    INSERT INTO public.course_request_votes(request_id, learner_id, active)
    VALUES (p_request_id, p_learner_id, true)
    ON CONFLICT (request_id, learner_id) DO UPDATE
      SET active = true, updated_at = now()
      WHERE public.course_request_votes.active = false;
  ELSE
    UPDATE public.course_request_votes SET active = false, updated_at = now()
    WHERE request_id = p_request_id AND learner_id = p_learner_id AND active;
  END IF;
  RETURN QUERY SELECT r.vote_count,
    EXISTS (SELECT 1 FROM public.course_request_votes v WHERE v.request_id = p_request_id AND v.learner_id = p_learner_id AND v.active)
  FROM public.course_requests r WHERE r.id = p_request_id;
END $$;
REVOKE ALL ON FUNCTION public.set_course_request_vote(uuid,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_course_request_vote(uuid,uuid,boolean) TO service_role;

COMMIT;
