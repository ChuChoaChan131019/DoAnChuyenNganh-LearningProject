import { describe, expect, it, vi } from 'vitest';
import { QuestionsService } from './questions.service.js';

describe('Question language filter before pagination', () => {
  it('uses an inner course relation and filters before requesting a page', async () => {
    const calls: string[] = [];
    const query: any = {};
    for (const method of ['select', 'is', 'eq', 'order']) {
      query[method] = vi.fn(() => {
        calls.push(method);
        return query;
      });
    }
    query.range = vi.fn(async () => {
      calls.push('range');
      return { data: [], count: 0, error: null };
    });
    const service = new QuestionsService({
      getClient: () => ({ from: () => query }),
    } as never);
    await service.listQuestionsPaged({
      programming_language: 'java',
      page: '2',
      page_size: '10',
    });
    expect(query.select.mock.calls[0][0]).toContain(
      'course:courses!inner(id, title, programming_language)',
    );
    expect(query.eq).toHaveBeenCalledWith(
      'course.programming_language',
      'java',
    );
    expect(calls.indexOf('eq')).toBeLessThan(calls.indexOf('range'));
    expect(query.range).toHaveBeenCalledWith(10, 19);
  });
  it('rejects invalid language before querying', async () => {
    const getClient = vi.fn();
    const service = new QuestionsService({ getClient } as never);
    await expect(
      service.listQuestionsPaged({ programming_language: 'javascript' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(getClient).not.toHaveBeenCalled();
  });
});
