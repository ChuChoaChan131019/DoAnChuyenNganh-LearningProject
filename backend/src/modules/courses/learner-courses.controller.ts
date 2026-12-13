import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CourseLanguageQueryDto } from './dto/course-language-query.dto.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { CoursesService } from './courses.service.js';

@Controller('api/v1/learner/courses')
@UseGuards(JwtAuthGuard)
export class LearnerCoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  findCourses(@Query() query: CourseLanguageQueryDto) {
    return this.coursesService.findLearnerCourses(query.programming_language);
  }

  @Get(':slug/lessons')
  findLessons(@Param('slug') slug: string) {
    return this.coursesService.findLearnerLessons(slug);
  }
}
