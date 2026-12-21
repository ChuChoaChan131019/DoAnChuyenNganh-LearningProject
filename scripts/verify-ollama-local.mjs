import 'reflect-metadata';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import { AiService } from '../backend/dist/modules/ai/ai.service.js';
import { TutorAiProvider } from '../backend/dist/modules/ai/tutor-ai-provider.js';

// Real local model, synthetic teaching material only. No .env, cloud credentials or DB client.
const config = new ConfigService({
  OLLAMA_ENABLED: 'true', AI_CLOUD_FALLBACK: 'false',
  OLLAMA_MODEL: process.env.OLLAMA_MODEL || 'qwen2.5:3b',
  OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
  OLLAMA_TIMEOUT_MS: '180000',
});
const ai = new AiService(config, {});
const tutor = new TutorAiProvider(config);
const results = [];
async function check(name, work) {
  if (process.env.LOCAL_AI_CHECK && process.env.LOCAL_AI_CHECK !== name) return;
  const start = Date.now();
  try {
    const detail = await work();
    results.push({ name, pass: true, elapsed_ms: Date.now() - start, ...detail });
  } catch (error) {
    results.push({ name, pass: false, elapsed_ms: Date.now() - start, error: error?.getResponse?.() || error?.message || 'failed' });
  }
  console.log(JSON.stringify(results.at(-1)));
}
const java = 'Bài học Java: int là kiểu số nguyên có dấu 32 bit. long là kiểu số nguyên có dấu 64 bit. Dùng long cho giá trị vượt phạm vi int; viết hậu tố L cho literal long. Ví dụ: int age = 20; long population = 9000000000L; Java dùng System.out.println để in ra màn hình.';
const csharp = 'Bài học C#: int lưu số nguyên 32 bit có dấu, long lưu số nguyên 64 bit có dấu. C# dùng Console.WriteLine để in. Ví dụ: int age = 20; long population = 9000000000L; Console.WriteLine(age);';
await check('floating_tutor_java', async () => {
  const answer = await tutor.answer(`Bạn là trợ giảng. Chỉ dựa trên tài liệu sau, trả lời tiếng Việt; nếu ngoài tài liệu thì nói chưa đủ thông tin. Không dùng API C# trong Java. Tài liệu: ${java}`, { mode: 'lesson', message: 'Nêu rõ int và long có bao nhiêu bit, rồi cho một ví dụ ngắn.' });
  if (!(answer.includes('32') && answer.includes('64'))) throw new Error(`Unexpected size explanation: ${answer}`);
  assert.doesNotMatch(answer, /Console\.WriteLine|System\.Int64/);
  return { answer_chars: answer.length, sample: answer.slice(0, 350) };
});
await check('floating_tutor_csharp', async () => {
  const answer = await tutor.answer(`Chỉ giải thích tài liệu C# này bằng tiếng Việt, không đổi sang Java: ${csharp}`, { mode: 'lesson', message: 'Cho ví dụ in biến age bằng đúng ngôn ngữ bài học.' });
  assert.match(answer, /Console\.WriteLine/);
  assert.doesNotMatch(answer, /System\.out\.println/);
  return { answer_chars: answer.length };
});
await check('standalone_tutor', async () => {
  const answer = await ai.generateTutorReply('Java int là gì? Trả lời bằng tiếng Việt.', { courses: [{ title: 'Java', programming_language: 'java' }], chapters: [{ title: 'Biến', course: { title: 'Java', programming_language: 'java' }, lessons: [{ title: 'int và long', content: java }] }] });
  assert.match(answer, /32/); return { answer_chars: answer.length };
});
await check('learner_practice_3_questions', async () => {
  const questions = await ai.generatePracticeQuestions('Ôn tập int, long và in ra màn hình trong Java.', 3, java, 'easy');
  assert.equal(questions.length, 3);
  return { questions: questions.length, types: questions.map(q => q.question_type) };
});
await check('content_manager_authoring_sources', async () => {
  const questions = await ai.callAuthoringProvider(`Create exactly 3 easy single_choice questions in Vietnamese, with 4 options each and exactly one correct answer. Include source_lesson_id="lesson-java" for every question. Use only this source: ${java}`, 3, 'single_choice', 'easy', ['lesson-java']);
  assert.equal(questions.length, 3);
  assert.ok(questions.every(q => q.source_lesson_id === 'lesson-java'));
  return { questions: questions.length, valid_sources: true };
});
await check('content_manager_lesson_draft', async () => {
  ai.getAuthoringContext = async () => ({ course: { title: 'Java cơ bản', description: java, programming_language: 'java' }, chapter: { title: 'Biến Java', description: 'int và long' } });
  const draft = await ai.generateLessonDraft({ course_id: 'synthetic-course', chapter_id: 'synthetic-chapter', title: 'Biến int và long', topic: 'int và long', content_type: 'lesson', level: 'basic', word_count: 300 });
  assert.ok(draft.content.length >= 100);
  assert.match(draft.code_example, /public class Main/);
  assert.doesNotMatch(draft.code_example, /Console\.WriteLine/);
  return { title: draft.title, content_chars: draft.content.length, code_chars: draft.code_example.length };
});
console.log(JSON.stringify({ local_only: true, database_writes: 0, paid_calls: 0, passed: results.filter(row => row.pass).length, failed: results.filter(row => !row.pass).length }));
if (results.some(row => !row.pass)) process.exitCode = 1;
