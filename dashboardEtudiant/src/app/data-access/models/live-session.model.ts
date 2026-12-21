export type LiveSessionStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';

/** Session live telle que renvoyée par /live-sessions (dates ISO 8601 UTC). `roomName` n'est visible que du propriétaire et des admins. */
export interface LiveSession {
  id: string;
  courseId: string;
  trainerId: string;
  title: string;
  description: string | null;
  scheduledAt: string;
  durationMinutes: number;
  status: LiveSessionStatus;
  startedAt: string | null;
  endedAt: string | null;
  maxParticipants: number;
  recordingEnabled: boolean;
  recordingUrl: string | null;
  createdAt: string;
  updatedAt: string;
  course: { id: string; title: string };
  trainer: { id: string; name: string };
  /** Participants actuellement connectés. */
  participantCount: number;
  roomName?: string;
}

export interface LiveSessionParticipant {
  id: string;
  sessionId: string;
  userId: string;
  role: 'host' | 'participant';
  joinedAt: string;
  leftAt: string | null;
  durationMinutes: number | null;
  user: { id: string; name: string; email: string };
}

/** Réponse de POST /live-sessions/{id}/join. Le jeton est court (≤ 1 h) et ne doit jamais être stocké ni loggé. */
export interface LiveJoinResponse {
  token: string;
  serverUrl: string;
  role: 'host' | 'participant';
}

export interface LiveStartResponse extends LiveJoinResponse {
  session: LiveSession;
}

export interface LiveSessionRequest {
  title: string;
  description?: string | null;
  scheduledAt: string;
  durationMinutes: number;
  maxParticipants?: number;
  recordingEnabled?: boolean;
}

export interface LiveSessionListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: LiveSessionStatus;
  courseId?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'scheduledAt' | 'createdAt' | 'title';
  sortDirection?: 'asc' | 'desc';
}

/** Codes d'erreur métier renvoyés par l'API (409). */
export type LiveErrorCode = 'SESSION_NOT_STARTED' | 'SESSION_ENDED' | 'SESSION_FULL' | 'VIDEO_PROVIDER_NOT_CONFIGURED' | 'VIDEO_PROVIDER_ERROR';

export type RoomState = 'idle' | 'joining' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'error';
