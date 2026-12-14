'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, BookPlus, ChevronDown, ChevronUp, MessageCircle, ThumbsUp } from 'lucide-react';
import { ApiClientError, courseRequestApi } from '@/lib/api';
import type { CourseRequest, CourseRequestPage, CourseRequestStatus } from '@/types/course-request';
import { RequestDetail } from './request-detail';

const labels: Record<CourseRequestStatus, string> = {
  open: 'Đang nhận bình chọn', planned: 'Đã lên kế hoạch', completed: 'Đã hoàn thành', hidden: 'Đã ẩn',
};

export function RequestList({ role, initialRequestId }: { role: 'learner' | 'admin'; initialRequestId?: string }) {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<'top' | 'newest'>('top');
  const [status, setStatus] = useState<CourseRequestStatus | 'all'>('open');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<CourseRequestPage<CourseRequest> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialRequestId ?? null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setResult(await courseRequestApi.list({ page, search, sort, status })); }
    catch (cause) { setError(cause instanceof ApiClientError ? cause.message : 'Không thể tải yêu cầu môn học.'); }
    finally { setLoading(false); }
  }, [page, search, sort, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!selectedId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSelectedId(null);
      if (initialRequestId) window.history.replaceState(window.history.state, '', role === 'admin' ? '/admin/course-requests' : '/learner/course-requests');
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedId, initialRequestId, role]);

  function closeDetail() {
    setSelectedId(null);
    if (initialRequestId) window.history.replaceState(window.history.state, '', role === 'admin' ? '/admin/course-requests' : '/learner/course-requests');
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSending(true); setError('');
    try {
      await courseRequestApi.create({ title: title.trim(), description: description.trim() });
      setTitle(''); setDescription(''); setShowForm(false); setPage(1); setStatus('open'); setSort('newest');
      setSearch(''); setSearchInput('');
      if (page === 1 && status === 'open' && sort === 'newest' && !search) await load();
    } catch (cause) { setError(cause instanceof ApiClientError ? cause.message : 'Không thể gửi yêu cầu.'); }
    finally { setSending(false); }
  }

  async function vote(item: CourseRequest) {
    if (busyId) return;
    setBusyId(item.id); setError('');
    try {
      const state = await courseRequestApi.vote(item.id, !item.voted);
      setResult((current) => current ? { ...current, items: current.items.map((row) => row.id === item.id ? { ...row, ...state } : row) } : current);
      if (sort === 'top') void load();
    } catch (cause) { setError(cause instanceof ApiClientError ? cause.message : 'Không thể cập nhật bình chọn.'); }
    finally { setBusyId(null); }
  }

  return <div className="mx-auto w-full max-w-7xl space-y-6 pb-12 text-[#002C3E]">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#F7444E]">Cộng đồng học tập</p>
        <h1 className="mt-2 text-3xl font-bold">Yêu cầu môn học</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#637981]">Đề xuất môn bạn muốn học. Yêu cầu được bình chọn nhiều sẽ xuất hiện trước để mọi người cùng thấy.</p>
      </div>
      {role === 'learner' && <button type="button" onClick={() => setShowForm((value) => !value)}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#F7444E] px-5 py-2 text-sm font-bold text-white hover:bg-[#df303b]">
        <BookPlus className="size-4" /> Gửi yêu cầu
      </button>}
    </header>

    {showForm && role === 'learner' && <form onSubmit={(event) => void create(event)} className="space-y-4 rounded-2xl border border-[#dfe6df] bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold">Bạn muốn học môn gì?</h2>
      <label className="block text-sm font-semibold">Tên môn học
        <input value={title} onChange={(event) => setTitle(event.target.value)} minLength={3} maxLength={120} required placeholder="Ví dụ: Lập trình web với React"
          className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 font-normal outline-none focus:border-[#78bcc4]" />
      </label>
      <label className="block text-sm font-semibold">Mô tả nội dung bạn muốn học
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} minLength={10} maxLength={2000} required rows={4}
          placeholder="Bạn muốn khóa học có những nội dung nào?" className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-normal outline-none focus:border-[#78bcc4]" />
      </label>
      <div className="flex justify-end gap-3"><button type="button" onClick={() => setShowForm(false)} className="rounded-xl px-4 py-2 text-sm">Hủy</button>
        <button type="submit" disabled={sending} className="rounded-xl bg-[#002C3E] px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{sending ? 'Đang gửi...' : 'Đăng yêu cầu'}</button></div>
    </form>}

    <form onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); }} className="grid gap-3 rounded-2xl border border-[#dfe6df] bg-white p-4 sm:grid-cols-[1fr_auto_auto_auto]">
      <input aria-label="Tìm môn học" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={120} placeholder="Tìm tên môn học..."
        className="h-11 rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-[#78bcc4]" />
      <select aria-label="Trạng thái" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value as CourseRequestStatus | 'all'); }} className="h-11 rounded-xl border border-slate-200 px-3 text-sm">
        <option value="open">Đang bình chọn</option><option value="planned">Đã lên kế hoạch</option><option value="completed">Đã hoàn thành</option><option value="all">Tất cả</option>
        {role === 'admin' && <option value="hidden">Đã ẩn</option>}
      </select>
      <select aria-label="Sắp xếp" value={sort} onChange={(event) => { setPage(1); setSort(event.target.value as 'top' | 'newest'); }} className="h-11 rounded-xl border border-slate-200 px-3 text-sm">
        <option value="top">Nhiều bình chọn nhất</option><option value="newest">Mới nhất</option>
      </select>
      <button type="submit" className="h-11 rounded-xl bg-[#EAF4F3] px-5 text-sm font-bold text-[#145a68]">Tìm</button>
    </form>

    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error} <button type="button" onClick={() => void load()} className="font-bold underline">Thử lại</button></p>}
    {loading && <p role="status" className="rounded-xl bg-white p-8 text-center text-sm text-slate-500">Đang tải yêu cầu...</p>}
    {!loading && !error && result?.items.length === 0 && <p className="rounded-xl bg-white p-8 text-center text-sm text-slate-500">Chưa có yêu cầu nào phù hợp.</p>}
    {!loading && result && <div className="grid gap-4 lg:grid-cols-2">
      {result.items.map((item) => <article key={item.id} className="flex min-h-48 gap-4 rounded-2xl border border-[#dfe6df] bg-white p-5 shadow-sm">
        <div className="flex shrink-0 flex-col items-center gap-1">
          {role === 'learner' && !item.is_mine && item.status === 'open' ?
            <button type="button" disabled={busyId !== null} aria-label={item.voted ? `Bỏ bình chọn ${item.title}` : `Bình chọn ${item.title}`} aria-pressed={item.voted} onClick={() => void vote(item)}
              className={`flex min-h-12 min-w-12 flex-col items-center rounded-xl px-2 py-1 text-xs font-bold disabled:opacity-50 ${item.voted ? 'bg-[#F7444E] text-white' : 'bg-[#EAF4F3] text-[#145a68]'}`}>
              {item.voted ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}{item.vote_count}
            </button> : <span className="flex min-h-12 min-w-12 flex-col items-center rounded-xl bg-[#EAF4F3] px-2 py-1 text-xs font-bold text-[#145a68]"><ThumbsUp className="size-4" />{item.vote_count}</span>}
          <span className="text-[10px] text-slate-500">phiếu</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">{labels[item.status]}</span>
            <span className="text-xs text-slate-500">{item.author_name} · {new Date(item.created_at).toLocaleDateString('vi-VN')}</span></div>
          <button type="button" onClick={() => setSelectedId(item.id)} className="group mt-2 block text-left text-lg font-bold hover:text-[#F7444E]">{item.title} <ArrowRight className="inline size-4 transition group-hover:translate-x-1" /></button>
          <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-sm leading-6 text-[#637981]">{item.description}</p>
          <button type="button" onClick={() => setSelectedId(item.id)} className="mt-auto inline-flex items-center gap-1 self-start pt-3 text-xs font-semibold text-[#145a68]"><MessageCircle className="size-4" /> Xem chi tiết và bình luận</button>
        </div>
      </article>)}
    </div>}
    {result && result.total > 20 && <div className="flex items-center justify-between text-sm">
      <button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)} className="disabled:opacity-40">Trang trước</button>
      <span>Trang {page} / {Math.ceil(result.total / 20)}</span>
      <button type="button" disabled={page * 20 >= result.total} onClick={() => setPage((value) => value + 1)} className="disabled:opacity-40">Trang sau</button>
    </div>}
    {selectedId && <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button type="button" aria-label="Đóng chi tiết yêu cầu" onClick={closeDetail} className="absolute inset-0 bg-[#002C3E]/45" />
      <section role="dialog" aria-modal="true" aria-label="Chi tiết yêu cầu môn học" className="relative h-dvh w-full overflow-y-auto bg-[#f7faf9] px-5 shadow-2xl sm:max-w-[640px] sm:px-7">
        <RequestDetail key={selectedId} id={selectedId} role={role} onClose={closeDetail} onChanged={() => void load()} />
      </section>
    </div>}
  </div>;
}
