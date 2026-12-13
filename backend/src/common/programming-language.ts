import { BadRequestException, ConflictException } from '@nestjs/common';

export enum ProgrammingLanguage {
  CSHARP = 'csharp',
  JAVA = 'java',
}

export enum ExecutionLanguage {
  CSHARP = 'csharp',
  JAVASCRIPT = 'javascript',
  JAVA = 'java',
}

export function parseExecutionLanguage(value: unknown): ExecutionLanguage | undefined {
  if (value === undefined) return undefined;
  if (!Object.values(ExecutionLanguage).includes(value as ExecutionLanguage)) {
    throw new BadRequestException('Ngôn ngữ thực thi phải là csharp, javascript hoặc java.');
  }
  return value as ExecutionLanguage;
}

export function requireRunnableExecutionLanguage(value: unknown): 'csharp' | 'javascript' {
  const language = parseExecutionLanguage(value);
  if (language === undefined || language === ExecutionLanguage.JAVA) {
    throw new ConflictException('Ngôn ngữ thực thi chưa khả dụng; Java chỉ hỗ trợ bản nháp trong giai đoạn 2.');
  }
  return language;
}

export function parseProgrammingLanguage(
  value: unknown,
): ProgrammingLanguage | undefined {
  if (value === undefined) return undefined;
  if (
    value !== ProgrammingLanguage.CSHARP &&
    value !== ProgrammingLanguage.JAVA
  ) {
    throw new BadRequestException('Ngôn ngữ phải là csharp hoặc java.');
  }
  return value;
}

/** Use server-side course/revision metadata, never a learner's runner choice. */
export function requireCsharpCapability(value: unknown): void {
  if (value !== ProgrammingLanguage.CSHARP) {
    throw new ConflictException(
      'Java chỉ hỗ trợ bản nháp trong giai đoạn 2; chức năng này chưa khả dụng.',
    );
  }
}
