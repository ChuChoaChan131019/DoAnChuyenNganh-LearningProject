-- Phòng thực hành hỗ trợ nhiều ngôn ngữ (C# và JavaScript).
-- Ngôn ngữ gắn với bài thực hành, không gắn với revision: mã đã lưu và
-- các lần nộp của học viên luôn cùng một ngôn ngữ với đề.
-- Bài cũ mặc định là C#. Chỉ đổi được ngôn ngữ khi bài chưa từng xuất bản.
BEGIN;

ALTER TABLE public.code_exercises
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'csharp';

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.code_exercises'::regclass
      AND conname = 'code_exercises_language_check'
  ) THEN
    ALTER TABLE public.code_exercises
      ADD CONSTRAINT code_exercises_language_check
      CHECK (language = ANY (ARRAY['csharp'::text, 'javascript'::text]));
  END IF;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.save_code_exercise_draft(p_actor_id uuid, p_payload jsonb, p_exercise_id uuid DEFAULT NULL::uuid, p_expected_version integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
DECLARE
    v_role TEXT;
    v_exercise public.code_exercises%ROWTYPE;
    v_draft public.code_exercise_revisions%ROWTYPE;
    v_exercise_id UUID;
    v_revision_id UUID;
    v_revision_no INTEGER;
    v_edit_version INTEGER;
    v_lesson_id UUID;
    v_language TEXT;
    v_cases JSONB;
BEGIN
    SELECT role INTO v_role
    FROM public.profiles
    WHERE id = p_actor_id;

    IF v_role IS NULL OR
       v_role NOT IN ('content_manager', 'admin') THEN
        RAISE EXCEPTION 'Permission denied'
            USING ERRCODE = '42501';
    END IF;

    v_lesson_id := (p_payload->>'lesson_id')::UUID;

    IF NOT EXISTS (
        SELECT 1 FROM public.lessons
        WHERE id = v_lesson_id
    ) THEN
        RAISE EXCEPTION 'Lesson not found'
            USING ERRCODE = 'P0002';
    END IF;

    v_cases := COALESCE(
        p_payload->'test_cases', '[]'::jsonb
    );

    IF jsonb_typeof(v_cases) <> 'array' THEN
        RAISE EXCEPTION 'test_cases must be an array'
            USING ERRCODE = '22023';
    END IF;

    -- Không gửi language nghĩa là giữ nguyên (bài mới: C#).
    v_language := p_payload->>'language';

    IF v_language IS NOT NULL
       AND v_language NOT IN ('csharp', 'javascript') THEN
        RAISE EXCEPTION 'Unsupported language'
            USING ERRCODE = '22023';
    END IF;

    -- Tạo một bài thực hành mới
    IF p_exercise_id IS NULL THEN
        IF p_expected_version <> 0 THEN
            RAISE EXCEPTION 'Invalid draft version'
                USING ERRCODE = 'PT409';
        END IF;

        INSERT INTO public.code_exercises (
            lesson_id, created_by, language
        )
        VALUES (v_lesson_id, p_actor_id, COALESCE(v_language, 'csharp'))
        RETURNING id INTO v_exercise_id;

    ELSE
        -- Khóa bài để tránh hai lần lưu đồng thời
        SELECT * INTO v_exercise
        FROM public.code_exercises
        WHERE id = p_exercise_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Exercise not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_exercise.created_by <> p_actor_id
           AND v_role <> 'admin' THEN
            RAISE EXCEPTION 'Permission denied'
                USING ERRCODE = '42501';
        END IF;

        IF v_exercise.archived_at IS NOT NULL THEN
            RAISE EXCEPTION 'Exercise is archived'
                USING ERRCODE = 'PT409';
        END IF;

        IF v_exercise.published_revision_id IS NOT NULL
           AND v_exercise.lesson_id <> v_lesson_id THEN
            RAISE EXCEPTION
                'Cannot move a published exercise to another lesson'
                USING ERRCODE = 'PT409';
        END IF;

        -- Học viên có thể đã lưu mã hoặc nộp bài theo ngôn ngữ cũ.
        IF v_language IS NOT NULL
           AND v_language <> v_exercise.language
           AND EXISTS (
               SELECT 1 FROM public.code_exercise_revisions
               WHERE exercise_id = v_exercise.id
                 AND status <> 'draft'
           ) THEN
            RAISE EXCEPTION
                'Cannot change the language of a published exercise'
                USING ERRCODE = 'PT409';
        END IF;

        v_exercise_id := v_exercise.id;

        UPDATE public.code_exercises
        SET lesson_id = v_lesson_id,
            language = COALESCE(v_language, v_exercise.language),
            updated_at = now()
        WHERE id = v_exercise_id;
    END IF;

    -- Tìm nháp hiện tại
    SELECT * INTO v_draft
    FROM public.code_exercise_revisions
    WHERE exercise_id = v_exercise_id
      AND status = 'draft'
    FOR UPDATE;

    IF FOUND THEN
        IF v_draft.edit_version <> p_expected_version THEN
            RAISE EXCEPTION 'Draft changed; reload and retry'
                USING ERRCODE = 'PT409';
        END IF;

        v_revision_id := v_draft.id;
        v_revision_no := v_draft.revision_no;
        v_edit_version := v_draft.edit_version + 1;

        UPDATE public.code_exercise_revisions
        SET title = trim(p_payload->>'title'),
            objective = COALESCE(p_payload->>'objective', ''),
            description = COALESCE(p_payload->>'description', ''),
            difficulty = p_payload->>'difficulty',
            input_format = COALESCE(p_payload->>'input_format', ''),
            output_format = COALESCE(p_payload->>'output_format', ''),
            starter_code = COALESCE(p_payload->>'starter_code', ''),
            hint_1 = COALESCE(p_payload->>'hint_1', ''),
            hint_2 = COALESCE(p_payload->>'hint_2', ''),
            hint_3 = COALESCE(p_payload->>'hint_3', ''),
            solution_code = COALESCE(p_payload->>'solution_code', ''),
            solution_explanation =
                COALESCE(p_payload->>'solution_explanation', ''),
            edit_version = v_edit_version,
            updated_at = now()
        WHERE id = v_revision_id;

        DELETE FROM public.code_test_cases
        WHERE revision_id = v_revision_id;

    ELSE
        -- Khi đã xuất bản, sửa đề sẽ tạo revision mới
        IF p_expected_version <> 0 THEN
            RAISE EXCEPTION 'Invalid version for new draft'
                USING ERRCODE = 'PT409';
        END IF;

        SELECT COALESCE(MAX(revision_no), 0) + 1
        INTO v_revision_no
        FROM public.code_exercise_revisions
        WHERE exercise_id = v_exercise_id;

        INSERT INTO public.code_exercise_revisions (
            exercise_id, revision_no,
            title, objective, description, difficulty,
            input_format, output_format, starter_code,
            hint_1, hint_2, hint_3,
            solution_code, solution_explanation,
            status
        )
        VALUES (
            v_exercise_id,
            v_revision_no,
            trim(p_payload->>'title'),
            COALESCE(p_payload->>'objective', ''),
            COALESCE(p_payload->>'description', ''),
            p_payload->>'difficulty',
            COALESCE(p_payload->>'input_format', ''),
            COALESCE(p_payload->>'output_format', ''),
            COALESCE(p_payload->>'starter_code', ''),
            COALESCE(p_payload->>'hint_1', ''),
            COALESCE(p_payload->>'hint_2', ''),
            COALESCE(p_payload->>'hint_3', ''),
            COALESCE(p_payload->>'solution_code', ''),
            COALESCE(p_payload->>'solution_explanation', ''),
            'draft'
        )
        RETURNING id, edit_version
        INTO v_revision_id, v_edit_version;
    END IF;

    -- Lưu toàn bộ bộ kiểm tra của revision
    INSERT INTO public.code_test_cases (
        revision_id,
        input_text,
        expected_output,
        is_public,
        order_index
    )
    SELECT
        v_revision_id,
        COALESCE(t.item->>'input', ''),
        COALESCE(t.item->>'expected_output', ''),
        (t.item->>'is_public')::BOOLEAN,
        t.ord::INTEGER
    FROM jsonb_array_elements(v_cases)
        WITH ORDINALITY AS t(item, ord);

    RETURN jsonb_build_object(
        'id', v_exercise_id,
        'revision_id', v_revision_id,
        'revision_no', v_revision_no,
        'edit_version', v_edit_version,
        'status', 'draft',
        'language', (
            SELECT language FROM public.code_exercises
            WHERE id = v_exercise_id
        )
    );
END;
$function$;

-- The actor ID is trusted only because this RPC can be called by the backend.
REVOKE ALL ON FUNCTION public.save_code_exercise_draft(uuid, jsonb, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_code_exercise_draft(uuid, jsonb, uuid, integer)
  TO service_role;


COMMIT;
