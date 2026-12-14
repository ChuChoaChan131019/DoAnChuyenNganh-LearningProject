export type CourseRequestStatus = 'open' | 'planned' | 'completed' | 'hidden';

export type CourseRequest = {
  id: string;
  author_id: string;
  author_name: string;
  title: string;
  description: string;
  status: CourseRequestStatus;
  vote_count: number;
  voted: boolean;
  is_mine: boolean;
  created_at: string;
  updated_at: string;
};

export type CourseRequestComment = {
  id: string;
  request_id: string;
  author_id: string;
  author_name: string;
  content: string;
  status: 'visible' | 'hidden';
  created_at: string;
  updated_at: string;
};

export type CourseRequestPage<T> = {
  items: T[];
  total: number;
  page: number;
  page_size: number;
};
