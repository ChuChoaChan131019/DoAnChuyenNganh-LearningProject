import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiService } from './ai.service.js';

const question = {
  content: 'Biến dùng để làm gì?',
  question_type: 'single_choice',
  difficulty: 'easy',
  explanation: 'Biến lưu giá trị.',
  options: [
    { option_text: 'Lưu giá trị', is_correct: true, order_index: 0 },
    { option_text: 'Biên dịch', is_correct: false, order_index: 1 },
  ],
};
const questions = Array.from({ length: 3 }, (_, i) => ({
  ...question,
  content: `Câu ${i + 1}`,
}));
const success = () =>
  new Response(
    JSON.stringify({
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              { thought: true, text: 'internal thought' },
              { text: JSON.stringify({ questions }).slice(0, 50) },
              { text: JSON.stringify({ questions }).slice(50) },
            ],
          },
        },
      ],
    }),
    { status: 200 },
  );
const create = (overrides: Record<string, string> = {}) => {
  const values = {
    GEMINI_API_KEY: 'fixture-only',
    AI_PRACTICE_MODEL: 'primary-model',
    AI_PRACTICE_GEMINI_FALLBACK_MODELS: 'fallback-model',
    ...overrides,
  };
  return new AiService(
    { get: (key: string) => values[key as keyof typeof values] } as never,
    {} as never,
  );
};
describe('Gemini Learner practice generation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('uses configured models, sends exact count/difficulty schema and reads all non-thought parts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(success());
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      create().generatePracticeQuestions(
        undefined,
        3,
        'Bài học về biến',
        'easy',
      ),
    ).resolves.toHaveLength(3);
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      expect.stringContaining('primary-model:generateContent'),
      expect.stringContaining('fallback-model:generateContent'),
    ]);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(
      body.generationConfig.responseJsonSchema.properties.questions,
    ).toMatchObject({ minItems: 3, maxItems: 3 });
    expect(
      body.generationConfig.responseJsonSchema.properties.questions.items
        .properties.difficulty.enum,
    ).toEqual(['easy']);
  });

  it('rejects truncated output even if its text is valid JSON', async () => {
    const truncated = new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason: 'MAX_TOKENS',
            content: { parts: [{ text: JSON.stringify({ questions }) }] },
          },
        ],
      }),
      { status: 200 },
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(truncated)
      .mockResolvedValueOnce(success());
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      create().generatePracticeQuestions(undefined, 3, 'Bài học', 'easy'),
    ).resolves.toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects the wrong difficulty and tries the fallback', async () => {
    const wrong = new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    questions: questions.map((q) => ({
                      ...q,
                      difficulty: 'hard',
                    })),
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200 },
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(wrong)
      .mockResolvedValueOnce(success());
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      create().generatePracticeQuestions(undefined, 3, 'Bài học', 'easy'),
    ).resolves.toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('limits all model attempts to a shared deadline', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T00:00:00Z'));
    const fetchMock = vi.fn(async () => {
      vi.setSystemTime(Date.now() + 60_000);
      throw new DOMException('timeout', 'TimeoutError');
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      create({ OPENAI_API_KEY: 'fixture-only' }).generatePracticeQuestions(
        undefined,
        3,
        'Bài học',
      ),
    ).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
