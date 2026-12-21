import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { course, exercises } from './javascript-fundamentals.dataset.mjs';

const examples = [
  [['', 'Xin chào JavaScript\n5\n'], ['', '10\nstring\n'], ['4\n', '5\n']],
  [['', 'Đạt\n'], ['', '10\n'], ['', '3\n']],
  [['', '3\n4\n'], ['', 'JS\n2\n'], ['', 'An\n2\n']],
  [['', '17\n'], ['', '2 4\n'], ['', 'true\n']],
];

function run(code, input, label) {
  const result = spawnSync(process.execPath, ['-e', code], {
    input,
    encoding: 'utf8',
    timeout: 3000,
    maxBuffer: 100_000,
  });
  assert.equal(result.status, 0, `${label}: JavaScript lỗi: ${result.stderr}`);
  return result.stdout.replace(/\r\n/g, '\n');
}

export function validateDataset() {
  assert.equal(course.slug, 'lap-trinh-javascript-co-ban');
  assert.equal(course.chapters.length, 4);
  assert.equal(exercises.length, 8);
  const questionTexts = new Set();
  let lessons = 0;
  let questions = 0;
  let testCases = 0;

  for (const [chapterIndex, chapter] of course.chapters.entries()) {
    assert.equal(chapter.lessons.length, 3);
    assert.ok(chapter.title.trim() && chapter.description.trim());
    for (const [lessonIndex, item] of chapter.lessons.entries()) {
      const label = `Chương ${chapterIndex + 1}, bài ${lessonIndex + 1}`;
      lessons++;
      assert.ok(item.title.trim() && item.code.trim());
      assert.ok(item.content.length >= 300 && item.content.includes('```javascript'), label);
      assert.ok(Number.isInteger(item.duration) && item.duration > 0);
      assert.equal(item.questions.length, 2, label);
      const [input, output] = examples[chapterIndex][lessonIndex];
      assert.equal(run(item.code, input, label), output, label);
      for (const itemQuestion of item.questions) {
        questions++;
        assert.ok(itemQuestion.content.trim() && itemQuestion.explanation.trim());
        assert.ok(!questionTexts.has(itemQuestion.content), `Câu hỏi trùng: ${itemQuestion.content}`);
        questionTexts.add(itemQuestion.content);
        assert.equal(itemQuestion.options.length, 4);
        assert.equal(itemQuestion.options.filter((option) => option.correct).length, 1);
        assert.equal(new Set(itemQuestion.options.map((option) => option.text)).size, 4);
      }
    }
  }

  for (const [index, item] of exercises.entries()) {
    const label = `Bài thực hành ${index + 1}`;
    assert.ok(course.chapters[item.chapter]?.lessons[item.lesson], label);
    for (const key of ['title', 'objective', 'description', 'inputFormat', 'outputFormat', 'starter', 'solution', 'explanation']) {
      assert.ok(item[key]?.trim(), `${label}: thiếu ${key}`);
    }
    assert.ok(['easy', 'medium', 'hard'].includes(item.difficulty), label);
    assert.ok(item.cases.length >= 3 && item.cases.length <= 20, label);
    for (const [caseIndex, [input, expected]] of item.cases.entries()) {
      assert.equal(run(item.solution, input, `${label}, test ${caseIndex + 1}`), expected);
      testCases++;
    }
  }
  return { chapters: 4, lessons, questions, quizzes: 4, exercises: 8, testCases };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(validateDataset(), null, 2));
}
