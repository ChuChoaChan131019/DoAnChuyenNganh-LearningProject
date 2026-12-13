import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

function migration(name: string) {
  return readFileSync(
    new URL(`../../../../database/migrations/${name}`, import.meta.url),
    'utf8',
  );
}

const baseMigration = migration('20261103135132_code_exercises.sql');
const languageMigration = migration('20261213090000_code_exercise_language.sql');

const author = '00000000-0000-4000-8000-000000000001';
const lesson = '00000000-0000-4000-8000-000000000011';
const payload = {
  lesson_id: lesson,
  title: 'Tính tổng',
  difficulty: 'easy',
  test_cases: [{ input: '1 2\n', expected_output: '3\n', is_public: true }],
};

type SavedDraft = {
  id: string;
  revision_id: string;
  edit_version: number;
  language: string;
};

let db: PGlite;
let legacyExerciseId: string;

async function save(
  body: object,
  exerciseId: string | null = null,
  version = 0,
) {
  const result = await db.query<{ result: SavedDraft }>(
    'select public.save_code_exercise_draft($1::uuid, $2::jsonb, $3::uuid, $4::integer) as result',
    [author, JSON.stringify(body), exerciseId, version],
  );
  return result.rows[0].result;
}

async function languageOf(id: string) {
  const { rows } = await db.query<{ language: string }>(
    'select language from public.code_exercises where id = $1',
    [id],
  );
  return rows[0].language;
}

async function publish(saved: SavedDraft) {
  await db.query(
    "update public.code_exercise_revisions set status = 'published' where id = $1",
    [saved.revision_id],
  );
  await db.query(
    'update public.code_exercises set published_revision_id = $1 where id = $2',
    [saved.revision_id, saved.id],
  );
}

describe('Code exercise language migration (PostgreSQL)', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.profiles (id uuid primary key, role text not null);
      create table public.lessons (id uuid primary key);
      insert into public.profiles values ('${author}', 'content_manager');
      insert into public.lessons values ('${lesson}');
      grant usage on schema public to service_role;
      grant select on public.profiles, public.lessons to service_role;
    `);
    await db.exec(baseMigration);
    // Bài tạo trước migration phải trở thành bài C#.
    legacyExerciseId = (await save(payload)).id;
    await db.exec(languageMigration);
    // Chạy lại migration không làm hỏng dữ liệu.
    await db.exec(languageMigration);
  }, 30_000);
  afterAll(async () => {
    await db?.close();
  });
  beforeEach(async () => {
    await db.exec('begin');
  });
  afterEach(async () => {
    await db.exec('rollback');
  });

  it('marks existing exercises as C#', async () => {
    expect(await languageOf(legacyExerciseId)).toBe('csharp');
  });

  it('creates C# by default and JavaScript when requested', async () => {
    const csharp = await save(payload);
    const javascript = await save({ ...payload, language: 'javascript' });
    expect(csharp.language).toBe('csharp');
    expect(javascript.language).toBe('javascript');
    expect(await languageOf(javascript.id)).toBe('javascript');
  });

  it('rejects an unsupported language', async () => {
    await expect(save({ ...payload, language: 'python' })).rejects.toMatchObject(
      { code: '22023' },
    );
  });

  it('enforces the allowed languages at the table level', async () => {
    await expect(
      db.query(
        "update public.code_exercises set language = 'ruby' where id = $1",
        [legacyExerciseId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('keeps the language when a save omits it', async () => {
    const created = await save({ ...payload, language: 'javascript' });
    await save(payload, created.id, created.edit_version);
    expect(await languageOf(created.id)).toBe('javascript');
  });

  it('allows changing the language before the first publication', async () => {
    const created = await save(payload);
    const updated = await save(
      { ...payload, language: 'javascript' },
      created.id,
      created.edit_version,
    );
    expect(updated.language).toBe('javascript');
  });

  it('locks the language once the exercise has been published', async () => {
    const created = await save({ ...payload, language: 'javascript' });
    await publish(created);
    await db.exec('savepoint change_language');
    await expect(
      save({ ...payload, language: 'csharp' }, created.id, 0),
    ).rejects.toMatchObject({ code: 'PT409' });
    await db.exec('rollback to savepoint change_language');

    // Gửi lại đúng ngôn ngữ hiện tại vẫn hợp lệ.
    const draft = await save(
      { ...payload, language: 'javascript' },
      created.id,
      0,
    );
    expect(draft.language).toBe('javascript');
  });
});
