import { BadRequestException, ConflictException } from '@nestjs/common';

export enum ProgrammingLanguage {
  CSHARP = 'csharp',
  JAVASCRIPT = 'javascript',
  JAVA = 'java',
  PYTHON = 'python',
}

export enum ExecutionLanguage {
  CSHARP = 'csharp',
  JAVASCRIPT = 'javascript',
  JAVA = 'java',
  PYTHON = 'python',
}

export function parseExecutionLanguage(value: unknown): ExecutionLanguage | undefined {
  if (value === undefined) return undefined;
  if (!Object.values(ExecutionLanguage).includes(value as ExecutionLanguage)) {
    throw new BadRequestException('Ngôn ngữ thực thi phải là csharp, javascript, java hoặc python.');
  }
  return value as ExecutionLanguage;
}

export function requireRunnableExecutionLanguage(value: unknown): ExecutionLanguage {
  const language = parseExecutionLanguage(value);
  if (language === undefined) {
    throw new ConflictException('Thiếu metadata ngôn ngữ thực thi của revision.');
  }
  return language;
}

export function parseProgrammingLanguage(
  value: unknown,
): ProgrammingLanguage | undefined {
  if (value === undefined) return undefined;
  if (
    value !== ProgrammingLanguage.CSHARP &&
    value !== ProgrammingLanguage.JAVASCRIPT &&
    value !== ProgrammingLanguage.JAVA &&
    value !== ProgrammingLanguage.PYTHON
  ) {
    throw new BadRequestException('Ngôn ngữ phải là csharp, javascript, java hoặc python.');
  }
  return value;
}

/** Use server-side course/revision metadata, never a learner's runner choice. */
export function requireCourseCapability(value: unknown): ProgrammingLanguage {
  const language = parseProgrammingLanguage(value);
  if (!language) throw new ConflictException('Thiếu metadata ngôn ngữ khóa học.');
  return language;
}
