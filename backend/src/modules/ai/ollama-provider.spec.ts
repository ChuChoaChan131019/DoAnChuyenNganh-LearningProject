import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { AiService } from './ai.service.js';
import { localAi, OllamaProvider } from './ollama-provider.js';
import { TutorAiProvider } from './tutor-ai-provider.js';

const servers: Server[] = [];
async function fixture(
  handler: (body: any) => { status?: number; data?: unknown; delay?: number },
) {
  const calls: any[] = [];
  const server = createServer(async (request, response) => {
    let text = '';
    for await (const part of request) text += part;
    const body = JSON.parse(text);
    calls.push({ path: request.url, headers: request.headers, body });
    const result = handler(body);
    if (result.delay)
      await new Promise((resolve) => setTimeout(resolve, result.delay));
    response.writeHead(result.status ?? 200, {
      'Content-Type': 'application/json',
    });
    response.end(
      JSON.stringify(
        result.data ?? {
          done: true,
          done_reason: 'stop',
          message: { content: 'Local answer' },
        },
      ),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { calls, url };
}
const configFor = (url: string, extra: Record<string, string> = {}) =>
  new ConfigService({
    OLLAMA_ENABLED: 'true',
    OLLAMA_BASE_URL: url,
    ...extra,
  });
const question = {
  content: 'Trong Java, int được dùng để lưu kiểu giá trị nào?',
  question_type: 'single_choice',
  difficulty: 'easy',
  explanation: 'int lưu số nguyên 32 bit có dấu.',
  options: [
    { option_text: 'Số nguyên', is_correct: true, order_index: 0 },
    { option_text: 'Chuỗi ký tự', is_correct: false, order_index: 1 },
  ],
};
const answer = (content: string) => ({
  done: true,
  done_reason: 'stop',
  message: { content },
});
const messages = [{ role: 'user' as const, content: 'Explain Java int.' }];

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});

describe('Ollama HTTP contract and bounded queue', () => {
  it('uses local native API, JSON schema and no API key or thinking output', async () => {
    const { url, calls } = await fixture(() => ({
      data: answer('{"value":3}'),
    }));
    const config = configFor(url);
    const schema = {
      type: 'object',
      properties: { value: { type: 'integer' } },
    };
    expect(await localAi(config).generate(messages, { schema })).toBe(
      '{"value":3}',
    );
    expect(localAi(config)).toBe(localAi(config));
    expect(calls[0].path).toBe('/api/chat');
    expect(calls[0].headers.authorization).toBeUndefined();
    expect(calls[0].body).toMatchObject({
      model: 'qwen2.5:3b',
      messages,
      stream: false,
      think: false,
      format: schema,
      options: { num_ctx: 8192 },
    });
  });
  it.each([
    [404, 'AI_LOCAL_MODEL_MISSING'],
    [503, 'AI_LOCAL_BUSY'],
    [429, 'AI_LOCAL_BUSY'],
    [500, 'AI_LOCAL_UNAVAILABLE'],
  ])(
    'maps HTTP %s without exposing upstream bodies or triggering cloud',
    async (status, code) => {
      const { url, calls } = await fixture(() => ({
        status,
        data: { error: 'SENSITIVE_UPSTREAM_TEXT' },
      }));
      const provider = new OllamaProvider(configFor(url));
      const error = await provider.generate(messages).catch((error) => error);
      expect(error.getResponse().error).toMatchObject({ code });
      expect(JSON.stringify(error.getResponse().error)).not.toContain(
        'SENSITIVE',
      );
      expect(calls).toHaveLength(1);
    },
  );
  it.each([
    { done: true, message: { content: '' } },
    { done: false, message: { content: 'partial' } },
    { done: true, done_reason: 'length', message: { content: 'truncated' } },
  ])('rejects empty or incomplete outputs', async (data) => {
    const { url } = await fixture(() => ({ data }));
    const error = await new OllamaProvider(configFor(url))
      .generate(messages)
      .catch((error) => error);
    expect(error.getResponse().error).toMatchObject({
      code: 'AI_LOCAL_INVALID_OUTPUT',
    });
  });
  it('times out a real slow HTTP response and releases the queue', async () => {
    const { url } = await fixture(() => ({ delay: 350 }));
    const provider = new OllamaProvider(
      configFor(url, { OLLAMA_TIMEOUT_MS: '100' }),
    );
    for (let i = 0; i < 2; i++) {
      const error = await provider.generate(messages).catch((error) => error);
      expect(error.getResponse().error).toMatchObject({
        code: 'AI_LOCAL_TIMEOUT',
      });
    }
  });
  it('serializes overlapping requests and rejects excess queued work', async () => {
    const { url, calls } = await fixture(() => ({ delay: 100 }));
    const provider = new OllamaProvider(
      configFor(url, { OLLAMA_MAX_QUEUE: '1' }),
    );
    const first = provider.generate(messages);
    const second = provider.generate(messages);
    const error = await provider.generate(messages).catch((error) => error);
    expect(error.getResponse().error).toMatchObject({ code: 'AI_LOCAL_BUSY' });
    await Promise.all([first, second]);
    expect(calls).toHaveLength(2);
  });
  it('expires queued work without sending it upstream', async () => {
    const { url, calls } = await fixture(() => ({ delay: 200 }));
    const provider = new OllamaProvider(
      configFor(url, { OLLAMA_QUEUE_TIMEOUT_MS: '100' }),
    );
    const first = provider.generate(messages);
    const error = await provider.generate(messages).catch((error) => error);
    expect(error.getResponse().error).toMatchObject({ code: 'AI_LOCAL_BUSY' });
    await first;
    expect(calls).toHaveLength(1);
  });
  it.each([
    'https://ollama.com',
    'http://user:password@localhost:11434',
    'http://localhost:11434?token=x',
  ])('rejects unexpected endpoint %s', async (url) => {
    const provider = new OllamaProvider(configFor(url));
    const error = await provider.generate(messages).catch((error) => error);
    expect(error.getResponse().error).toMatchObject({
      code: 'AI_LOCAL_CONFIGURATION',
    });
  });
  it('rejects cloud models and excessive context before HTTP', async () => {
    const { url, calls } = await fixture(() => ({}));
    const error = await new OllamaProvider(
      configFor(url, { OLLAMA_MODEL: 'qwen3:cloud' }),
    )
      .generate(messages)
      .catch((error) => error);
    expect(error.getResponse().error).toMatchObject({
      code: 'AI_LOCAL_CONFIGURATION',
    });
    const oversized = await new OllamaProvider(configFor(url))
      .generate([{ role: 'user', content: 'x'.repeat(30001) }])
      .catch((error) => error);
    expect(oversized.getResponse().error).toMatchObject({
      code: 'AI_LOCAL_CONTEXT_LIMIT',
    });
    expect(calls).toHaveLength(0);
  });
});

describe('All existing AI flows can use Ollama without cloud credentials', () => {
  it('keeps RAG system prompt and conversation history for the floating Tutor', async () => {
    const { url, calls } = await fixture(() => ({}));
    const config = configFor(url, { OPENAI_API_KEY: 'must-not-be-used' });
    const dto = {
      mode: 'lesson' as const,
      message: 'Giải thích int',
      history: [{ role: 'assistant' as const, content: 'Bài Java' }],
    };
    expect(
      await new TutorAiProvider(config).answer(
        'Use this published lesson only.',
        dto,
      ),
    ).toBe('Local answer');
    expect(calls[0].body.messages).toEqual([
      { role: 'system', content: 'Use this published lesson only.' },
      ...dto.history,
      { role: 'user', content: dto.message },
    ]);
    const ai = new AiService(config, {} as never);
    expect(ai.isOpenAiConfigured()).toBe(false);
    expect(
      await (ai as any).generateTutorReply('Java int?', {
        courses: [{ title: 'Java' }],
        chapters: [],
      }),
    ).toBe('Local answer');
  });
  it('bounds the existing standalone catalog context to fit local inference', async () => {
    const { url, calls } = await fixture(() => ({}));
    const ai = new AiService(configFor(url), {} as never);
    const chapters = Array.from({ length: 20 }, () => ({
      title: 'Variables',
      course: { title: 'Java', programming_language: 'java' },
      lessons: [{ title: 'int', content: 'Java int. '.repeat(1000) }],
    }));
    expect(
      await (ai as any).generateTutorReply('Java int?', {
        courses: [{ title: 'Java' }],
        chapters,
      }),
    ).toBe('Local answer');
    expect(
      calls[0].body.messages.reduce(
        (n: number, m: { content: string }) => n + m.content.length,
        0,
      ),
    ).toBeLessThan(30000);
  });

  it('preserves type/difficulty/count validation for practice and authoring', async () => {
    const { url, calls } = await fixture(() => ({
      data: answer(
        JSON.stringify({
          questions: [
            question,
            { ...question, content: 'Câu 2' },
            { ...question, content: 'Câu 3' },
          ],
        }),
      ),
    }));
    const ai = new AiService(configFor(url), {} as never);
    expect(
      await ai.generatePracticeQuestions(
        'Ôn tập int',
        3,
        'Java int stores 32-bit signed integers.',
        'easy',
      ),
    ).toHaveLength(3);
    expect(
      await (ai as any).callAuthoringProvider(
        'Generate 3 Java questions.',
        3,
        'single_choice',
        'easy',
      ),
    ).toHaveLength(3);
    expect(calls).toHaveLength(2);
    expect(calls[0].body.format.properties.questions.minItems).toBe(3);
  });
  it('rejects incorrect counts and foreign source IDs rather than accepting them', async () => {
    const { url } = await fixture(() => ({
      data: answer(
        JSON.stringify({
          questions: [{ ...question, source_lesson_id: 'foreign' }],
        }),
      ),
    }));
    const ai = new AiService(configFor(url), {} as never);
    const error = await (ai as any)
      .callAuthoringProvider('source', 1, 'single_choice', 'easy', ['allowed'])
      .catch((error: unknown) => error);
    expect(error.getResponse().error).toMatchObject({
      code: 'AI_LOCAL_INVALID_OUTPUT',
    });
    await expect(
      ai.generatePracticeQuestions('test', 3, 'Java int'),
    ).rejects.toMatchObject({ status: 503 });
  });
  it('generates a lesson with its current metadata/return contract and unchanged source lookup', async () => {
    const lesson = {
      title: 'Biến Java',
      content: 'Java int là số nguyên 32 bit. '.repeat(10),
      code_example:
        'public class Main { public static void main(String[] args) { System.out.println(3); } }',
    };
    const { url, calls } = await fixture(() => ({
      data: answer(JSON.stringify(lesson)),
    }));
    const ai = new AiService(configFor(url), {} as never);
    vi.spyOn(ai as any, 'getAuthoringContext').mockResolvedValue({
      course: { title: 'Java', programming_language: 'java' },
      chapter: { title: 'Variables' },
    });
    expect(
      await ai.generateLessonDraft({
        course_id: 'course',
        chapter_id: 'chapter',
        title: 'Biến',
        topic: 'int',
        level: 'basic',
        content_type: 'lesson',
        word_count: 300,
      }),
    ).toMatchObject({
      ...lesson,
      content: lesson.content.trim(),
      model: 'qwen2.5:3b',
      estimated_duration_minutes: 2,
    });
    expect(calls[0].body.messages[1].content).toContain('Java 21/JVM');
  });
  it('does not call a configured paid provider when local fails unless explicitly opted in', async () => {
    const { url, calls } = await fixture(() => ({ status: 503 }));
    const config = configFor(url, {
      HUGGINGFACE_API_KEY: 'paid-key',
      OPENAI_API_KEY: 'paid-key',
      GEMINI_API_KEY: 'paid-key',
    });
    const error = await new TutorAiProvider(config)
      .answer('source', { mode: 'lesson', message: 'int?' })
      .catch((error) => error);
    expect(error.getResponse().error).toMatchObject({ code: 'AI_LOCAL_BUSY' });
    expect(calls).toHaveLength(1);
  });
  it('permits explicit cloud fallback while preserving the existing provider contract', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Cloud answer' } }],
          }),
        ),
      );
    vi.stubGlobal('fetch', fetch);
    const provider = new TutorAiProvider(
      configFor('http://localhost:11434', {
        AI_CLOUD_FALLBACK: 'true',
        HUGGINGFACE_API_KEY: 'test-only',
      }),
    );
    expect(
      await provider.answer('source', { mode: 'lesson', message: 'int?' }),
    ).toBe('Cloud answer');
    expect(fetch.mock.calls[1][0]).toContain('router.huggingface.co');
  });
});

