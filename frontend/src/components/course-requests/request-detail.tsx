'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MessageCircle, ThumbsUp, X } from 'lucide-react';
import { ApiClientError, courseRequestApi } from '@/lib/api';
import type { CourseRequest, CourseRequestComment, CourseRequestPage, CourseRequestStatus } from '@/types/course-request';

const labels: Record<CourseRequestStatus, string> = {
  open: 'Đang nhận bình chọn', planned: 'Đã lên kế hoạch', completed: 'Đã hoàn thành', hidden: 'Đã ẩn',
};

export function RequestDetail({ id, role, onClose, onChanged }: { id: string; role: 'learner' | 'admin'; onClose: () => void; onChanged: () => void }) {
  const [item, setItem] = useState<CourseRequest | null>(null);
  const [comments, setComments] = useState<CourseRequestPage<CourseRequestComment> | null>(null);
  const [page, setPage] = useState(1);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [request, replies] = await Promise.all([courseRequestApi.detail(id), courseRequestApi.comments(id, page)]);
      setItem(request); setComments(replies);
    } catch (cause) { setError(cause instanceof ApiClientError ? cause.message : 'Không thể tải yêu cầu.'); }
    finally { setLoading(false); }
  }, [id, page]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function vote() {
    if (!item || busy) return;
    setBusy(true); setError('');
    try { setItem({ ...item, ...await courseRequestApi.vote(id, !item.voted) }); onChanged(); }
    catch (cause) { setError(cause instanceof ApiClientError ? cause.message : 'Không thể cập nhật bình chọn.'); }
    finally { setBusy(false); }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { await courseRequestApi.comment(id, content.trim()); setContent(''); setPage(1); await load(); }
    catch (cause) { setError(cause instanceof ApiClientError ? cause.message : 'Không thể gửi bình luận.'); }
    finally { setBusy(false); }
  }

  async function changeStatus(status: CourseRequestStatus) {
    if (busy) return;
    setBusy(true); setError('');
    try { await courseRequestApi.setStatus(id, status); await load(); onChanged(); }
    catch (cause) { setError(cause instanceof ApiClientError ? cause.message : 'Không thể cập nhật trạng thái.'); }
    finally { setBusy(false); }
  }

  async function changeCommentStatus(comment: CourseRequestComment) {
    if (busy) return;
    setBusy(true); setError('');
    try { await courseRequestApi.setCommentStatus(comment.id, comment.status === 'visible' ? 'hidden' : 'visible'); await load(); }
    catch (cause) { setError(cause instanceof ApiClientError ? cause.message : 'Không thể cập nhật bình luận.'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5 pb-8 text-[#002C3E]">
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-[#f7faf9] py-4">
      <h2 className="text-lg font-bold">Chi tiết yêu cầu</h2>
      <button type="button" autoFocus onClick={onClose} aria-label="Đóng chi tiết yêu cầu" className="flex size-10 items-center justify-center rounded-xl hover:bg-slate-200"><X className="size-5" /></button>
    </div>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error} <button type="button" onClick={() => void load()} className="font-bold underline">Thử lại</button></p>}
    {loading && <p role="status" className="rounded-xl bg-white p-8 text-center text-sm text-slate-500">Đang tải...</p>}
    {item && !loading && <>
      <article className="rounded-2xl border border-[#dfe6df] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500"><span className="rounded-full bg-[#EAF4F3] px-3 py-1 font-bold text-[#145a68]">{labels[item.status]}</span>
          <span>{item.author_name}</span><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('vi-VN')}</time></div>
        <h2 className="mt-4 text-2xl font-bold">{item.title}</h2>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#405d67]">{item.description}</p>
        <div className="mt-6 flex items-center gap-3 border-t border-slate-100 pt-5">
          {role === 'learner' && !item.is_mine && item.status === 'open' ?
            <button type="button" aria-pressed={item.voted} disabled={busy} onClick={() => void vote()}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${item.voted ? 'bg-[#F7444E] text-white' : 'bg-[#EAF4F3] text-[#145a68]'}`}>
              <ThumbsUp className="size-4" /> {item.voted ? 'Bỏ bình chọn' : 'Bình chọn'} · {item.vote_count}
            </button> : <span className="inline-flex items-center gap-2 rounded-xl bg-[#EAF4F3] px-4 py-3 text-sm font-bold text-[#145a68]"><ThumbsUp className="size-4" /> {item.vote_count} bình chọn</span>}
          <span className="inline-flex items-center gap-1 text-sm text-slate-500"><MessageCircle className="size-4" /> {comments?.total ?? 0} bình luận</span>
        </div>
      </article>
      {role === 'admin' && <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#dfe6df] bg-white p-4">
        <label className="text-sm font-semibold" htmlFor="request-status">Trạng thái yêu cầu</label>
        <select id="request-status" value={item.status} disabled={busy} onChange={(event) => void changeStatus(event.target.value as CourseRequestStatus)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm">
          <option value="open">Đang bình chọn</option><option value="planned">Đã lên kế hoạch</option><option value="completed">Đã hoàn thành</option><option value="hidden">Ẩn yêu cầu</option>
        </select>
      </section>}
      <section className="space-y-4 rounded-2xl border border-[#dfe6df] bg-white p-5">
        <h3 className="text-xl font-bold">Bình luận</h3>
        {comments?.items.length === 0 && <p className="text-sm text-slate-500">Chưa có bình luận. Hãy bắt đầu cuộc trò chuyện.</p>}
        {comments?.items.map((comment) => <div key={comment.id} className="border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold">{comment.author_name}</span><time dateTime={comment.created_at} className="text-xs text-slate-500">{new Date(comment.created_at).toLocaleString('vi-VN')}</time>
            {comment.status === 'hidden' && <span className="text-xs text-amber-700">Đã ẩn</span>}</div>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#405d67]">{comment.content}</p>
          {role === 'admin' && <button type="button" disabled={busy} onClick={() => void changeCommentStatus(comment)} className="mt-2 text-xs font-semibold text-[#145a68] underline disabled:opacity-50">{comment.status === 'visible' ? 'Ẩn bình luận' : 'Hiện bình luận'}</button>}
        </div>)}
        {comments && comments.total > 20 && <div className="flex items-center justify-between text-sm"><button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)} className="disabled:opacity-40">Trang trước</button><span>Trang {page} / {Math.ceil(comments.total / 20)}</span><button type="button" disabled={page * 20 >= comments.total} onClick={() => setPage((value) => value + 1)} className="disabled:opacity-40">Trang sau</button></div>}
        {(item.status === 'open' || item.status === 'planned') && <form onSubmit={(event) => void send(event)} className="space-y-3 border-t border-slate-100 pt-5">
          <label htmlFor="request-comment" className="block text-sm font-semibold">Viết bình luận</label>
          <textarea id="request-comment" value={content} onChange={(event) => setContent(event.target.value)} rows={3} minLength={1} maxLength={1000} required placeholder="Chia sẻ ý kiến của bạn..." className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#78bcc4]" />
          <div className="flex justify-end"><button type="submit" disabled={busy || !content.trim()} className="rounded-xl bg-[#002C3E] px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Đang gửi...' : 'Gửi bình luận'}</button></div>
        </form>}
      </section>
    </>}
  </div>;
}
