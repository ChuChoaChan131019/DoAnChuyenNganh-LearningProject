import { afterEach, describe, expect, it, vi } from 'vitest';
import { questionApi } from '../../../../frontend/src/lib/api';

describe('quiz chapter options from the course-scoped content endpoint', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('provides the scoped course ID when the content response omits it', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ id: 'chapter-1', title: 'Chương 1', order_index: 1 }],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const chapters = await questionApi.listChapters('course-1');
    expect(chapters[0]).toMatchObject({
      id: 'chapter-1',
      course_id: 'course-1',
    });
    expect(fetchMock.mock.calls[0][0]).toContain('/courses/course-1/chapters');
  });

  it('keeps a different explicit course ID so the builder can reject it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [
              {
                id: 'chapter-2',
                title: 'Chương khác',
                course_id: 'course-2',
                order_index: 1,
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    const chapters = await questionApi.listChapters('course-1');
    expect(chapters[0].course_id).toBe('course-2');
  });
});
