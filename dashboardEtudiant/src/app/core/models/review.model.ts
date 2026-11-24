export interface Review {
  id: string;
  courseId: string;
  studentId: string;
  rating: number;
  comment: string;
  status: 'pending' | 'approved' | 'rejected' | 'reported';
  createdAt: string;
}
