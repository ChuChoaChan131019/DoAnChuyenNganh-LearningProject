import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../../config/supabase.service.js';

export interface AdminStatistics {
  days: 7 | 30 | 90;
  generated_at: string;
  overview: { total_learners: number; active_accounts: number; disabled_accounts: number; active_learners: number; started_learners: number; completed_learners: number };
  activity: { date: string; learners: number }[];
  courses: { id: string; title: string; slug: string; total_units: number; started: number; completed: number; completion_rate: number }[];
  quizzes: { id: string; title: string; course_id: string; course_title: string; participants: number; passed: number; pass_rate: number; average_score: number }[];
}

@Injectable()
export class AdminStatisticsService {
  constructor(private readonly supabase: SupabaseService) {}

  async get(days: 7 | 30 | 90): Promise<AdminStatistics> {
    const { data, error } = await this.supabase.getClient().rpc('admin_learning_statistics', { p_days: days });
    if (error || !data) {
      throw new InternalServerErrorException('Không thể tải thống kê học tập');
    }
    return data as AdminStatistics;
  }
}
