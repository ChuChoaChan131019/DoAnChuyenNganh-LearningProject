import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { CourseRequestsService } from './course-requests.service.js';
import { CreateCourseRequestCommentDto, CreateCourseRequestDto, UpdateCourseRequestCommentStatusDto, UpdateCourseRequestStatusDto } from './course-requests.dto.js';

@Controller('api/v1/course-requests')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('learner', 'admin')
export class CourseRequestsController {
  constructor(private readonly service: CourseRequestsService) {}

  @Get()
  list(@Req() req: any, @Query('page') page?: string, @Query('search') search?: string,
    @Query('sort') sort?: string, @Query('status') status?: string) {
    return this.service.list(req.user.id, req.user.role, { page, search, sort, status });
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.detail(id, req.user.id, req.user.role);
  }

  @Post()
  @Roles('learner')
  create(@Body() dto: CreateCourseRequestDto, @Req() req: any) {
    return this.service.create(dto, req.user.id);
  }

  @Put(':id/vote')
  @Roles('learner')
  vote(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.vote(id, req.user.id, true);
  }

  @Delete(':id/vote')
  @Roles('learner')
  unvote(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.vote(id, req.user.id, false);
  }

  @Get(':id/comments')
  comments(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Query('page') page?: string) {
    return this.service.comments(id, req.user.role, page);
  }

  @Post(':id/comments')
  comment(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCourseRequestCommentDto, @Req() req: any) {
    return this.service.comment(id, req.user.id, req.user.role, dto);
  }

  @Patch(':id/status')
  @Roles('admin')
  status(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCourseRequestStatusDto) {
    return this.service.setStatus(id, dto.status);
  }

  @Patch('comments/:id/status')
  @Roles('admin')
  commentStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCourseRequestCommentStatusDto) {
    return this.service.setCommentStatus(id, dto.status);
  }
}
