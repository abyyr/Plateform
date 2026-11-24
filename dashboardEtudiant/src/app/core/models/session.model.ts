export interface Session {
  id: string;
  courseId: string;
  trainerId: string;
  title: string;
  type: 'live' | 'exam' | 'office_hours' | 'seminar';
  startsAt: string;
  endsAt: string;
  roomOrUrl: string;
  participantIds: string[];
  status: 'scheduled' | 'live' | 'completed' | 'cancelled';
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'course' | 'quiz' | 'forum' | 'payment' | 'system';
  read: boolean;
  createdAt: string;
}
