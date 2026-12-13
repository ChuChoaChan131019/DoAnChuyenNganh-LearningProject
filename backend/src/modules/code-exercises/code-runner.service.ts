import { BadRequestException, Injectable } from '@nestjs/common';

import { CsharpRunnerService } from './csharp-runner.service.js';
import { JavascriptRunnerService } from './javascript-runner.service.js';
import type { CodeRunResult } from './docker-code-runner.js';

export const CODE_LANGUAGES = ['csharp', 'javascript'] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export function isCodeLanguage(value: unknown): value is CodeLanguage {
  return (CODE_LANGUAGES as readonly unknown[]).includes(value);
}

/**
 * Chọn sandbox theo ngôn ngữ của bài thực hành.
 * Ngôn ngữ luôn lấy từ dữ liệu bài trên server, không lấy từ trình duyệt.
 */
@Injectable()
export class CodeRunnerService {
  constructor(
    private readonly csharp: CsharpRunnerService,
    private readonly javascript: JavascriptRunnerService,
  ) {}

  run(
    code: string,
    stdin: string,
    language: CodeLanguage,
  ): Promise<CodeRunResult> {
    switch (language) {
      case 'csharp':
        return this.csharp.run(code, stdin);
      case 'javascript':
        return this.javascript.run(code, stdin);
      default:
        throw new BadRequestException('Ngôn ngữ lập trình không được hỗ trợ');
    }
  }
}
