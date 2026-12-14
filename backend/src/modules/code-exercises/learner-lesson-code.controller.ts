import { Body, Controller, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { requireCourseCapability } from '../../common/programming-language.js';
import { SupabaseService } from '../../config/supabase.service.js';
import { CodeRunnerService } from './code-runner.service.js';
import { RunCsharpDto } from './dto/run-csharp.dto.js';

@Controller('api/v1/learner/courses')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('learner')
export class LearnerLessonCodeController {
  constructor(private readonly supabase: SupabaseService, private readonly runner: CodeRunnerService) {}

  @Post(':slug/lessons/:lessonId/run')
  async run(@Param('slug') slug: string, @Param('lessonId', ParseUUIDPipe) lessonId: string, @Body() body: RunCsharpDto) {
    const db = this.supabase.getClient();
    const lesson = await db.from('lessons').select('id,chapter_id').eq('id',lessonId).eq('status','published').maybeSingle();
    if (lesson.error || !lesson.data) throw new NotFoundException('Bài học không khả dụng');
    const chapter = await db.from('chapters').select('id,course_id').eq('id',lesson.data.chapter_id).eq('status','published').maybeSingle();
    if (chapter.error || !chapter.data) throw new NotFoundException('Bài học không khả dụng');
    const course = await db.from('courses').select('id,programming_language').eq('id',chapter.data.course_id).eq('slug',slug).eq('status','published').maybeSingle();
    if (course.error || !course.data) throw new NotFoundException('Bài học không khả dụng');
    const language = requireCourseCapability(course.data.programming_language);
    // Lesson runs never grade or record exercise completion. No client language.
    return this.runner.run(body.code,body.stdin ?? '',language);
  }
}
