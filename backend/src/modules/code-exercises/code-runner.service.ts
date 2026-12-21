import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';

import { CsharpRunnerService } from './csharp-runner.service.js';
import { JavascriptRunnerService } from './javascript-runner.service.js';
import { JavaRunnerService } from './java-runner.service.js';
import { PythonRunnerService } from './python-runner.service.js';
import type { CodeRunResult } from './docker-code-runner.js';

export const CODE_LANGUAGES = ['csharp', 'javascript', 'java', 'python'] as const;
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
    private readonly java: JavaRunnerService,
    private readonly python: PythonRunnerService,
  ) {}

  run(
    code: string,
    stdin: string,
    language: CodeLanguage,
  ): Promise<CodeRunResult> {
    if (process.env.ENABLE_DOCKER_CODE_RUNNER === 'false') {
      throw new ServiceUnavailableException(
        'Chức năng chạy mã sẽ được bật lại khi máy chủ hỗ trợ Docker.',
      );
    }

    switch (language) {
      case 'csharp':
        return this.csharp.run(code, stdin);
      case 'javascript':
        return this.javascript.run(code, stdin);
      case 'python':
        return this.python.run(code, stdin);
      case 'java':
        return this.java.run(code, stdin);
      default:
        throw new BadRequestException('Ngôn ngữ lập trình không được hỗ trợ');
    }
  }
}