const batchQuestion = (index: number, extra: Record<string, unknown> = {}) => ({
  ...question,
  content: `Kiến thức Java số ${index}?`,
  options: [
    ...question.options.map((option) => ({ ...option })),
    { option_text: 'Số thực', is_correct: false, order_index: 2 },
    { option_text: 'Đối tượng', is_correct: false, order_index: 3 },
  ],
  ...extra,
});
const batchAnswer = (questions: unknown[]) => ({
  data: answer(JSON.stringify({ questions })),
});
const generateBatch = (ai: AiService, count: number, sources?: string[]) =>
  (ai as any).callAuthoringProvider(
    'Original user request and synthetic teaching source.',
    count,
    'single_choice',
    'easy',
    sources,
  );

describe('Content Manager Ollama batches', () => {
  it.each([
    [1, [1]],
    [3, [3]],
    [5, [3, 2]],
    [7, [3, 3, 1]],
    [10, [3, 3, 3, 1]],
  ] as const)(
    'returns exactly %s questions using batches %s',
    async (count, sizes) => {
      let index = 0;
      const { url, calls } = await fixture((body) =>
        batchAnswer(
          Array.from(
            { length: body.format.properties.questions.minItems },
            () => batchQuestion(++index),
          ),
        ),
      );
      const ai = new AiService(configFor(url), {} as never);
      const questions = await generateBatch(ai, count);
      expect(questions).toHaveLength(count);
      expect(
        calls.map((call) => call.body.format.properties.questions.minItems),
      ).toEqual(sizes);
      expect(
        calls.every(
          (call) => call.body.format.properties.questions.maxItems <= 3,
        ),
      ).toBe(true);
      expect(
        new Set(questions.map((q: { content: string }) => q.content)).size,
      ).toBe(count);
    },
  );
  it.each(['multiple_choice', 'true_false', 'fill_in_blank'])(
    'preserves answer rules for %s and its per-batch schema',
    async (type) => {
      let index = 0;
      const { url, calls } = await fixture((body) =>
        batchAnswer(
          Array.from(
            { length: body.format.properties.questions.minItems },
            () => {
              const row = batchQuestion(++index, { question_type: type });
              if (type === 'multiple_choice') row.options[1].is_correct = true;
              if (type === 'true_false')
                row.options = [
                  { option_text: 'Đúng', is_correct: true, order_index: 0 },
                  { option_text: 'Sai', is_correct: false, order_index: 1 },
                ];
              if (type === 'fill_in_blank') row.options = [row.options[0]];
              return row;
            },
          ),
        ),
      );
      const ai = new AiService(configFor(url), {} as never);
      expect(
        await (ai as any).callAuthoringProvider(
          'Synthetic source',
          5,
          type,
          'easy',
        ),
      ).toHaveLength(5);
      expect(
        calls.map((call) => call.body.format.properties.questions.minItems),
      ).toEqual([3, 2]);
      if (type === 'true_false')
        expect(
          calls[0].body.format.properties.questions.items.properties.options.oneOf[0].prefixItems.map(
            (slot: any) => slot.properties.option_text.const,
          ),
        ).toEqual(['Đúng', 'Sai']);
    },
  );
  it.each([
    ['single_choice', 4, 1, 4],
    ['multiple_choice', 4, 2, 6],
    ['true_false', 2, 1, 2],
    ['fill_in_blank', 1, 1, 1],
  ] as const)(
    'constrains %s answer cardinality before generation',
    async (type, count, correct, combinations) => {
      const { url, calls } = await fixture(() =>
        batchAnswer([batchQuestion(1)]),
      );
      const ai = new AiService(configFor(url), {} as never);
      await (ai as any)
        .callAuthoringProvider('Synthetic source', 1, type, 'easy')
        .catch(() => {});
      const variants =
        calls[0].body.format.properties.questions.items.properties.options
          .oneOf;
      expect(variants).toHaveLength(combinations);
      const patterns = new Set<string>();
      for (const variant of variants) {
        expect(variant.minItems).toBe(count);
        expect(variant.maxItems).toBe(count);
        expect(variant.prefixItems).toHaveLength(count);
        const flags = variant.prefixItems.map(
          (slot: any) => slot.properties.is_correct.const,
        );
        expect(flags.filter(Boolean)).toHaveLength(correct);
        patterns.add(JSON.stringify(flags));
      }
      expect(patterns.size).toBe(combinations);
    },
  );
  it('keeps rejecting persistent invalid answer flags instead of choosing an answer for the model', async () => {
    const row = batchQuestion(1);
    row.options.forEach((option) => {
      option.is_correct = false;
    });
    const { url, calls } = await fixture(() => batchAnswer([row]));
    const ai = new AiService(configFor(url), {} as never);
    await expect(generateBatch(ai, 1)).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(2);
  });
  it('tells the retry about duplicate options without exposing their text in logs', async () => {
    let call = 0;
    const { url, calls } = await fixture(() => {
      const row = batchQuestion(1);
      if (++call === 1) row.options[1].option_text = row.options[0].option_text;
      return batchAnswer([row]);
    });
    const ai = new AiService(configFor(url), {} as never);
    expect(await generateBatch(ai, 1)).toHaveLength(1);
    expect(calls[1].body.messages.at(-1).content).toContain(
      'Options must not be duplicated',
    );
  });
  it('retries only the invalid-source batch and keeps allowed source IDs', async () => {
    let call = 0;
    const { url, calls } = await fixture((body) => {
      call++;
      const size = body.format.properties.questions.minItems;
      return batchAnswer(
        Array.from({ length: size }, (_, i) =>
          batchQuestion(call * 10 + i, {
            source_lesson_id: call === 2 ? 'foreign' : 'allowed',
          }),
        ),
      );
    });
    const ai = new AiService(configFor(url), {} as never);
    const questions = await generateBatch(ai, 5, ['allowed']);
    expect(questions).toHaveLength(5);
    expect(
      questions.every(
        (q: { source_lesson_id: string }) => q.source_lesson_id === 'allowed',
      ),
    ).toBe(true);
    expect(
      calls.map((call) => call.body.format.properties.questions.minItems),
    ).toEqual([3, 2, 2]);
    expect(calls[2].body.messages.at(-1).content).toContain('invalid_source');
  });
  it('rejects duplicates across batches, including differences in whitespace, case and trailing punctuation', async () => {
    let call = 0;
    const { url, calls } = await fixture(() => {
      call++;
      return batchAnswer(
        call === 1
          ? [batchQuestion(1), batchQuestion(2), batchQuestion(3)]
          : call === 2
            ? [
                batchQuestion(1, { content: '  KIẾN THỨC JAVA SỐ 1!  ' }),
                batchQuestion(4),
              ]
            : [batchQuestion(5)],
      );
    });
    const ai = new AiService(configFor(url), {} as never);
    const result = await generateBatch(ai, 5);
    expect(result.map((q: { content: string }) => q.content)).toEqual(
      [1, 2, 3, 4, 5].map((i) => batchQuestion(i).content),
    );
    expect(calls).toHaveLength(3);
    expect(
      calls.map((call) => call.body.format.properties.questions.minItems),
    ).toEqual([3, 2, 1]);
    expect(calls[2].body.messages.at(-1).content).toContain('duplicate_output');
  });
  it('never returns a partial set when the last batch is still duplicate after one retry', async () => {
    let call = 0;
    const { url, calls } = await fixture(() =>
      batchAnswer(
        ++call === 1
          ? [batchQuestion(1), batchQuestion(2), batchQuestion(3)]
          : [batchQuestion(1), batchQuestion(4)],
      ),
    );
    const ai = new AiService(configFor(url), {} as never);
    const error = await generateBatch(ai, 5).catch((error: unknown) => error);
    expect(error.getResponse().error).toMatchObject({
      code: 'AI_LOCAL_INVALID_OUTPUT',
    });
    expect(error.getResponse().error.message).toContain('5');
    expect(calls).toHaveLength(3);
  });
  it('rejects within-batch duplicates after at most two attempts', async () => {
    const { url, calls } = await fixture(() =>
      batchAnswer([batchQuestion(1), batchQuestion(1), batchQuestion(2)]),
    );
    const ai = new AiService(configFor(url), {} as never);
    await expect(generateBatch(ai, 3)).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(2);
  });
  it('repairs invalid answer counts without weakening validation', async () => {
    let call = 0;
    const { url, calls } = await fixture(() => {
      const row = batchQuestion(1);
      if (++call === 1) row.options[1].is_correct = true;
      return batchAnswer([row]);
    });
    const ai = new AiService(configFor(url), {} as never);
    const result = await generateBatch(ai, 1);
    expect(
      result[0].options.filter(
        (option: { is_correct: boolean }) => option.is_correct,
      ),
    ).toHaveLength(1);
    expect(calls).toHaveLength(2);
    expect(calls[1].body.messages.at(-1).content).toContain('invalid_options');
    expect(calls[1].body.messages.at(-1).content).toContain(
      'Invalid options for single_choice',
    );
  });
  it('rejects incorrect counts even when the model returns valid JSON', async () => {
    const { url, calls } = await fixture(() => batchAnswer([batchQuestion(1)]));
    const ai = new AiService(configFor(url), {} as never);
    await expect(generateBatch(ai, 5)).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(2);
    expect(calls[1].body.messages.at(-1).content).toContain('count_mismatch');
  });
  it('retries truncated output once before accepting a complete valid batch', async () => {
    let call = 0;
    const { url, calls } = await fixture(() =>
      ++call === 1
        ? {
            data: {
              done: true,
              done_reason: 'length',
              message: { content: '{"questions":[' },
            },
          }
        : batchAnswer([batchQuestion(1)]),
    );
    const ai = new AiService(configFor(url), {} as never);
    expect(await generateBatch(ai, 1)).toHaveLength(1);
    expect(calls).toHaveLength(2);
  });
  it('does not retry provider failures or invoke cloud in local-only mode', async () => {
    const { url, calls } = await fixture(() => ({ status: 503 }));
    const ai = new AiService(
      configFor(url, { GEMINI_API_KEY: 'must-not-be-called' }),
      {} as never,
    );
    const error = await generateBatch(ai, 5).catch((error: unknown) => error);
    expect(error.getResponse().error.code).toBe('AI_LOCAL_BUSY');
    expect(calls).toHaveLength(1);
  });
  it('logs only failure categories and counts, excluding source text and answer content', async () => {
    const warnings = vi
      .spyOn((await import('@nestjs/common')).Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const { url } = await fixture(() =>
      batchAnswer([
        batchQuestion(1, {
          content: 'SECRET_QUESTION',
          source_lesson_id: 'foreign',
        }),
      ]),
    );
    const ai = new AiService(configFor(url), {} as never);
    await expect(
      (ai as any).callAuthoringProvider(
        'SECRET_SOURCE',
        1,
        'single_choice',
        'easy',
        ['allowed'],
      ),
    ).rejects.toMatchObject({ status: 503 });
    const logs = JSON.stringify(warnings.mock.calls);
    expect(logs).toContain('invalid_source');
    expect(logs).not.toContain('SECRET_');
  });
  it('honors the total generation deadline while waiting for another local request', async () => {
    const { url, calls } = await fixture(() => ({ delay: 250 }));
    const provider = new OllamaProvider(configFor(url));
    const first = provider.generate(messages);
    const error = await provider
      .generate(messages, { deadline: Date.now() + 50 })
      .catch((error) => error);
    expect(error.getResponse().error.code).toBe('AI_LOCAL_TIMEOUT');
    await first;
    expect(calls).toHaveLength(1);
    expect(await provider.generate(messages)).toBe('Local answer');
  });
  it('stops at the shared deadline across successful and slow batches without retrying the timeout', async () => {
    let call = 0;
    const { url, calls } = await fixture((body) => ({
      ...batchAnswer(
        Array.from(
          { length: body.format.properties.questions.minItems },
          (_, i) => batchQuestion(call * 10 + i),
        ),
      ),
      delay: ++call === 1 ? 550 : 800,
    }));
    const ai = new AiService(
      configFor(url, { OLLAMA_AUTHORING_TIMEOUT_MS: '1000' }),
      {} as never,
    );
    const error = await generateBatch(ai, 5).catch((error: unknown) => error);
    expect(error.getResponse().error.code).toBe('AI_LOCAL_TIMEOUT');
    expect(calls).toHaveLength(2);
  });
  it('discards partial local results before an explicitly enabled cloud fallback', async () => {
    let call = 0;
    const { url } = await fixture(() =>
      batchAnswer(
        ++call === 1
          ? [batchQuestion(1), batchQuestion(2), batchQuestion(3)]
          : [batchQuestion(1), batchQuestion(4)],
      ),
    );
    const nativeFetch = globalThis.fetch;
    const cloudCalls: string[] = [];
    vi.stubGlobal('fetch', (input: string | URL, init: RequestInit) => {
      if (String(input).startsWith(url)) return nativeFetch(input, init);
      cloudCalls.push(String(input));
      return Promise.resolve(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    questions: [91, 92, 93, 94, 95].map((i) =>
                      batchQuestion(i),
                    ),
                  }),
                },
              },
            ],
          }),
        ),
      );
    });
    const ai = new AiService(
      configFor(url, {
        AI_CLOUD_FALLBACK: 'true',
        OPENAI_API_KEY: 'test-only',
      }),
      {} as never,
    );
    const result = await generateBatch(ai, 5);
    expect(result.map((q: { content: string }) => q.content)).toEqual(
      [91, 92, 93, 94, 95].map((i) => batchQuestion(i).content),
    );
    expect(cloudCalls).toHaveLength(1);
  });
});
