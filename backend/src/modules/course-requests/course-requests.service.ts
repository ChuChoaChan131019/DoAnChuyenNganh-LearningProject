import { BadRequestException, ForbiddenException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../config/supabase.service.js';
import type { CreateCourseRequestCommentDto, CreateCourseRequestDto } from './course-requests.dto.js';

type Role = 'learner' | 'admin';
type RequestStatus = 'open' | 'planned' | 'completed' | 'hidden';
type RequestRow = {
  id: string; author_id: string; title: string; description: string;
  status: RequestStatus; vote_count: number; created_at: string; updated_at: string;
};
type CommentRow = { id: string; request_id: string; author_id: string; content: string; status: string; created_at: string; updated_at: string };

@Injectable()
export class CourseRequestsService {
  constructor(private readonly supabase: SupabaseService) {}

  private get db() { return this.supabase.getAdminClient(); }

  private pageNumber(raw?: string) {
    const page = raw === undefined ? 1 : Number(raw);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new BadRequestException('Trang không hợp lệ.');
    return page;
  }

  private async names(ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const { data, error } = await this.db.from('profiles').select('id,full_name').in('id', [...new Set(ids)]);
    if (error) throw new InternalServerErrorException('Không thể tải tên người dùng.');
    return new Map((data ?? []).map((row) => [row.id as string, (row.full_name as string)?.trim() || 'Học viên']));
  }

  async list(userId: string, role: Role, filters: { page?: string; search?: string; sort?: string; status?: string }) {
    const page = this.pageNumber(filters.page);
    const search = filters.search?.trim() ?? '';
    if (search.length > 120) throw new BadRequestException('Từ khóa quá dài.');
    const sort = filters.sort ?? 'top';
    if (!['top', 'newest'].includes(sort)) throw new BadRequestException('Cách sắp xếp không hợp lệ.');
    const status = filters.status ?? 'open';
    if (!['open', 'planned', 'completed', 'all', 'hidden'].includes(status) || (status === 'hidden' && role !== 'admin'))
      throw new BadRequestException('Trạng thái không hợp lệ.');
    let query = this.db.from('course_requests').select('*', { count: 'exact' });
    if (status === 'all') query = query.neq('status', 'hidden');
    else query = query.eq('status', status);
    if (search) query = query.ilike('title', `%${search.replace(/[%,_]/g, '\\$&')}%`);
    if (sort === 'top') query = query.order('vote_count', { ascending: false });
    const { data, error, count } = await query.order('created_at', { ascending: false })
      .order('id', { ascending: false }).range((page - 1) * 20, page * 20 - 1);
    if (error) throw new InternalServerErrorException('Không thể tải yêu cầu môn học.');
    const rows = (data ?? []) as RequestRow[];
    const authorNames = await this.names(rows.map((row) => row.author_id));
    const ids = rows.map((row) => row.id);
    let voted = new Set<string>();
    if (role === 'learner' && ids.length) {
      const result = await this.db.from('course_request_votes').select('request_id')
        .eq('learner_id', userId).eq('active', true).in('request_id', ids);
      if (result.error) throw new InternalServerErrorException('Không thể tải bình chọn.');
      voted = new Set((result.data ?? []).map((row) => row.request_id as string));
    }
    return { items: rows.map((row) => ({ ...row, author_name: authorNames.get(row.author_id) ?? 'Học viên', is_mine: row.author_id === userId, voted: voted.has(row.id) })), total: count ?? 0, page, page_size: 20 };
  }

  private async find(id: string, role: Role): Promise<RequestRow> {
    const { data, error } = await this.db.from('course_requests').select('*').eq('id', id).maybeSingle();
    if (error) throw new InternalServerErrorException('Không thể tải yêu cầu môn học.');
    if (!data || (data.status === 'hidden' && role !== 'admin')) throw new NotFoundException('Không tìm thấy yêu cầu môn học.');
    return data as RequestRow;
  }

  async detail(id: string, userId: string, role: Role) {
    const row = await this.find(id, role);
    const authorNames = await this.names([row.author_id]);
    let voted = false;
    if (role === 'learner') {
      const result = await this.db.from('course_request_votes').select('request_id')
        .eq('request_id', id).eq('learner_id', userId).eq('active', true).maybeSingle();
      if (result.error) throw new InternalServerErrorException('Không thể kiểm tra bình chọn.');
      voted = Boolean(result.data);
    }
    return { ...row, author_name: authorNames.get(row.author_id) ?? 'Học viên', is_mine: row.author_id === userId, voted };
  }

  async create(dto: CreateCourseRequestDto, userId: string) {
    const title = dto.title.trim(); const description = dto.description.trim();
    if (title.length < 3 || description.length < 10) throw new BadRequestException('Tên môn học hoặc mô tả quá ngắn.');
    const { data, error } = await this.db.from('course_requests')
      .insert({ author_id: userId, title, description }).select('*').single();
    if (error) throw new InternalServerErrorException('Không thể gửi yêu cầu môn học.');
    return { ...data, author_name: (await this.names([userId])).get(userId), is_mine: true, voted: false };
  }

  async vote(id: string, userId: string, active: boolean) {
    const { data, error } = await this.db.rpc('set_course_request_vote', {
      p_request_id: id, p_learner_id: userId, p_active: active,
    });
    if (error?.code === 'P0002') throw new NotFoundException('Yêu cầu không còn nhận bình chọn.');
    if (error?.code === '22023') throw new BadRequestException('Bạn không thể bình chọn yêu cầu của mình.');
    if (error?.code === '42501') throw new ForbiddenException('Chỉ học viên được bình chọn.');
    if (error) throw new InternalServerErrorException('Không thể cập nhật bình chọn.');
    return { vote_count: Number(data?.[0]?.vote_count ?? 0), voted: Boolean(data?.[0]?.voted) };
  }

  async comments(id: string, role: Role, rawPage?: string) {
    await this.find(id, role);
    const page = this.pageNumber(rawPage);
    let query = this.db.from('course_request_comments').select('*', { count: 'exact' }).eq('request_id', id);
    if (role !== 'admin') query = query.eq('status', 'visible');
    const { data, error, count } = await query.order('created_at', { ascending: true })
      .order('id', { ascending: true }).range((page - 1) * 20, page * 20 - 1);
    if (error) throw new InternalServerErrorException('Không thể tải bình luận.');
    const rows = (data ?? []) as CommentRow[];
    const authorNames = await this.names(rows.map((row) => row.author_id));
    return { items: rows.map((row) => ({ ...row, author_name: authorNames.get(row.author_id) ?? 'Học viên' })), total: count ?? 0, page, page_size: 20 };
  }

  async comment(id: string, userId: string, role: Role, dto: CreateCourseRequestCommentDto) {
    const request = await this.find(id, role);
    if (request.status !== 'open' && request.status !== 'planned') throw new BadRequestException('Yêu cầu này không còn nhận bình luận.');
    const content = dto.content.trim();
    if (!content) throw new BadRequestException('Nội dung bình luận không được để trống.');
    const { data, error } = await this.db.from('course_request_comments')
      .insert({ request_id: id, author_id: userId, content }).select('*').single();
    if (error) throw new InternalServerErrorException('Không thể gửi bình luận.');
    return { ...data, author_name: (await this.names([userId])).get(userId) ?? 'Học viên' };
  }

  async setStatus(id: string, status: RequestStatus) {
    const { data, error } = await this.db.from('course_requests')
      .update({ status, updated_at: new Date().toISOString() }).eq('id', id).select('*').maybeSingle();
    if (error) throw new InternalServerErrorException('Không thể cập nhật trạng thái.');
    if (!data) throw new NotFoundException('Không tìm thấy yêu cầu môn học.');
    return data;
  }

  async setCommentStatus(id: string, status: 'visible' | 'hidden') {
    const { data, error } = await this.db.from('course_request_comments')
      .update({ status, updated_at: new Date().toISOString() }).eq('id', id).select('*').maybeSingle();
    if (error) throw new InternalServerErrorException('Không thể cập nhật bình luận.');
    if (!data) throw new NotFoundException('Không tìm thấy bình luận.');
    return data;
  }
}
