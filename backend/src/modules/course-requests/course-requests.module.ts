import { Module } from '@nestjs/common';
import { SupabaseModule } from '../../config/supabase.module.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { CourseRequestsController } from './course-requests.controller.js';
import { CourseRequestsService } from './course-requests.service.js';

@Module({
  imports: [SupabaseModule],
  controllers: [CourseRequestsController],
  providers: [CourseRequestsService, JwtAuthGuard, RolesGuard],
})
export class CourseRequestsModule {}
