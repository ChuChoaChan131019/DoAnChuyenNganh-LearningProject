import { describe, expect, it, vi } from 'vitest';
import { MaterialsService } from './materials.service.js';

function query(result: { data: unknown; error: unknown }) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    insert: () => builder,
    maybeSingle: () => Promise.resolve(result),
    single: () => Promise.resolve(result),
  };
  return builder;
}

describe('MaterialsService', () => {
  it('hides materials of an unpublished lesson from learners', async () => {
    const from = vi.fn((table: string) => {
      if (table !== 'lessons') throw new Error(`Unexpected table: ${table}`);
      return query({
        data: { id: 'lesson-1', chapter_id: 'chapter-1', status: 'draft' },
        error: null,
      });
    });
    const service = new MaterialsService({
      getClient: () => ({ from }),
    } as never);

    await expect(service.listForLesson('lesson-1', true)).rejects.toThrow(
      'Lesson not found',
    );
    expect(from).toHaveBeenCalledTimes(1);
  });

  it('hides materials when the lesson is published but the course is not', async () => {
    const from = vi.fn((table: string) => {
      if (table === 'lessons')
        return query({
          data: {
            id: 'lesson-1',
            chapter_id: 'chapter-1',
            status: 'published',
          },
          error: null,
        });
      if (table === 'chapters')
        return query({ data: { course_id: 'course-1' }, error: null });
      if (table === 'courses')
        return query({ data: { status: 'draft' }, error: null });
      throw new Error(`Unexpected table: ${table}`);
    });
    const service = new MaterialsService({
      getClient: () => ({ from }),
    } as never);

    await expect(service.listForLesson('lesson-1', true)).rejects.toThrow(
      'Lesson not found',
    );
    expect(from).toHaveBeenCalledTimes(3);
  });

  it('removes a newly uploaded object when saving metadata fails', async () => {
    const remove = vi.fn().mockResolvedValue({ error: null });
    const upload = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn((table: string) =>
      table === 'lessons'
        ? query({
            data: { id: 'lesson-1', chapter_id: 'chapter-1', status: 'draft' },
            error: null,
          })
        : query({ data: null, error: { message: 'database failed' } }),
    );
    const service = new MaterialsService({
      getClient: () => ({
        from,
        storage: { from: () => ({ upload, remove }) },
      }),
    } as never);
    const buffer = Buffer.from('// test code\n');

    await expect(
      service.upload('lesson-1', {
        originalname: 'example.cs',
        mimetype: 'text/plain',
        size: buffer.length,
        buffer,
      }),
    ).rejects.toThrow('Unable to save material');
    expect(upload).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith([
      expect.stringMatching(/^lesson-1\/.*\.cs$/),
    ]);
  });

  it('rejects a file whose bytes do not match its PDF extension', async () => {
    const upload = vi.fn();
    const from = vi.fn(() =>
      query({ data: { id: 'lesson-1', status: 'draft' }, error: null }),
    );
    const service = new MaterialsService({
      getClient: () => ({ from, storage: { from: () => ({ upload }) } }),
    } as never);

    await expect(
      service.upload('lesson-1', {
        originalname: 'fake.pdf',
        mimetype: 'application/pdf',
        size: 5,
        buffer: Buffer.from('hello'),
      }),
    ).rejects.toThrow('File content does not match its type');
    expect(upload).not.toHaveBeenCalled();
  });

  it('stores a validated file under a random path and saves only its metadata', async () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn((table: string) => {
      if (table === 'lessons')
        return query({
          data: { id: 'lesson-1', status: 'draft' },
          error: null,
        });
      if (table === 'materials')
        return query({
          data: {
            id: 'material-1',
            lesson_id: 'lesson-1',
            title: 'intro.pdf',
            file_type: 'PDF',
            file_size: 8,
            created_at: '2026-11-16T00:00:00Z',
          },
          error: null,
        });
      throw new Error(`Unexpected table: ${table}`);
    });
    const service = new MaterialsService({
      getClient: () => ({ from, storage: { from: () => ({ upload }) } }),
    } as never);
    const buffer = Buffer.from('%PDF-1.7');

    await expect(
      service.upload('lesson-1', {
        originalname: 'intro.pdf',
        mimetype: 'application/pdf',
        size: buffer.length,
        buffer,
      }),
    ).resolves.toMatchObject({ id: 'material-1', file_type: 'PDF' });
    expect(upload).toHaveBeenCalledWith(
      expect.stringMatching(/^lesson-1\/[0-9a-f-]+\.pdf$/),
      buffer,
      { contentType: 'application/pdf', upsert: false },
    );
  });

  it('rejects an empty file name before writing to Storage', async () => {
    const upload = vi.fn();
    const from = vi.fn(() =>
      query({ data: { id: 'lesson-1', status: 'draft' }, error: null }),
    );
    const service = new MaterialsService({
      getClient: () => ({ from, storage: { from: () => ({ upload }) } }),
    } as never);
    const buffer = Buffer.from('%PDF-1.7');

    await expect(
      service.upload('lesson-1', {
        originalname: '   ',
        mimetype: 'application/pdf',
        size: buffer.length,
        buffer,
      }),
    ).rejects.toThrow('File name is required');
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('MaterialsService safe removal', () => {
  const materialId = 'material-1';
  const lessonId = 'lesson-1';
  const defaultPath = 'lesson-1/example.pdf';

  type DeleteResult = {
    data: unknown;
    error: { code?: string; message: string } | null;
  };

  function setup(
    options: {
      fileUrl?: string;
      deleted?: DeleteResult;
      references?: number;
    } = {},
  ) {
    const fileUrl = options.fileUrl ?? defaultPath;
    const material = {
      id: materialId,
      lesson_id: lessonId,
      file_url: fileUrl,
    };

    const events: string[] = [];

    const deleted = options.deleted ?? {
      data: material,
      error: null,
    };

    const deleteBuilder = {
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn(async () => {
        events.push('database-delete');
        return deleted;
      }),
    };

    const deleteRecord = vi.fn(() => deleteBuilder);

    const countLookup = vi.fn().mockResolvedValue({
      count: options.references ?? 0,
      error: null,
    });

    const remove = vi.fn().mockImplementation(async () => {
      events.push('storage-delete');
      return { error: null };
    });

    let materialQueries = 0;

    const from = vi.fn((table: string) => {
      if (table === 'lessons') {
        return query({
          data: {
            id: lessonId,
            status: 'draft',
          },
          error: null,
        });
      }

      if (table !== 'materials') {
        throw new Error(`Unexpected table: ${table}`);
      }

      materialQueries += 1;

      if (materialQueries === 1) {
        return query({
          data: material,
          error: null,
        });
      }

      if (materialQueries === 2) {
        return { delete: deleteRecord };
      }

      if (materialQueries === 3) {
        return {
          select: () => ({
            eq: countLookup,
          }),
        };
      }

      throw new Error('Unexpected materials query');
    });

    const service = new MaterialsService({
      getClient: () => ({
        from,
        storage: {
          from: () => ({ remove }),
        },
      }),
    } as never);

    return {
      service,
      remove,
      deleteRecord,
      countLookup,
      events,
    };
  }

  it.each(['40001', '40P01'])(
    'preserves the Storage file when database returns %s',
    async (code) => {
      const { service, remove, deleteRecord } = setup({
        deleted: {
          data: null,
          error: {
            code,
            message: 'Database conflict',
          },
        },
      });

      await expect(service.remove(materialId)).rejects.toMatchObject({
        status: 409,
      });

      expect(deleteRecord).toHaveBeenCalledTimes(1);
      expect(remove).not.toHaveBeenCalled();
    },
  );

  it('preserves the file on an ordinary database error', async () => {
    const { service, remove } = setup({
      deleted: {
        data: null,
        error: {
          code: 'XX000',
          message: 'Database failed',
        },
      },
    });

    await expect(service.remove(materialId)).rejects.toMatchObject({
      status: 500,
    });

    expect(remove).not.toHaveBeenCalled();
  });

  it('does not remove Storage when no database row was deleted', async () => {
    const { service, remove } = setup({
      deleted: {
        data: null,
        error: null,
      },
    });

    await expect(service.remove(materialId)).rejects.toMatchObject({
      status: 409,
    });

    expect(remove).not.toHaveBeenCalled();
  });

  it('deletes the database row before the Storage file', async () => {
    const { service, events, remove } = setup();

    await expect(service.remove(materialId)).resolves.toEqual({
      id: materialId,
    });

    expect(events).toEqual(['database-delete', 'storage-delete']);

    expect(remove).toHaveBeenCalledWith([defaultPath]);
  });

  it('preserves successful deletion when Storage returns an error', async () => {
    const { service, remove } = setup();

    remove.mockResolvedValueOnce({
      error: { message: 'Storage unavailable' },
    });

    await expect(service.remove(materialId)).resolves.toEqual({
      id: materialId,
    });

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('preserves successful deletion when Storage throws', async () => {
    const { service, remove } = setup();

    remove.mockRejectedValueOnce(new Error('Storage network error'));

    await expect(service.remove(materialId)).resolves.toEqual({
      id: materialId,
    });

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('does not delete external URLs from Storage', async () => {
    const { service, remove } = setup({
      fileUrl: 'https://example.com/lesson.pdf',
    });

    await expect(service.remove(materialId)).resolves.toEqual({
      id: materialId,
    });

    expect(remove).not.toHaveBeenCalled();
  });

  it('preserves a file still referenced by another material', async () => {
    const { service, remove } = setup({
      references: 1,
    });

    await expect(service.remove(materialId)).resolves.toEqual({
      id: materialId,
    });

    expect(remove).not.toHaveBeenCalled();
  });

  it('preserves Storage when checking remaining references fails', async () => {
    const { service, remove, countLookup } = setup();

    countLookup.mockResolvedValueOnce({
      count: null,
      error: { message: 'Database unavailable' },
    });

    await expect(service.remove(materialId)).resolves.toEqual({
      id: materialId,
    });

    expect(remove).not.toHaveBeenCalled();
  });

  it('does not delete files outside the lesson folder', async () => {
    const { service, remove } = setup({
      fileUrl: 'another-lesson/example.pdf',
    });

    await expect(service.remove(materialId)).resolves.toEqual({
      id: materialId,
    });

    expect(remove).not.toHaveBeenCalled();
  });
});
