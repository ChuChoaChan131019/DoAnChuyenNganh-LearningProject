"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock, Layers, Search } from "lucide-react";
import { catalogApi } from "@/lib/api";
import { Pagination } from "@/components/ui/pagination";
import { useServerPagination } from "@/hooks/use-server-pagination";
import type { Course } from "@/types/learning-content";

const FILTERS = ["Tất cả", "Cơ bản", "Trung cấp", "Nâng cao"];
const GRADIENTS = [
  "from-rose-100/80 to-teal-50/80",
  "from-sky-100/80 to-teal-50/80",
  "from-sky-100/80 to-rose-50/80",
  "from-rose-100/80 to-sky-50/80",
];

export default function BrowseCoursesPage() {
  const [activeFilter, setActiveFilter] = useState("Tất cả");
  const [searchQuery, setSearchQuery] = useState("");
  const [programmingLanguage, setProgrammingLanguage] = useState<"" | "csharp" | "javascript" | "java" | "python">("");
  const loadPage = useCallback(
    (page: number, page_size: number) =>
      catalogApi.page<Course>("courses", {
        page,
        page_size,
        search: searchQuery,
        programming_language: programmingLanguage || undefined,
        level: (
          {
            "Cơ bản": "beginner",
            "Trung cấp": "intermediate",
            "Nâng cao": "advanced",
          } as Record<string, string>
        )[activeFilter],
      }),
    [searchQuery, activeFilter, programmingLanguage],
  );
  const paging = useServerPagination(loadPage, {
    pageSize: 9,
    resetKey: JSON.stringify([searchQuery, activeFilter, programmingLanguage]),
  });
  const { pageItems: visibleCourses, isLoading, error } = paging;

  return (
    <div className="mx-auto max-w-[1216px] space-y-[22px]">
      <div>
        <h1 className="text-[32px] font-bold tracking-tight text-[#0f3741]">
          Khám phá khóa học
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Các khóa học đã được xuất bản trong hệ thống.
        </p>
      </div>

      <div className="rounded-2xl border border-[#dfe6df] bg-white p-[14px] shadow-sm">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Tìm khóa học..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="h-[42px] w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-700 outline-none focus:border-[#78bcc4]"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select aria-label="Ngôn ngữ khóa học" value={programmingLanguage} onChange={(event) => setProgrammingLanguage(event.target.value as "" | "csharp" | "javascript" | "java" | "python")} className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-[#78bcc4]">
            <option value="">Mọi ngôn ngữ</option>
            <option value="csharp">C#</option>
            <option value="javascript">JavaScript</option>
            <option value="java">Java</option>
            <option value="python">Python</option>
          </select>
          {FILTERS.map((filter) => (
            <button
              key={filter}
              onClick={() => setActiveFilter(filter)}
              className={`rounded-full border px-3 py-[5px] text-xs font-medium ${activeFilter === filter ? "border-rose-200 bg-rose-50 text-[#f7444e]" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {isLoading && (
        <p className="text-sm text-slate-500">Đang tải khóa học...</p>
      )}
      {!isLoading && !error && visibleCourses.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 px-6 py-12 text-center text-sm text-slate-500">
          Chưa có khóa học published phù hợp.
        </div>
      )}

      <div className="grid grid-cols-1 gap-[18px] md:grid-cols-2 lg:grid-cols-3">
        {visibleCourses.map((course, index) => (
          <Link
            href={`/learner/courses/${course.slug}`}
            key={course.id}
            className="block overflow-hidden rounded-2xl border border-[#dfe6df] bg-white shadow-sm transition-shadow hover:shadow-md"
          >
            <div
              className={`relative h-[112px] bg-gradient-to-br ${GRADIENTS[index % GRADIENTS.length]} p-4`}
            >
              <span className="inline-flex rounded-full bg-white/70 px-2.5 py-1 text-[11px] font-bold capitalize text-[#145a68]">{course.level}</span>
              <span className="ml-2 inline-flex rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-bold text-[#145a68]">{course.programming_language === "python" ? "Python" : course.programming_language === "javascript" ? "JavaScript" : course.programming_language === "java" ? "Java" : "C#"}</span>
              <BookOpen className="absolute bottom-3 right-4 h-8 w-8 text-slate-400/30" />
            </div>
            <div className="flex flex-col p-[18px]">
              <h2 className="mb-1.5 text-[16px] font-bold leading-tight text-[#0f3741]">
                {course.title}
              </h2>
              <p className="mb-4 line-clamp-2 text-sm leading-relaxed text-slate-500">
                {course.description || "Chưa có mô tả cho khóa học này."}
              </p>
              <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500">
                <span className="flex items-center gap-1.5">
                  <Layers className="h-[14px] w-[14px] text-slate-400" />
                  {course.lessons} lessons
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="h-[14px] w-[14px] text-slate-400" />
                  {course.chapters} chapters
                </span>
              </div>
              <div className="border-t border-[#dfe6df] pt-4 text-sm font-bold text-[#f7444e]">
                Bắt đầu học{" "}
                <ArrowRight className="ml-1 inline h-[14px] w-[14px]" />
              </div>
            </div>
          </Link>
        ))}
      </div>
      <Pagination
        page={paging.page}
        pageSize={paging.pageSize}
        totalItems={paging.totalItems}
        onPageChange={paging.setPage}
      />
    </div>
  );
}
