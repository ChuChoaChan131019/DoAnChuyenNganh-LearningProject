import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { course, exercises } from './python-fundamentals.dataset.mjs';

const examples = [
  [['', 'Xin chào Python\n5\n'], ['An\n20\n', 'An sẽ 21 tuổi vào năm sau\n'], ['', '3.5\n3\n1\n']],
  [['6\n', 'Đạt\n'], ['', '10\n'], ['2\n3\n0\n', '5\n']],
  [['', '3\n4\n'], ['', "['python', 'dễ', 'học']\n3\n"], ['', "2\n['a', 'b']\n"]],
  [['', '17\n'], ['12\n', '24\n'], ['', 'True\n']],
];

function runPython(code, input, label) {
  const result = spawnSync('python', ['-I', '-S', '-B', '-X', 'utf8', '-c', code], {
    input,
    encoding: 'utf8',
    timeout: 3000,
    maxBuffer: 100_000,
  });
  assert.equal(result.status, 0, `${label}: Python lỗi: ${result.stderr}`);
  return result.stdout.replace(/\r\n/g, '\n');
}

export function validateDataset() {
  assert.equal(course.slug, 'lap-trinh-python-co-ban');
  assert.equal(course.chapters.length, 4);
  assert.equal(exercises.length, 8);

  const questionTexts = new Set();
  let lessonCount = 0;
  let questionCount = 0;
  let testCaseCount = 0;

  course.chapters.forEach((chapter, chapterIndex) => {
    assert.equal(chapter.lessons.length, 3, `Chương ${chapterIndex + 1}`);
    assert.ok(chapter.title.trim() && chapter.description.trim());
    chapter.lessons.forEach((item, lessonIndex) => {
      const label = `Chương ${chapterIndex + 1}, bài ${lessonIndex + 1}`;
      lessonCount += 1;
      assert.ok(item.title.trim() && item.code.trim());
      assert.ok(item.content.length >= 300 && item.content.includes('```python'));
      assert.ok(Number.isInteger(item.duration) && item.duration > 0);
      assert.equal(item.questions.length, 2, label);
      const [input, output] = examples[chapterIndex][lessonIndex];
      assert.equal(runPython(item.code, input, label), output, label);

      for (const question of item.questions) {
        questionCount += 1;
        assert.ok(question.content.trim() && question.explanation.trim(), label);
        assert.ok(!questionTexts.has(question.content), `Câu hỏi trùng: ${question.content}`);
        questionTexts.add(question.content);
        assert.equal(question.options.length, 4, label);
        assert.equal(question.options.filter((option) => option.correct).length, 1, label);
        assert.equal(new Set(question.options.map((option) => option.text)).size, 4, label);
      }
    });
  });

  exercises.forEach((exercise, index) => {
    const label = `Bài thực hành ${index + 1}`;
    assert.ok(course.chapters[exercise.chapter]?.lessons[exercise.lesson], label);
    for (const key of ['title', 'objective', 'description', 'inputFormat', 'outputFormat', 'starter', 'solution', 'explanation']) {
      assert.ok(exercise[key]?.trim(), `${label}: thiếu ${key}`);
    }
    assert.ok(['easy', 'medium', 'hard'].includes(exercise.difficulty), label);
    assert.ok(exercise.cases.length >= 3 && exercise.cases.length <= 20, label);
    for (const [caseIndex, [input, expected]] of exercise.cases.entries()) {
      assert.equal(runPython(exercise.solution, input, `${label}, test ${caseIndex + 1}`), expected);
      testCaseCount += 1;
    }
  });

  return { chapters: course.chapters.length, lessons: lessonCount, questions: questionCount, quizzes: course.chapters.length, exercises: exercises.length, testCases: testCaseCount };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(validateDataset(), null, 2));
}
