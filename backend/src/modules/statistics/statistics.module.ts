import { Module } from '@nestjs/common';
import { SupabaseModule } from '../../config/supabase.module.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { StatisticsController } from './statistics.controller.js';
import { StatisticsService } from './statistics.service.js';
import { AdminStatisticsController } from './admin-statistics.controller.js';
import { AdminStatisticsService } from './admin-statistics.service.js';

@Module({
  imports: [SupabaseModule],
  controllers: [StatisticsController, AdminStatisticsController],
  providers: [
    StatisticsService,
    AdminStatisticsService,
    JwtAuthGuard,
    RolesGuard,
  ],
})
export class StatisticsModule {}
