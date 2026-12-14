import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AdminStatisticsService } from './admin-statistics.service.js';

@Controller('api/v1/admin/statistics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminStatisticsController {
  constructor(private readonly statistics: AdminStatisticsService) {}

  private parseDays(value?: string): 7 | 30 | 90 {
    if (value === undefined) return 30;
    if (value !== '7' && value !== '30' && value !== '90') {
      throw new BadRequestException('Khoảng thời gian phải là 7, 30 hoặc 90 ngày');
    }
    return Number(value) as 7 | 30 | 90;
  }

  @Get()
  getAll(@Query('days') days?: string) {
    return this.statistics.get(this.parseDays(days));
  }

  @Get('overview')
  async overview(@Query('days') days?: string) {
    const data = await this.statistics.get(this.parseDays(days));
    return { days: data.days, generated_at: data.generated_at, overview: data.overview, activity: data.activity };
  }

  @Get('courses')
  async courses(@Query('days') days?: string) {
    const data = await this.statistics.get(this.parseDays(days));
    return { days: data.days, generated_at: data.generated_at, courses: data.courses };
  }

  @Get('quizzes')
  async quizzes(@Query('days') days?: string) {
    const data = await this.statistics.get(this.parseDays(days));
    return { days: data.days, generated_at: data.generated_at, quizzes: data.quizzes };
  }
}
