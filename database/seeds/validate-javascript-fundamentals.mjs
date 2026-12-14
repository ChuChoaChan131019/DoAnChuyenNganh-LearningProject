import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { course, exercises } from './javascript-fundamentals.dataset.mjs';

function runNode(code, input, label) {
  const result = spawnSync(process.execPath, ['--check'], { input: code, encoding: 'utf8', timeout: 3000 });
  assert.equal(result.status, 0, `${label}: syntax error ${result.stderr}`);
  const run = spawnSync(process.execPath, ['-e', code], { input, encoding: 'utf8', timeout: 3000, maxBuffer: 100_000 });
  assert.equal(run.status, 0, `${label}: ${run.stderr}`);
  return run.stdout.replace(/\r\n/g, '\n');
}

export function validateDataset() {
  assert.equal(course.slug, 'lap-trinh-javascript-co-ban');
  assert.equal(course.chapters.length, 4);
  assert.equal(exercises.length, 8);
  const examples = [
    [['', 'Xin chào JavaScript\n5\n'], ['', 'An 9\n'], ['', '3.5\n1\nstring\n']],
    [['', 'Đạt\n'], ['', '10\n'], ['', 'Cuối tuần\n']],
    [['', '3\na\n'], ['', 'Tôi đanghoc javascript\nHOC JAVASCRIPT\n'], ['', 'Lan 20\n']],
    [['', '5\n'], ['', '[ 4, 16 ]\n'], ['2 3\n', '5\n']],
  ];
  let lessons = 0; let questions = 0; let testCases = 0; const texts = new Set();
  course.chapters.forEach((chapter, ci) => {
    assert.equal(chapter.lessons.length, 3);
    chapter.lessons.forEach((item, li) => {
      lessons += 1; assert.ok(item.content.length >= 300 && item.content.includes('```javascript'));
      assert.equal(item.questions.length, 2); assert.equal(runNode(item.code, examples[ci][li][0], `lesson ${ci}-${li}`), examples[ci][li][1]);
      item.questions.forEach((question) => { questions += 1; assert.ok(!texts.has(question.content)); texts.add(question.content); assert.equal(question.options.length, 4); assert.equal(question.options.filter((o) => o.correct).length, 1); });
    });
  });
  exercises.forEach((exercise, index) => { assert.ok(course.chapters[exercise.chapter]?.lessons[exercise.lesson]); assert.ok(exercise.cases.length >= 3); exercise.cases.forEach(([input, output], ci) => { assert.equal(runNode(exercise.solution, input, `exercise ${index}-${ci}`), output); testCases += 1; }); });
  return { chapters: 4, lessons, questions, quizzes: 4, exercises: exercises.length, testCases };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(validateDataset(), null, 2));
