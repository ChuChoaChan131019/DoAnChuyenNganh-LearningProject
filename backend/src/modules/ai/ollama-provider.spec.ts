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
