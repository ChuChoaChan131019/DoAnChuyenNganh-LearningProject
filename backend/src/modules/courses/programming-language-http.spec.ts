import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SupabaseService } from '../../config/supabase.service.js';
import { CoursesController } from './courses.controller.js';
import { CoursesService } from './courses.service.js';
import { CreateCourseDto } from './dto/create-course.dto.js';
import { CourseLanguageQueryDto } from './dto/course-language-query.dto.js';
import { QuestionsController } from '../questions/questions.controller.js';
import { PATH_METADATA } from '@nestjs/common/constants.js';

// HTTP + real guards/DTO/service. Supabase's token verifier and persistence are
// synthetic; this is not a claim that live Supabase JWT/RLS was tested.
describe('Language API authorization and old client compatibility', () => {
  let app: INestApplication;
  const inserted: Record<string, unknown>[] = [];
  const eq = vi.fn();
  const from = vi.fn((table: string) => {
    let record: Record<string, unknown> | undefined;
    let profileId: string | undefined;
    const builder: any = {
      select: () => builder,
      insert: (data: Record<string, unknown>) => {
        record = data;
        inserted.push(data);
        return builder;
      },
      eq: (key: string, value: string) => {
        eq(table, key, value);
        if (table === 'profiles') profileId = value;
        return builder;
      },
      order: () => builder,
      single: async () => ({
        data:
          table === 'profiles'
            ? {
                role: profileId,
                disabled_at:
                  profileId === 'disabled' ? new Date().toISOString() : null,
              }
            : { id: 'synthetic-course', ...record },
        error: null,
      }),
      // oxlint-disable-next-line unicorn/no-thenable
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return builder;
  });
  beforeAll(async () => {
    Reflect.defineMetadata(
      'design:paramtypes',
      [CoursesService],
      CoursesController,
    );
    Reflect.defineMetadata(
      'design:paramtypes',
      [CreateCourseDto, Object],
      CoursesController.prototype,
      'create',
    );
    Reflect.defineMetadata(
      'design:paramtypes',
      [CourseLanguageQueryDto],
      CoursesController.prototype,
      'findAll',
    );
    const module = await Test.createTestingModule({
      controllers: [CoursesController],
      providers: [
        CoursesService,
        {
          provide: SupabaseService,
          useValue: {
            getClient: () => ({
              from,
              auth: {
                getUser: async (token: string) => ({
                  data: {
                    user: [
                      'content_manager',
                      'admin',
                      'learner',
                      'disabled',
                    ].includes(token)
                      ? { id: token }
                      : null,
                  },
                  error: null,
                }),
              },
            }),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });
  const body = { title: 'Synthetic course', slug: 'synthetic-course' };
  it.each([undefined, 'invalid', 'disabled'])(
    'rejects missing/invalid/disabled identity %s',
    async (token) => {
      const r = request(app.getHttpServer()).post('/api/v1/courses').send(body);
      if (token) r.set('Authorization', `Bearer ${token}`);
      expect((await r).status).toBe(401);
    },
  );
  it.each(['learner', 'admin'])(
    'preserves existing create authorization for %s',
    async (role) => {
      expect(
        (
          await request(app.getHttpServer())
            .post('/api/v1/courses')
            .set('Authorization', `Bearer ${role}`)
            .send({ ...body, programming_language: 'java' })
        ).status,
      ).toBe(403);
    },
  );
  it('allows Content Manager Python and Java courses and defaults an old client to Csharp', async () => {
    for (const language of [undefined, 'java', 'python']) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', 'Bearer content_manager')
        .send({
          ...body,
          ...(language ? { programming_language: language } : {}),
        });
      expect(response.status).toBe(201);
      expect(response.body.programming_language).toBe(language ?? 'csharp');
      expect(inserted.at(-1)?.status).toBe('draft');
    }
  });
  it.each([null, 'ruby'])(
    'rejects invalid HTTP metadata %j before writing',
    async (value) => {
      const before = inserted.length;
      const response = await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', 'Bearer content_manager')
        .send({ ...body, programming_language: value });
      expect(response.status).toBe(400);
      expect(inserted).toHaveLength(before);
    },
  );
  it.each(['admin', 'content_manager'])(
    'allows %s to filter management courses',
    async (role) => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/courses?programming_language=java')
        .set('Authorization', `Bearer ${role}`);
      expect(response.status).toBe(200);
      expect(eq).toHaveBeenCalledWith(
        'courses',
        'programming_language',
        'java',
      );
    },
  );
  it('removes the two duplicate controller routes while retaining canonical course routes', () => {
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        QuestionsController.prototype.listCourses,
      ),
    ).toBe('questions/catalog/courses');
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        QuestionsController.prototype.listChapters,
      ),
    ).toBe('questions/catalog/courses/:id/chapters');
    expect(
      Reflect.getMetadata(PATH_METADATA, CoursesController.prototype.findAll),
    ).toBe('/');
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        CoursesController.prototype.findChapters,
      ),
    ).toBe(':courseId/chapters');
  });
});
