import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const env = Object.fromEntries(readFileSync(resolve(root, 'backend/.env'), 'utf8')
  .split(/\r?\n/).filter((line) => line.includes('='))
  .map((line) => { const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1).trim()]; }));
const base = `${env.SUPABASE_URL}/rest/v1`;
const headers = { apikey: env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`, 'Content-Type': 'application/json' };
if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Error('Thiếu cấu hình Supabase trong backend/.env');

async function call(path, options = {}) {
  const response = await fetch(`${base}/${path}`, { ...options, headers: { ...headers, ...options.headers } });
  const body = await response.text();
  const data = body ? JSON.parse(body) : null;
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${path}: ${response.status} ${JSON.stringify(data)}`);
  return data;
}
const rows = (table, params = 'select=*&limit=1000') => call(`${table}?${params}`);
const rpc = (name, args) => call(`rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');

async function restore(file) {
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  for (const id of manifest.created_attempt_ids || []) {
    const details = await rows('quiz_attempt_details', `select=id&attempt_id=eq.${id}`);
    if (details.length) {
      await call(`quiz_attempt_answers?detail_id=in.(${details.map((item) => item.id).join(',')})`, { method: 'DELETE' });
      await call(`quiz_attempt_details?attempt_id=eq.${id}`, { method: 'DELETE' });
    }
    await call(`quiz_attempts?id=eq.${id}`, { method: 'DELETE' });
  }
  for (const [learner, lesson] of manifest.created_lesson_progress || []) {
    await call(`learner_lesson_progress?learner_id=eq.${learner}&lesson_id=eq.${lesson}`, { method: 'DELETE' });
  }
  console.log('Đã xóa các dòng demo được ghi trong bản sao:', file);
}

if (process.argv[2] === '--restore') {
  if (!process.argv[3]) throw new Error('Cần đường dẫn manifest để khôi phục');
  await restore(resolve(process.argv[3]));
  process.exit(0);
}
if (process.argv[2] !== '--apply') throw new Error('Chạy với --apply hoặc --restore <manifest.json>');

const [profiles, existingLessons, existingAttempts, existingCode, courses, chapters, lessons, quizzes] = await Promise.all([
  rows('profiles', 'select=id,role,disabled_at,created_at&role=eq.learner&limit=1000'),
  rows('learner_lesson_progress', 'select=learner_id,lesson_id&limit=1000'),
  rows('quiz_attempts', 'select=id,user_id&limit=1000'),
  rows('code_exercise_progress', 'select=learner_id&limit=1000'),
  rows('courses', 'select=id,title,status,programming_language&status=eq.published&limit=1000'),
  rows('chapters', 'select=id,course_id,status&status=eq.published&limit=1000'),
  rows('lessons', 'select=id,chapter_id,status,counts_toward_progress,order_index&status=eq.published&limit=1000'),
  rows('quizzes', 'select=id,course_id,chapter_id,is_active,counts_toward_progress,title&is_active=eq.true&limit=1000'),
]);

const unused = profiles.filter((person) => !person.disabled_at &&
  !existingLessons.some((row) => row.learner_id === person.id) &&
  !existingAttempts.some((row) => row.user_id === person.id) &&
  !existingCode.some((row) => row.learner_id === person.id))
  .sort((a, b) => a.created_at.localeCompare(b.created_at));
if (unused.length < 4) throw new Error(`Cần 4 học viên chưa có tiến độ; hiện có ${unused.length}`);

const targetCourses = [
  courses.find((course) => course.title.startsWith('Advanced C#')),
  courses.find((course) => course.programming_language === 'python'),
  courses.find((course) => course.programming_language === 'java'),
  courses.find((course) => course.programming_language === 'csharp' && !course.title.startsWith('Advanced C#')),
];
if (targetCourses.some((course) => !course)) throw new Error('Không tìm đủ 4 khóa học đang xuất bản');

const plans = unused.slice(0, 4).map((person, index) => {
  const course = targetCourses[index];
  const chapterIds = new Set(chapters.filter((chapter) => chapter.course_id === course.id).map((chapter) => chapter.id));
  const courseLessons = lessons.filter((lesson) => chapterIds.has(lesson.chapter_id))
    .sort((a, b) => a.order_index - b.order_index || a.id.localeCompare(b.id));
  const courseQuizzes = quizzes.filter((quiz) => quiz.course_id === course.id &&
    (!quiz.chapter_id || chapterIds.has(quiz.chapter_id)));
  const lessonLimit = index === 0 ? courseLessons.length : [0, 5, 6, 8][index];
  const quizLimit = index === 0 ? courseQuizzes.length : [0, 2, 2, 3][index];
  if (courseLessons.length < lessonLimit || courseQuizzes.length < quizLimit) throw new Error(`Khóa ${course.title} thiếu nội dung`);
  return { learner: person.id, course: course.title, lessons: courseLessons.slice(0, lessonLimit), quizzes: courseQuizzes.slice(0, quizLimit), index };
});

const backupDir = resolve(root, '..', `SupabaseBackup-admin-statistics-${new Date().toISOString().replace(/[:.]/g, '-')}`);
mkdirSync(backupDir, { recursive: true });
const manifestFile = resolve(backupDir, 'manifest.json');
const manifest = { created_at: new Date().toISOString(), plans: plans.map((plan) => ({ learner: plan.learner, course: plan.course })),
  previous: { lesson_progress: existingLessons.filter((row) => plans.some((plan) => plan.learner === row.learner)),
    attempts: existingAttempts.filter((row) => plans.some((plan) => plan.learner === row.user_id)) },
  created_lesson_progress: [], created_attempt_ids: [] };
save(manifestFile, manifest);
console.log('Bản sao và danh sách khôi phục:', manifestFile);

for (const plan of plans) {
  for (let i = 0; i < plan.lessons.length; i++) {
    const lesson = plan.lessons[i];
    const dayOffset = (plan.index * 3 + i * 2) % 18;
    const opened = new Date(Date.now() - dayOffset * 86400000).toISOString();
    const completed = plan.index === 0 || i < Math.ceil(plan.lessons.length * (plan.index === 1 ? 0.6 : 0.4));
    await call('learner_lesson_progress', { method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ learner_id: plan.learner, lesson_id: lesson.id, last_opened_at: opened, completed_at: completed ? opened : null }) });
    manifest.created_lesson_progress.push([plan.learner, lesson.id]);
    save(manifestFile, manifest);
  }
  for (let i = 0; i < plan.quizzes.length; i++) {
    const quiz = plan.quizzes[i];
    const started = await rpc('start_quiz_attempt', { p_quiz_id: quiz.id, p_user_id: plan.learner, p_grace_seconds: 0 });
    if (!started?.id || !Array.isArray(started.questions) || !started.questions.length) throw new Error(`Không bắt đầu được quiz ${quiz.title}`);
    manifest.created_attempt_ids.push(started.id);
    save(manifestFile, manifest);
    const shouldPass = plan.index === 0 || (plan.index === 1 ? i === 0 : plan.index === 2 ? i === 1 : i !== 1);
    const details = started.questions.map((item, questionIndex) => {
      const question = item.question;
      const weight = Number(item.score_weight || 1);
      const correctIds = (question.options || []).filter((option) => option.is_correct).map((option) => option.id);
      const correct = shouldPass && (plan.index === 0 || questionIndex !== started.questions.length - 1);
      const selected = correct ? correctIds : [];
      return { question_id: item.question_id, answer_text: null, is_correct: correct && correctIds.length > 0,
        score_weight: weight, earned_score: correct && correctIds.length > 0 ? weight : 0,
        selected_option_ids: selected,
        question_snapshot: { id: question.id || item.question_id, content: question.content,
          question_type: question.question_type, difficulty: question.difficulty,
          explanation: question.explanation, options: question.options || [] } };
    });
    const maxScore = details.reduce((sum, item) => sum + item.score_weight, 0);
    const submitted = await rpc('submit_quiz_attempt', { p_attempt_id: started.id, p_user_id: plan.learner,
      p_details: details, p_max_score: maxScore, p_grace_seconds: 0 });
    if (submitted.status !== 'submitted') throw new Error(`Không nộp được quiz ${quiz.title}: ${submitted.status}`);
    console.log(`${plan.course}: quiz ${i + 1}/${plan.quizzes.length}, ${submitted.percentage}%`);
  }
  console.log(`${plan.course}: ${plan.lessons.length} bài học, ${plan.quizzes.length} quiz`);
}
console.log('Đã thêm dữ liệu minh họa. Có thể khôi phục bằng: node database/seeds/seed-admin-statistics-demo.mjs --restore', manifestFile);
