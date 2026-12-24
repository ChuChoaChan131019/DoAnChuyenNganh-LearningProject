import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type LocalMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};
export type LocalOptions = {
  schema?: object;
  maxTokens?: number;
  deadline?: number;
};

/** One bounded queue shared by every AI flow using the application's ConfigService. */
export class OllamaProvider {
  private active = false;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly config: ConfigService) {}

  private flag(key: string): boolean {
    return ['true', '1'].includes(String(this.config.get(key)).toLowerCase());
  }

  get enabled(): boolean {
    return this.flag('OLLAMA_ENABLED');
  }
  get cloudFallback(): boolean {
    return !this.enabled || this.flag('AI_CLOUD_FALLBACK');
  }
  get model(): string {
    return this.config.get<string>('OLLAMA_MODEL')?.trim() || 'qwen2.5:3b';
  }

  private number(
    key: string,
    fallback: number,
    min: number,
    max: number,
  ): number {
    const value = Number(this.config.get(key));
    return Number.isFinite(value) && value >= min
      ? Math.min(Math.floor(value), max)
      : fallback;
  }

  error(code: string): ServiceUnavailableException {
    const messages: Record<string, string> = {
      AI_LOCAL_BUSY: 'AI local đang xử lý yêu cầu khác. Vui lòng thử lại sau.',
      AI_LOCAL_TIMEOUT:
        'AI local phản hồi quá chậm. Hãy giảm số câu hỏi hoặc độ dài nội dung rồi thử lại.',
      AI_LOCAL_MODEL_MISSING:
        'Chưa tải model AI local. Hãy chạy ollama pull với model đã cấu hình.',
      AI_LOCAL_INVALID_OUTPUT:
        'AI local trả nội dung chưa hợp lệ. Vui lòng thử lại hoặc giảm số câu hỏi.',
      AI_LOCAL_CONTEXT_LIMIT:
        'Ngữ cảnh quá dài cho AI local. Hãy chọn một bài học hoặc phạm vi nhỏ hơn.',
      AI_LOCAL_CONFIGURATION:
        'Cấu hình AI local không hợp lệ. Hãy kiểm tra URL và model Ollama.',
      AI_LOCAL_UNAVAILABLE:
        'Không kết nối được AI local. Hãy kiểm tra Ollama đang chạy.',
    };
    return new ServiceUnavailableException({
      error: { code, message: messages[code] || messages.AI_LOCAL_UNAVAILABLE },
    });
  }

  failure(error: unknown): ServiceUnavailableException {
    if (error instanceof ServiceUnavailableException) return error;
    if (error instanceof SyntaxError)
      return this.error('AI_LOCAL_INVALID_OUTPUT');
    if (
      error instanceof Error &&
      ['TimeoutError', 'AbortError'].includes(error.name)
    )
      return this.error('AI_LOCAL_TIMEOUT');
    return this.error('AI_LOCAL_UNAVAILABLE');
  }

  private endpoint(): string {
    try {
      const url = new URL(
        this.config.get<string>('OLLAMA_BASE_URL') || 'http://127.0.0.1:11434',
      );
      const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(
        url.hostname,
      );
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== '/' ||
        (!loopback && !this.flag('OLLAMA_ALLOW_REMOTE')) ||
        !/^[a-zA-Z0-9._:/-]{1,160}$/.test(this.model) ||
        /cloud/i.test(this.model)
      )
        throw new Error();
      return new URL('/api/chat', url).href;
    } catch {
      throw this.error('AI_LOCAL_CONFIGURATION');
    }
  }

  private async acquire(deadline?: number): Promise<void> {
    if (!this.active) {
      this.active = true;
      return;
    }
    const maxQueue = this.number('OLLAMA_MAX_QUEUE', 3, 0, 10);
    if (this.waiting.length >= maxQueue) throw this.error('AI_LOCAL_BUSY');
    await new Promise<void>((resolve, reject) => {
      const grant = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(
        () => {
          const index = this.waiting.indexOf(grant);
          if (index >= 0) this.waiting.splice(index, 1);
          reject(
            this.error(
              deadline !== undefined && Date.now() >= deadline
                ? 'AI_LOCAL_TIMEOUT'
                : 'AI_LOCAL_BUSY',
            ),
          );
        },
        Math.min(
          this.number('OLLAMA_QUEUE_TIMEOUT_MS', 20000, 100, 60000),
          deadline === undefined
            ? Infinity
            : Math.max(1, deadline - Date.now()),
        ),
      );
      this.waiting.push(grant);
    });
  }

  private release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.active = false;
  }

  async generate(
    messages: LocalMessage[],
    options: LocalOptions = {},
  ): Promise<string> {
    if (!this.enabled) throw this.error('AI_LOCAL_CONFIGURATION');
    const url = this.endpoint();
    if (
      messages.reduce((n, message) => n + message.content.length, 0) >
      this.number('OLLAMA_MAX_INPUT_CHARS', 30000, 1000, 60000)
    )
      throw this.error('AI_LOCAL_CONTEXT_LIMIT');
    if (options.deadline !== undefined && Date.now() >= options.deadline)
      throw this.error('AI_LOCAL_TIMEOUT');
    await this.acquire(options.deadline);
    try {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(
          Math.max(
            1,
            Math.min(
              this.number('OLLAMA_TIMEOUT_MS', 180000, 100, 300000),
              options.deadline === undefined
                ? Infinity
                : options.deadline - Date.now(),
            ),
          ),
        ),
        body: JSON.stringify({
          model: this.model,
          messages,
          stream: false,
          think: false,
          keep_alive: '10m',
          ...(options.schema ? { format: options.schema } : {}),
          options: {
            temperature: options.schema ? 0.1 : 0.2,
            num_ctx: this.number('OLLAMA_NUM_CTX', 8192, 2048, 16384),
            num_predict: Math.min(options.maxTokens ?? 1000, 8000),
          },
        }),
      });
      if (!response.ok)
        throw this.error(
          response.status === 404
            ? 'AI_LOCAL_MODEL_MISSING'
            : response.status === 429 || response.status === 503
              ? 'AI_LOCAL_BUSY'
              : 'AI_LOCAL_UNAVAILABLE',
        );
      const data = (await response.json()) as {
        done?: boolean;
        done_reason?: string;
        message?: { content?: unknown };
      };
      if (
        data.done !== true ||
        data.done_reason === 'length' ||
        typeof data.message?.content !== 'string' ||
        !data.message.content.trim()
      )
        throw this.error('AI_LOCAL_INVALID_OUTPUT');
      return data.message.content.trim();
    } catch (error) {
      throw this.failure(error);
    } finally {
      this.release();
    }
  }
}

const instances = new WeakMap<ConfigService, OllamaProvider>();
export function localAi(config: ConfigService): OllamaProvider {
  let provider = instances.get(config);
  if (!provider) {
    provider = new OllamaProvider(config);
    instances.set(config, provider);
  }
  return provider;
}
