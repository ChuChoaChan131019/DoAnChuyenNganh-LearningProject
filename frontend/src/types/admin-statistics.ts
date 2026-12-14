export type StatisticsDays = 7 | 30 | 90;
export interface StatisticsOverview {
  days: StatisticsDays;
  generated_at: string;
  overview: { total_learners: number; active_accounts: number; disabled_accounts: number; active_learners: number; started_learners: number; completed_learners: number };
  activity: { date: string; learners: number }[];
}
export interface StatisticsCourses {
  days: StatisticsDays;
  generated_at: string;
  courses: { id: string; title: string; slug: string; total_units: number; started: number; completed: number; completion_rate: number }[];
}
export interface StatisticsQuizzes {
  days: StatisticsDays;
  generated_at: string;
  quizzes: { id: string; title: string; course_id: string; course_title: string; participants: number; passed: number; pass_rate: number; average_score: number }[];
}
