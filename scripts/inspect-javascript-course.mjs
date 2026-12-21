import { readFileSync } from 'node:fs';

const env = Object.fromEntries(readFileSync(new URL('../backend/.env', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .filter((line) => /^[A-Z_]+=/.test(line))
  .map((line) => {
    const index = line.indexOf('=');
    return [line.slice(0, index), line.slice(index + 1).replace(/^"|"$/g, '')];
  }));
const base = env.SUPABASE_URL;
const key = env.SUPABASE_SECRET_KEY;
if (!base || !key) throw new Error('Missing Supabase configuration');
const headers = { apikey: key, Authorization: `Bearer ${key}` };
async function get(table, query) {
  const response = await fetch(`${base}/rest/v1/${table}?${query}`, { headers });
  if (!response.ok) throw new Error(`${table}: ${response.status} ${await response.text()}`);
  return response.json();
}
const courses = await get('courses', 'select=id,title,slug,programming_language,status&programming_language=eq.javascript');
for (const course of courses) {
  const chapters = await get('chapters', `select=id,title,status&course_id=eq.${course.id}`);
  const questions = await get('questions', `select=id&course_id=eq.${course.id}`);
  const quizzes = await get('quizzes', `select=id&course_id=eq.${course.id}`);
  const lessons = (await Promise.all(chapters.map((chapter) => get('lessons', `select=id,title,status&chapter_id=eq.${chapter.id}`)))).flat();
  const exercises = (await Promise.all(lessons.map((lesson) => get('code_exercises', `select=id&lesson_id=eq.${lesson.id}`)))).flat();
  console.log(JSON.stringify({ course, chapters, lessons: lessons.length, questions: questions.length, quizzes: quizzes.length, exercises: exercises.length }, null, 2));
}
if (courses.length === 0) console.log('No JavaScript courses found');
const standaloneExercises = await get('code_exercises', 'select=id,lesson_id,language,archived_at&language=eq.javascript');
console.log(JSON.stringify({ javascriptExercises: standaloneExercises.length, sample: standaloneExercises.slice(0, 5) }, null, 2));
for (const exercise of standaloneExercises) {
  const id = exercise.id;
  const revisions = await get('code_exercise_revisions', `select=id&exercise_id=eq.${id}`);
  const progress = await get('code_exercise_progress', `select=id&exercise_id=eq.${id}`);
  const submissions = await get('code_exercise_submissions', `select=id&exercise_id=eq.${id}`);
  const legacy = await get('code_submissions', `select=id&exercise_id=eq.${id}`);
  console.log(JSON.stringify({ id, revisions: revisions.length, progress: progress.length, submissions: submissions.length, legacySubmissions: legacy.length }));
}
