"use client";

import { useEffect, useState } from "react";
import { Activity, BookOpen, CheckCircle2, RefreshCw, Users } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { adminStatisticsApi } from "@/lib/api";
import type { StatisticsCourses, StatisticsDays, StatisticsOverview, StatisticsQuizzes } from "@/types/admin-statistics";

type Dashboard = { overview: StatisticsOverview; courses: StatisticsCourses; quizzes: StatisticsQuizzes };

export default function AdminStatisticsPage() {
  const [days, setDays] = useState<StatisticsDays>(30);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Dashboard; error?: string } | null>(null);
  const key = `${days}:${revision}`;
  const loading = result?.key !== key;
  const data = loading ? undefined : result?.data;
  const error = loading ? undefined : result?.error;

  useEffect(() => {
    let current = true;
    adminStatisticsApi.all(days)
      .then((data) => {
        if (current) setResult({ key, data: { overview: data, courses: data, quizzes: data } });
      })
      .catch((caught: unknown) => {
        if (current) setResult({ key, error: caught instanceof Error ? caught.message : "Không thể tải thống kê" });
      });
    return () => { current = false; };
  }, [days, key]);

  const summary = data?.overview.overview;
  const quizzes = [...(data?.quizzes.quizzes ?? [])].filter((q) => q.participants > 0)
    .sort((a, b) => a.pass_rate - b.pass_rate || b.participants - a.participants).slice(0, 10);

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#157985]">Quản trị hệ thống</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Thống kê học tập</h1>
        <p className="mt-2 text-sm text-[#637981]">Theo dõi học viên, tiến độ khóa học và kết quả bài kiểm tra.</p>
      </div>
      <div className="flex items-center gap-2">
        <label className="text-sm font-medium" htmlFor="statistics-period">Thời gian</label>
        <select id="statistics-period" value={days} onChange={(event) => setDays(Number(event.target.value) as StatisticsDays)} className="h-10 rounded-xl border border-[#DFE6DF] bg-white px-3 text-sm">
          <option value={7}>7 ngày</option><option value={30}>30 ngày</option><option value={90}>90 ngày</option>
        </select>
        <button type="button" aria-label="Làm mới thống kê" onClick={() => setRevision((n) => n + 1)} className="grid size-10 place-items-center rounded-xl border border-[#DFE6DF] bg-white"><RefreshCw className="size-4" /></button>
      </div>
    </div>
    {loading ? <div role="status" className="rounded-2xl border bg-white p-8 text-sm text-[#637981]">Đang tải thống kê...</div>
      : error ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">{error} <button className="ml-2 font-bold underline" onClick={() => setRevision((n) => n + 1)}>Thử lại</button></div>
      : data && <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Tổng học viên", value: summary?.total_learners, icon: Users, note: `${summary?.active_accounts ?? 0} đang mở · ${summary?.disabled_accounts ?? 0} vô hiệu hóa` },
            { label: `Hoạt động ${days} ngày`, value: summary?.active_learners, icon: Activity, note: "Có mở bài, làm quiz hoặc thực hành" },
            { label: "Đã bắt đầu học", value: summary?.started_learners, icon: BookOpen, note: "Từ các khóa học đang xuất bản" },
            { label: "Đã hoàn thành khóa", value: summary?.completed_learners, icon: CheckCircle2, note: "Ít nhất một khóa học" },
          ].map(({ label, value, icon: Icon, note }) => <div key={label} className="rounded-2xl border border-[#DFE6DF] bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#637981]"><Icon className="size-4" />{label}</div>
            <p className="mt-3 text-3xl font-bold">{value ?? 0}</p><p className="mt-2 text-xs text-[#637981]">{note}</p>
          </div>)}
        </div>
        <section className="rounded-2xl border border-[#DFE6DF] bg-white p-5">
          <h2 className="font-bold">Học viên hoạt động mỗi ngày</h2>
          <p className="mt-1 text-xs text-[#637981]">Một học viên được tính một lần mỗi ngày · giờ Việt Nam</p>
          <div className="mt-5 h-64">
            <ResponsiveContainer width="100%" height="100%"><LineChart data={data.overview.activity} margin={{ left: -22, right: 10, top: 10 }}>
              <CartesianGrid vertical={false} stroke="#DFE6DF" strokeDasharray="3 3" />
              <XAxis dataKey="date" tickFormatter={(date: string) => date.slice(5, 10)} tick={{ fontSize: 11 }} minTickGap={22} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip labelFormatter={(date) => `Ngày ${String(date).slice(0, 10)}`} formatter={(value) => [value, "Học viên"]} />
              <Line dataKey="learners" name="Học viên" type="monotone" stroke="#157985" strokeWidth={2.5} dot={days === 7} />
            </LineChart></ResponsiveContainer>
          </div>
        </section>
        <section className="overflow-hidden rounded-2xl border border-[#DFE6DF] bg-white">
          <div className="border-b border-[#DFE6DF] p-5"><h2 className="font-bold">Tiến độ theo khóa học</h2><p className="mt-1 text-xs text-[#637981]">Lượt bắt đầu và hoàn thành tính theo dữ liệu hiện tại của khóa đang xuất bản; không đổi theo bộ lọc ngày.</p></div>
          {data.courses.courses.length === 0 ? <p className="p-6 text-sm text-[#637981]">Chưa có khóa học đang xuất bản.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-[#F7F8F3] text-xs uppercase text-[#637981]"><tr><th className="p-4">Khóa học</th><th className="p-4">Nội dung cần hoàn thành</th><th className="p-4">Đã bắt đầu</th><th className="p-4">Hoàn thành</th><th className="p-4">Tỷ lệ</th></tr></thead><tbody className="divide-y divide-[#DFE6DF]">{data.courses.courses.map((course) => <tr key={course.id}><td className="p-4 font-semibold">{course.title}</td><td className="p-4">{course.total_units}</td><td className="p-4">{course.started}</td><td className="p-4">{course.completed}</td><td className="p-4">{course.completion_rate}%</td></tr>)}</tbody></table></div>}
        </section>
        <section className="overflow-hidden rounded-2xl border border-[#DFE6DF] bg-white">
          <div className="border-b border-[#DFE6DF] p-5"><h2 className="font-bold">Quiz có tỷ lệ đạt thấp</h2><p className="mt-1 text-xs text-[#637981]">Mỗi học viên lấy lần nộp gần nhất trong {days} ngày; sắp xếp theo tỷ lệ đạt tăng dần.</p></div>
          {quizzes.length === 0 ? <p className="p-6 text-sm text-[#637981]">Chưa có lượt nộp quiz trong khoảng thời gian này.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-[#F7F8F3] text-xs uppercase text-[#637981]"><tr><th className="p-4">Quiz</th><th className="p-4">Khóa học</th><th className="p-4">Học viên</th><th className="p-4">Đạt</th><th className="p-4">Điểm TB</th></tr></thead><tbody className="divide-y divide-[#DFE6DF]">{quizzes.map((quiz) => <tr key={quiz.id}><td className="p-4 font-semibold">{quiz.title}</td><td className="p-4">{quiz.course_title}</td><td className="p-4">{quiz.participants}</td><td className="p-4">{quiz.pass_rate}%</td><td className="p-4">{quiz.average_score}%</td></tr>)}</tbody></table></div>}
        </section>
        <p className="text-xs text-[#637981]">Cập nhật lúc {new Date(data.overview.generated_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.</p>
      </>}
  </div>;
}
