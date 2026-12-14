import { redirect } from 'next/navigation';

export default async function AdminCourseRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/admin/course-requests?request=${encodeURIComponent(id)}`);
}
