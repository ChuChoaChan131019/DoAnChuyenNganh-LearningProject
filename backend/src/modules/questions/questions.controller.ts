import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import {
  QuestionDto,
  RevokeQuestionApprovalDto,
  SubmitQuestionDto,
} from './dto/question.dto.js';
import { SaveAiDraftBatchDto } from './dto/ai-draft.dto.js';
import { QuestionsService } from './questions.service.js';
import { CourseLanguageQueryDto } from '../courses/dto/course-language-query.dto.js';

@Controller('api/v1')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('content_manager', 'admin')
export class QuestionsController {
  constructor(private readonly questionsService: QuestionsService) {}

  @Get('questions/catalog/courses')
  listCourses(@Query() query: CourseLanguageQueryDto) {
    return this.questionsService.listCourses(query.programming_language);
  }

  @Get('questions/catalog/courses/:id/chapters')
  listChapters(@Param('id') id: string) {
    return this.questionsService.listChapters(id);
  }

  @Get('chapters/:id/lessons')
  listLessons(@Param('id') id: string) {
    return this.questionsService.listLessons(id);
  }

  @Get('questions')
  listQuestions(@Query() filters: Record<string, string>) {
    return this.questionsService.listQuestions(filters);
  }

  @Get('questions/paged')
  listQuestionsPaged(@Query() filters: Record<string, string>) {
    return this.questionsService.listQuestionsPaged(filters);
  }

  @Get('questions/review-count')
  getPendingReviewCount() {
    return this.questionsService.countPendingReview();
  }

  @Get('questions/:id')
  getById(@Param('id') id: string) {
    return this.questionsService.getById(id);
  }

  @Get('questions/:id/history')
  getHistory(@Param('id') id: string) {
    return this.questionsService.getHistory(id);
  }

  @Post('questions')
  @Roles('content_manager')
  create(@Body() dto: QuestionDto, @Req() request: any) {
    return this.questionsService.create(dto, request.user.id);
  }

  @Post('questions/ai-drafts')
  @Roles('content_manager')
  saveAiDrafts(@Body() dto: SaveAiDraftBatchDto, @Req() request: any) {
    return this.questionsService.saveAiDrafts(dto, request.user.id);
  }

  @Put('questions/:id')
  @Roles('content_manager')
  update(
    @Param('id') id: string,
    @Body() dto: QuestionDto,
    @Req() request: any,
  ) {
    return this.questionsService.update(id, dto, request.user.id);
  }

  @Patch('questions/:id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() body: SubmitQuestionDto,
    @Req() request: any,
  ) {
    return this.questionsService.updateStatus(
      id,
      body.status,
      request.user.id,
      body.reason,
      body.expected_version,
    );
  }

  @Post('questions/:id/revoke-approval')
  revokeApproval(
    @Param('id') id: string,
    @Body() body: RevokeQuestionApprovalDto,
    @Req() request: any,
  ) {
    return this.questionsService.revokeApproval(
      id,
      request.user.id,
      body.reason,
      body.expected_version,
    );
  }

  @Delete('questions/:id')
  @Roles('content_manager')
  remove(@Param('id') id: string, @Req() request: any) {
    return this.questionsService.remove(id, request.user.id);
  }

  @Patch('questions/:id/restore')
  restore(@Param('id') id: string, @Req() request: any) {
    return this.questionsService.restore(id, request.user.id);
  }
}
