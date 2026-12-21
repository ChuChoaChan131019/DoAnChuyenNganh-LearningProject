import { readFileSync } from 'node:fs';

const exerciseId = '352b506b-4733-4bab-ad33-5e69dc0e50f0';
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
async function request(table, query, options = {}) {
  const response = await fetch(`${base}/rest/v1/${table}?${query}`, {
    ...options,
    headers: { ...headers, ...options.headers },
  });
  if (!response.ok) throw new Error(`${table}: ${response.status} ${await response.text()}`);
  return response.json();
}
const [exercise] = await request('code_exercises', `select=id,lesson_id,language,archived_at&id=eq.${exerciseId}`);
if (!exercise || exercise.language !== 'javascript') throw new Error('Target exercise missing or not JavaScript');
const [lesson] = await request('lessons', `select=id,chapter_id&id=eq.${exercise.lesson_id}`);
const [chapter] = await request('chapters', `select=id,course_id&id=eq.${lesson.chapter_id}`);
const [course] = await request('courses', `select=id,programming_language&id=eq.${chapter.course_id}`);
if (!course || course.programming_language === 'javascript') throw new Error('Target is not attached to a wrong-language course');
if (exercise.archived_at) {
  console.log(JSON.stringify({ status: 'already_archived', exerciseId }));
  process.exit(0);
}
const updated = await request('code_exercises', `id=eq.${exerciseId}&archived_at=is.null`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
  body: JSON.stringify({ archived_at: new Date().toISOString() }),
});
if (updated.length !== 1 || !updated[0].archived_at) throw new Error('Archive did not update exactly one exercise');
console.log(JSON.stringify({ status: 'archived', exerciseId, attachedCourseLanguage: course.programming_language }));
