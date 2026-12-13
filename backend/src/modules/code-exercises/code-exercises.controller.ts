import { parseExecutionLanguage, parseProgrammingLanguage } from '../../common/programming-language.js';
import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';

import { CodeExercisesService } from './code-exercises.service.js';
import {
  SaveCodeExerciseDto,
  UpdateCodeExerciseDto,
} from './dto/save-code-exercise.dto.js';
import { CheckCodeExerciseDto } from './dto/check-code-exercise.dto.js';
import { CodeExercisePublishService } from './code-exercise-publish.service.js';

@Controller('api/v1/code-exercises')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('content_manager', 'admin')
export class CodeExercisesController {
  constructor(
    private readonly service: CodeExercisesService,
    private readonly publishService: CodeExercisePublishService,
  ) {}

  // GET /api/v1/code-exercises
  @Get()
  findAll(
    @Req() req: any,
    @Query('lesson_id') lessonId?: string,
    @Query('search') search?: string,
    @Query('programming_language') language?: string,
    @Query('language') executionLanguage?: string,
    @Query('course_programming_language') courseLanguage?: string,
  ) {
    if (language !== undefined && executionLanguage !== undefined && language !== executionLanguage) {
      throw new BadRequestException('Bộ lọc ngôn ngữ mâu thuẫn.');
    }
    return this.service.findAll(req.user, lessonId, search,
      parseExecutionLanguage(executionLanguage ?? language), parseProgrammingLanguage(courseLanguage));
  }

  // GET /api/v1/code-exercises/:id
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.findOne(id, req.user);
  }

  // POST /api/v1/code-exercises
  @Post()
  create(@Body() dto: SaveCodeExerciseDto, @Req() req: any) {
    return this.service.create(dto, req.user);
  }

  // PUT /api/v1/code-exercises/:id/draft
  @Put(':id/draft')
  updateDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCodeExerciseDto,
    @Req() req: any,
  ) {
    return this.service.updateDraft(id, dto, req.user);
  }

  // POST /api/v1/code-exercises/:id/copy
  @Post(':id/copy')
  copy(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.copy(id, req.user);
  }

  // DELETE /api/v1/code-exercises/:id
  // Thực tế là soft delete (archive)
  @Delete(':id')
  archive(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.archive(id, req.user);
  }

  @Post(':id/validate')
  validateDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckCodeExerciseDto,
    @Req() req: any,
  ) {
    return this.publishService.validate(id, req.user, dto.edit_version);
  }

  @Post(':id/publish')
  publishDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckCodeExerciseDto,
    @Req() req: any,
  ) {
    return this.publishService.publish(id, req.user, dto.edit_version);
  }
}
