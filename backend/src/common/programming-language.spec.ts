import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  ProgrammingLanguage,
  parseProgrammingLanguage,
  requireCourseCapability,
} from './programming-language.js';
import { CreateCourseDto } from '../modules/courses/dto/create-course.dto.js';
import { UpdateCourseDto } from '../modules/courses/dto/update-course.dto.js';
import { CourseLanguageQueryDto } from '../modules/courses/dto/course-language-query.dto.js';

describe('Programming language API contract', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  it.each([null, '', 'C#', 'Java', 'ruby', ['java']])(
    'rejects invalid language %j even when optional',
    async (value) => {
      expect(() => parseProgrammingLanguage(value)).toThrow();
      for (const metatype of [
        CreateCourseDto,
        UpdateCourseDto,
        CourseLanguageQueryDto,
      ]) {
        const body =
          metatype === CreateCourseDto
            ? {
                title: 'A course',
                slug: 'a-course',
                programming_language: value,
              }
            : { programming_language: value };
        await expect(
          pipe.transform(body, { type: 'body', metatype }),
        ).rejects.toMatchObject({ status: 400 });
      }
    },
  );
  it.each([undefined, ProgrammingLanguage.CSHARP, ProgrammingLanguage.JAVASCRIPT, ProgrammingLanguage.JAVA, ProgrammingLanguage.PYTHON])(
    'accepts omitted or supported metadata %j',
    async (value) => {
      expect(parseProgrammingLanguage(value)).toBe(value);
      await expect(
        pipe.transform(
          {
            title: 'A course',
            slug: 'a-course',
            ...(value ? { programming_language: value } : {}),
          },
          { type: 'body', metatype: CreateCourseDto },
        ),
      ).resolves.toBeInstanceOf(CreateCourseDto);
    },
  );
  it.each([undefined, null, 'unknown'])(
    'fails closed before selecting a runner for %j',
    (value) => {
      expect(() => requireCourseCapability(value)).toThrow();
    },
  );
  it.each(['csharp','javascript','java','python'])('supports course capability %s', language => expect(requireCourseCapability(language)).toBe(language));
});
