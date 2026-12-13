import { describe, expect, it, vi } from 'vitest';
import { CoursesService } from './courses.service.js';

type Result = {
  data?: unknown;
  count?: number;
  error: { code?: string; message: string } | null;
};

type Step = {
  table: string;
  result: Result;
};

const courseId = 'course';
const chapterId = 'chapter';
const lessonId = 'lesson';
const actorId = 'actor';

const ok = (data: unknown): Result => ({
  data,
  error: null,
});

const empty = (): Result => ({
  count: 0,
  error: null,
});

const conflict: Result = {
  data: null,
  error: {
    code: '40001',
    message: 'Concurrent content update',
  },
};

function setup(steps: Step[]) {
  const queue = [...steps];

  const from = vi.fn((table: string) => {
    const step = queue.shift();

    if (!step) {
      throw new Error(`Unexpected query: ${table}`);
    }

    expect(table).toBe(step.table);

    const query = Promise.resolve(step.result);

    return Object.assign(
      query,
      Object.fromEntries(
        [
          'select',
          'eq',
          'in',
          'order',
          'limit',
          'single',
          'maybeSingle',
          'insert',
          'update',
          'delete',
        ].map((method) => [method, vi.fn(() => query)]),
      ),
    );
  });

  const service = new CoursesService({
    getClient: () => ({ from }),
  } as never);

  return { service, from, queue };
}

type TestCase = {
  name: string;
  steps: Step[];
  execute: (service: CoursesService) => Promise<unknown>;
};

const cases: TestCase[] = [
  {
    name: 'createLesson',
    steps: [
      {
        table: 'chapters',
        result: ok({ id: chapterId }),
      },
      {
        table: 'lessons',
        result: ok(null),
      },
      {
        table: 'lessons',
        result: conflict,
      },
    ],
    execute: (service) =>
      service.createLesson(
        courseId,
        chapterId,
        { title: 'Fixture lesson' } as never,
        actorId,
      ),
  },
  {
    name: 'updateChapter',
    steps: [
      {
        table: 'chapters',
        result: conflict,
      },
    ],
    execute: (service) =>
      service.updateChapter(courseId, chapterId, {
        title: 'Updated chapter',
      } as never),
  },
  {
    name: 'removeChapter',
    steps: [
      {
        table: 'chapters',
        result: ok({ id: chapterId }),
      },
      {
        table: 'lessons',
        result: empty(),
      },
      {
        table: 'chapters',
        result: conflict,
      },
    ],
    execute: (service) => service.removeChapter(courseId, chapterId),
  },
  {
    name: 'createChapter',
    steps: [
      {
        table: 'courses',
        result: ok({ id: courseId }),
      },
      {
        table: 'chapters',
        result: ok(null),
      },
      {
        table: 'chapters',
        result: conflict,
      },
    ],
    execute: (service) =>
      service.createChapter(courseId, { title: 'Fixture chapter' } as never),
  },
  {
    name: 'removeLesson',
    steps: [
      {
        table: 'lessons',
        result: ok({
          id: lessonId,
          status: 'draft',
        }),
      },
      {
        table: 'materials',
        result: empty(),
      },
      {
        table: 'questions',
        result: empty(),
      },
      {
        table: 'lessons',
        result: conflict,
      },
    ],
    execute: (service) => service.removeLesson(lessonId),
  },
  {
    name: 'removeCourse',
    steps: [
      {
        table: 'chapters',
        result: empty(),
      },
      {
        table: 'lessons',
        result: empty(),
      },
      {
        table: 'questions',
        result: empty(),
      },
      {
        table: 'courses',
        result: conflict,
      },
    ],
    execute: (service) => service.remove(courseId),
  },
  {
    name: 'reorderChapters',
    steps: [
      {
        table: 'chapters',
        result: ok([{ id: 'chapter-1' }, { id: 'chapter-2' }]),
      },
      {
        table: 'chapters',
        result: ok(null),
      },
      {
        table: 'chapters',
        result: conflict,
      },
    ],
    execute: (service) =>
      service.reorderChapters(courseId, ['chapter-1', 'chapter-2']),
  },
  {
    name: 'reorderLessons',
    steps: [
      {
        table: 'lessons',
        result: ok([{ id: 'lesson-1' }, { id: 'lesson-2' }]),
      },
      {
        table: 'chapters',
        result: ok({ id: chapterId }),
      },
      {
        table: 'lessons',
        result: ok(null),
      },
      {
        table: 'lessons',
        result: conflict,
      },
    ],
    execute: (service) =>
      service.reorderLessons(courseId, chapterId, ['lesson-1', 'lesson-2']),
  },
];

describe('CoursesService write conflicts', () => {
  it.each(cases)(
    '$name maps SQLSTATE 40001 to HTTP 409 without retry',
    async ({ steps, execute }) => {
      const { service, from, queue } = setup(steps);

      await expect(execute(service)).rejects.toMatchObject({
        status: 409,
      });

      expect(from).toHaveBeenCalledTimes(steps.length);
      expect(queue).toHaveLength(0);
    },
  );

  it('preserves HTTP 404 for a missing chapter', async () => {
    const { service } = setup([
      {
        table: 'chapters',
        result: {
          data: null,
          error: {
            code: 'PGRST116',
            message: 'Chapter not found',
          },
        },
      },
    ]);

    await expect(
      service.updateChapter(courseId, chapterId, { title: 'Updated' } as never),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it('preserves successful chapter updates', async () => {
    const chapter = {
      id: chapterId,
      title: 'Updated',
    };

    const { service } = setup([
      {
        table: 'chapters',
        result: ok(chapter),
      },
    ]);

    await expect(
      service.updateChapter(courseId, chapterId, { title: 'Updated' } as never),
    ).resolves.toEqual(chapter);
  });
});
