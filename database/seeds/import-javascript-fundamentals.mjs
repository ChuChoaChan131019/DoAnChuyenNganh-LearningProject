import assert from 'node:assert/strict';
import process from 'node:process';
import pg from 'pg';
import { course, exercises } from './javascript-fundamentals.dataset.mjs';
import { validateDataset } from './validate-javascript-fundamentals.mjs';

const { Client } = pg;
const manifest = validateDataset();
const seedId = (prefix, number) => `${prefix}-0000-4000-8000-${String(number).padStart(12, '0')}`;
const courseId = seedId('40000000', 1);
const validationVersion = 'javascript-fundamentals-seed-v1';

async function importDataset() {
  assert.ok(process.env.PGPASSWORD, 'Thiếu mật khẩu database trong phiên chạy.');
  const client = new Client({
    host: 'aws-0-ap-southeast-1.pooler.supabase.com',
    port: 5432,
    database: 'postgres',
    user: 'postgres.houautxgrcxyjpvcrtng',
    password: process.env.PGPASSWORD,
    // Match psql's sslmode=require used for the verified backup and migration.
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15_000,
  });

  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '60s'");
    await client.query("SET LOCAL lock_timeout = '5s'");

    const conflict = await client.query(
      'SELECT id FROM public.courses WHERE id=$1 OR slug=$2',
      [courseId, course.slug],
    );
    if (conflict.rowCount) throw new Error('Khóa JavaScript hoặc mã khóa đã tồn tại; dừng để tránh tạo trùng hay ghi đè.');

    const actor = await client.query(`
      SELECT id FROM public.profiles
      WHERE role IN ('content_manager','admin')
      ORDER BY CASE role WHEN 'content_manager' THEN 0 ELSE 1 END, created_at
      LIMIT 1
    `);
    const actorId = actor.rows[0]?.id;
    if (!actorId) throw new Error('Cần ít nhất một tài khoản content_manager hoặc admin.');

    await client.query(`
      INSERT INTO public.courses
        (id,title,slug,description,level,status,created_by,programming_language)
      VALUES ($1,$2,$3,$4,$5,'draft',$6,'javascript')
    `, [courseId, course.title, course.slug, course.description, course.level, actorId]);

    let questionNumber = 0;
    let optionNumber = 0;
    const lessonIds = [];

    for (const [chapterIndex, chapter] of course.chapters.entries()) {
      const chapterId = seedId('41000000', chapterIndex + 1);
      await client.query(`
        INSERT INTO public.chapters
          (id,course_id,title,description,order_index,status)
        VALUES ($1,$2,$3,$4,$5,'draft')
      `, [chapterId, courseId, chapter.title, chapter.description, chapterIndex + 1]);

      const chapterQuestionIds = [];
      for (const [lessonIndex, item] of chapter.lessons.entries()) {
        const lessonId = seedId('42000000', chapterIndex * 3 + lessonIndex + 1);
        lessonIds.push(lessonId);
        await client.query(`
          INSERT INTO public.lessons
            (id,chapter_id,title,content,code_example,estimated_duration_minutes,
             order_index,status,is_ai_generated,created_by,updated_by,version)
          VALUES ($1,$2,$3,$4,$5,$6,$7,'draft',false,$8,$8,1)
        `, [lessonId, chapterId, item.title, item.content, item.code, item.duration, lessonIndex + 1, actorId]);

        await client.query(
          'SELECT public.record_lesson_validation($1,$2,1,$3::jsonb,$4::jsonb,$5)',
          [lessonId, actorId, '[]', '[]', validationVersion],
        );
        await client.query(
          'SELECT public.apply_lesson_review_action($1,$2,1,$3,$4)',
          [lessonId, actorId, 'publish', 'Ví dụ và nội dung JavaScript đã được kiểm tra tự động.'],
        );

        for (const question of item.questions) {
          questionNumber += 1;
          const questionId = seedId('43000000', questionNumber);
          chapterQuestionIds.push(questionId);
          await client.query(`
            INSERT INTO public.questions
              (id,course_id,chapter_id,lesson_id,question_type,difficulty,
               content,explanation,status,is_ai_generated,version,
               created_by,updated_by,reviewed_by,reviewed_at)
            VALUES ($1,$2,$3,$4,'single_choice','easy',$5,$6,'approved',false,1,$7,$7,$7,now())
          `, [questionId, courseId, chapterId, lessonId, question.content, question.explanation, actorId]);

          for (const [optionIndex, option] of question.options.entries()) {
            optionNumber += 1;
            await client.query(`
              INSERT INTO public.question_options
                (id,question_id,option_text,is_correct,order_index)
              VALUES ($1,$2,$3,$4,$5)
            `, [seedId('44000000', optionNumber), questionId, option.text, option.correct, optionIndex]);
          }
        }
      }

      const quizId = seedId('45000000', chapterIndex + 1);
      await client.query(`
        INSERT INTO public.quizzes
          (id,course_id,chapter_id,title,duration_minutes,pass_percentage,
           shuffle_questions,shuffle_options,is_active,quiz_type,is_required,counts_toward_progress)
        VALUES ($1,$2,$3,$4,15,70,true,true,true,'exam',true,true)
      `, [quizId, courseId, chapterId, `Ôn tập chương ${chapterIndex + 1}: ${chapter.title}`]);
      for (const questionId of chapterQuestionIds) {
        await client.query(
          'INSERT INTO public.quiz_questions (quiz_id,question_id,score_weight) VALUES ($1,$2,1)',
          [quizId, questionId],
        );
      }
    }

    await client.query("UPDATE public.chapters SET status='published' WHERE course_id=$1", [courseId]);
    await client.query("UPDATE public.courses SET status='published',updated_at=now() WHERE id=$1", [courseId]);

    for (const exercise of exercises) {
      const lessonId = lessonIds[exercise.chapter * 3 + exercise.lesson];
      const payload = {
        lesson_id: lessonId,
        language: 'javascript',
        title: exercise.title,
        objective: exercise.objective,
        description: exercise.description,
        difficulty: exercise.difficulty,
        input_format: exercise.inputFormat,
        output_format: exercise.outputFormat,
        starter_code: exercise.starter,
        hint_1: 'Xác định dữ liệu cần đọc và kết quả phải in.',
        hint_2: 'Kiểm tra điều kiện biên trước khi xử lý trường hợp thông thường.',
        hint_3: 'Đối chiếu định dạng đầu ra với ví dụ và test công khai.',
        solution_code: exercise.solution,
        solution_explanation: exercise.explanation,
        test_cases: exercise.cases.map(([input, expected_output], index) => ({
          input,
          expected_output,
          is_public: index === 0,
        })),
      };
      const saved = await client.query(
        'SELECT public.save_code_exercise_draft($1,$2::jsonb,NULL,0) AS result',
        [actorId, JSON.stringify(payload)],
      );
      const draft = saved.rows[0]?.result;
      if (!draft?.id || !draft?.revision_id || !draft?.edit_version) {
        throw new Error(`Không nhận được bản nháp hợp lệ cho bài ${exercise.title}.`);
      }
      await client.query(
        'SELECT public.publish_code_exercise_draft($1,$2,$3,$4)',
        [actorId, draft.id, draft.revision_id, draft.edit_version],
      );
    }

    const counts = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.chapters WHERE course_id=$1 AND status='published') chapters,
        (SELECT count(*)::int FROM public.lessons l JOIN public.chapters ch ON ch.id=l.chapter_id WHERE ch.course_id=$1 AND l.status='published') lessons,
        (SELECT count(*)::int FROM public.questions WHERE course_id=$1 AND status='approved') questions,
        (SELECT count(*)::int FROM public.quizzes WHERE course_id=$1) quizzes,
        (SELECT count(*)::int FROM public.code_exercises e JOIN public.lessons l ON l.id=e.lesson_id JOIN public.chapters ch ON ch.id=l.chapter_id WHERE ch.course_id=$1 AND e.language='javascript' AND e.published_revision_id IS NOT NULL) exercises
    `, [courseId]);
    const actual = counts.rows[0];
    for (const key of ['chapters', 'lessons', 'questions', 'quizzes', 'exercises']) {
      if (actual[key] !== manifest[key]) throw new Error(`Sai số lượng ${key}: ${actual[key]} thay vì ${manifest[key]}.`);
    }

    await client.query('COMMIT');
    console.log(JSON.stringify({ status: 'IMPORTED', courseId, slug: course.slug, ...actual }));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

importDataset().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
