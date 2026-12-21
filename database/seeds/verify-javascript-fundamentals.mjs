import assert from 'node:assert/strict';
import process from 'node:process';
import pg from 'pg';
import { course, exercises } from './javascript-fundamentals.dataset.mjs';
import { validateDataset } from './validate-javascript-fundamentals.mjs';

const manifest = validateDataset();
const client = new pg.Client({
  host: 'aws-0-ap-southeast-1.pooler.supabase.com',
  port: 5432,
  database: 'postgres',
  user: 'postgres.houautxgrcxyjpvcrtng',
  password: process.env.PGPASSWORD,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 15_000,
});

async function verify() {
  assert.ok(process.env.PGPASSWORD, 'Thiếu mật khẩu database trong phiên chạy.');
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const result = await client.query(
      'SELECT id,title,slug,description,level,status,programming_language FROM public.courses WHERE slug=$1',
      [course.slug],
    );
    assert.equal(result.rowCount, 1, 'Không tìm thấy đúng một khóa học JavaScript.');
    const row = result.rows[0];
    for (const key of ['title', 'slug', 'description', 'level']) assert.equal(row[key], course[key], `Sai ${key}`);
    assert.equal(row.status, 'published');
    assert.equal(row.programming_language, 'javascript');

    const chapters = await client.query(
      'SELECT id,title,description,order_index,status FROM public.chapters WHERE course_id=$1 ORDER BY order_index',
      [row.id],
    );
    assert.equal(chapters.rowCount, manifest.chapters);
    for (const [index, chapter] of chapters.rows.entries()) {
      assert.equal(chapter.title, course.chapters[index].title);
      assert.equal(chapter.description, course.chapters[index].description);
      assert.equal(chapter.order_index, index + 1);
      assert.equal(chapter.status, 'published');
    }

    const lessons = await client.query(`
      SELECT l.id,l.title,l.content,l.code_example,l.estimated_duration_minutes,l.order_index,l.status,
             ch.order_index chapter_order
      FROM public.lessons l JOIN public.chapters ch ON ch.id=l.chapter_id
      WHERE ch.course_id=$1 ORDER BY ch.order_index,l.order_index
    `, [row.id]);
    assert.equal(lessons.rowCount, manifest.lessons);
    for (const [index, item] of lessons.rows.entries()) {
      const expected = course.chapters[Math.floor(index / 3)].lessons[index % 3];
      assert.equal(item.title, expected.title);
      assert.equal(item.content, expected.content);
      assert.equal(item.code_example, expected.code);
      assert.equal(item.estimated_duration_minutes, expected.duration);
      assert.equal(item.status, 'published');
      assert.equal(item.order_index, index % 3 + 1);
      assert.equal(item.chapter_order, Math.floor(index / 3) + 1);
    }

    const counts = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.questions WHERE course_id=$1 AND status='approved') questions,
        (SELECT count(*)::int FROM public.question_options o JOIN public.questions q ON q.id=o.question_id WHERE q.course_id=$1) options,
        (SELECT count(*)::int FROM public.quizzes WHERE course_id=$1 AND is_active=true) quizzes,
        (SELECT count(*)::int FROM public.quiz_questions qq JOIN public.quizzes q ON q.id=qq.quiz_id WHERE q.course_id=$1) quiz_questions,
        (SELECT count(DISTINCT v.lesson_id)::int FROM public.lesson_validation_runs v JOIN public.lessons l ON l.id=v.lesson_id JOIN public.chapters ch ON ch.id=l.chapter_id WHERE ch.course_id=$1 AND v.status='passed') passed_validations,
        (SELECT count(*)::int FROM public.code_test_cases t JOIN public.code_exercise_revisions r ON r.id=t.revision_id JOIN public.code_exercises e ON e.id=r.exercise_id JOIN public.lessons l ON l.id=e.lesson_id JOIN public.chapters ch ON ch.id=l.chapter_id WHERE ch.course_id=$1 AND r.status='published') test_cases
    `, [row.id]);
    const actual = counts.rows[0];
    assert.deepEqual(actual, {
      questions: manifest.questions,
      options: manifest.questions * 4,
      quizzes: manifest.quizzes,
      quiz_questions: manifest.questions,
      passed_validations: manifest.lessons,
      test_cases: manifest.testCases,
    });

    const exerciseRows = await client.query(`
      SELECT e.language,e.published_revision_id,r.title,r.solution_code,r.status,r.programming_language
      FROM public.code_exercises e
      JOIN public.lessons l ON l.id=e.lesson_id
      JOIN public.chapters ch ON ch.id=l.chapter_id
      JOIN public.code_exercise_revisions r ON r.id=e.published_revision_id
      WHERE ch.course_id=$1
    `, [row.id]);
    assert.equal(exerciseRows.rowCount, manifest.exercises);
    for (const exercise of exercises) {
      const match = exerciseRows.rows.find((item) => item.title === exercise.title);
      assert.ok(match, `Thiếu bài thực hành ${exercise.title}`);
      assert.equal(match.language, 'javascript');
      assert.equal(match.programming_language, 'javascript');
      assert.equal(match.status, 'published');
      assert.equal(match.solution_code, exercise.solution);
      const tests = await client.query(
        'SELECT input_text,expected_output,is_public FROM public.code_test_cases WHERE revision_id=$1 ORDER BY order_index',
        [match.published_revision_id],
      );
      assert.equal(tests.rowCount, exercise.cases.length, `Sai số test của ${exercise.title}`);
      for (const [index, test] of tests.rows.entries()) {
        assert.equal(test.input_text, exercise.cases[index][0]);
        assert.equal(test.expected_output, exercise.cases[index][1]);
        assert.equal(test.is_public, index === 0);
      }
    }

    const learner = await client.query("SELECT id FROM public.profiles WHERE role='learner' LIMIT 1");
    let visibleToLearner = null;
    if (learner.rowCount) {
      const catalog = await client.query(
        "SELECT public.content_catalog_page_languages('courses',$1,$2::jsonb,1,50) result",
        [learner.rows[0].id, JSON.stringify({ programming_language: 'javascript' })],
      );
      visibleToLearner = catalog.rows[0].result.items.some((item) => item.id === row.id);
      assert.equal(visibleToLearner, true, 'Học viên chưa thấy khóa học trong danh mục JavaScript.');
      const practice = await client.query(
        "SELECT count(*)::int n FROM public.list_learner_code_exercises_languages($1,p_language=>'javascript',p_limit=>21)",
        [learner.rows[0].id],
      );
      assert.equal(practice.rows[0].n, manifest.exercises, 'Học viên chưa thấy đủ bài thực hành JavaScript.');
    }

    await client.query('COMMIT');
    console.log(JSON.stringify({ status: 'VERIFIED', slug: course.slug, ...manifest, visibleToLearner }));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

verify().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
