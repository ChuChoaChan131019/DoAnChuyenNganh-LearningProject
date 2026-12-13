import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiService } from './ai.service.js';

const question = {
  content: 'Biến trong C# dùng để làm gì?',
  question_type: 'single_choice',
  difficulty: 'easy',
  explanation: 'Biến lưu trữ một giá trị có kiểu.',
  options: [
    { option_text: 'Lưu giá trị', is_correct: true, order_index: 0 },
    { option_text: 'Biên dịch mã', is_correct: false, order_index: 1 },
  ],
};
const success = () =>
  new Response(
    JSON.stringify({
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [{ text: JSON.stringify({ questions: [question] }) }],
          },
        },
      ],
    }),
    { status: 200 },
  );
const overload = () =>
  new Response(
    JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE' } }),
    { status: 503, headers: { 'Retry-After': '60' } },
  );
function service(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    GEMINI_API_KEY: 'fixture-gemini',
    OPENAI_API_KEY: 'fixture-openai',
    AI_QUESTION_MODEL: 'busy-model',
    AI_QUESTION_GEMINI_FALLBACK_MODELS: 'healthy-model',
    ...overrides,
  };
  return new AiService(
    { get: (key: string) => values[key] } as never,
    {} as never,
  );
}
function generate(ai: AiService) {
  // Exercise exactly the same provider/parser path without source database setup.
  return (
    ai as unknown as {
      callAuthoringProvider: (
        prompt: string,
        count: number,
        type: string,
        difficulty: string,
      ) => Promise<unknown>;
    }
  ).callAuthoringProvider('C# variables source', 1, 'single_choice', 'easy');
}

describe('question model fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('uses a second Gemini model after 503 and keeps cooldown scoped to the failed model', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(overload())
      .mockResolvedValueOnce(success())
      .mockResolvedValueOnce(success());
    vi.stubGlobal('fetch', fetchMock);
    const ai = service();
    await expect(generate(ai)).resolves.toEqual([question]);
    await expect(generate(ai)).resolves.toEqual([question]);
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      expect.stringContaining('busy-model:generateContent'),
      expect.stringContaining('healthy-model:generateContent'),
      expect.stringContaining('healthy-model:generateContent'),
    ]);
  });

  it('deduplicates model aliases and bounds fallback calls before OpenAI', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(overload())
      .mockResolvedValueOnce(overload())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: { content: JSON.stringify({ questions: [question] }) },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const ai = service({
      AI_QUESTION_GEMINI_FALLBACK_MODELS:
        ' models/busy-model, healthy-model,third-model,healthy-model ',
    });
    await expect(generate(ai)).resolves.toEqual([question]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe(
      'https://api.openai.com/v1/chat/completions',
    );
    expect(
      fetchMock.mock.calls.every(
        (call) => !String(call[0]).includes('third-model'),
      ),
    ).toBe(true);
  });

  it('does not accept malformed generated questions from a healthy HTTP endpoint', async () => {
    const invalid = new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"questions":[]}' }] } }],
      }),
      { status: 200 },
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(invalid).mockResolvedValueOnce(success()),
    );
    await expect(generate(service())).resolves.toEqual([question]);
  });

  it('enforces total deadline across models instead of applying a fresh budget to every call', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T00:00:00Z'));
    const fetchMock = vi.fn(async () => {
      vi.setSystemTime(Date.now() + 5000);
      throw new DOMException('timed out', 'TimeoutError');
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      generate(service({ AI_QUESTION_TOTAL_TIMEOUT_MS: '5000' })),
    ).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reads Google symbolic error status when numeric code is present', async () => {
    const ai = service();
    const warn = vi.spyOn(
      (ai as unknown as { logger: { warn: (message: string) => void } }).logger,
      'warn',
    );
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(overload())
        .mockResolvedValueOnce(success()),
    );
    await expect(generate(ai)).resolves.toEqual([question]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('code=UNAVAILABLE'),
    );
    warn.mockRestore();
  });
});
