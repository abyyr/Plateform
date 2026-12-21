export type EmotionAnalysisState = 'running' | 'finished' | 'failed' | 'stopped';

/** GET /live-sessions/{id}/emotion-analysis. `last` n'est renvoyé qu'au formateur et à l'admin. */
export interface EmotionAnalysisStatus {
  active: boolean;
  last?: { id: string; status: EmotionAnalysisState; startedAt: string; endedAt: string | null } | null;
}

/** GET /live-sessions/{id}/emotion-reports */
export interface EmotionReportItem {
  id: string;
  createdAt: string;
}

export type EmotionRecommendationSignal =
  | 'tension_high'
  | 'positivity_drop'
  | 'sadness'
  | 'low_positivity'
  | 'disengagement'
  | 'repeated_surprise'
  | 'good_momentum';

export type EmotionRecommendationDecision = 'accepted' | 'later' | 'ignored' | 'expired' | null;

export interface EmotionReportMetrics {
  positivityAverage: number | null;
  tensionAverage: number | null;
  expressivityAverage: number | null;
  durationSecondsAverage: number | null;
  participantsAverage: number | null;
}

export interface RecommendationMetrics {
  total: number;
  accepted: number;
  later: number;
  ignored: number;
  expired: number;
  unanswered: number;
  responseRatePercent: number | null;
  acceptanceRatePercent: number | null;
  bySignal: { signal: EmotionRecommendationSignal; count: number }[];
}

export interface EmotionReportRecommendation {
  id: string;
  signal: EmotionRecommendationSignal;
  title: string;
  action: string;
  explanation: string;
  suggestsQuiz: boolean;
  sentAtSeconds: number;
  decision: EmotionRecommendationDecision;
  decidedAtSeconds: number | null;
  reminderCount: number;
}

export interface TrainerEmotionReportItem {
  reportId: string;
  createdAt: string;
  sessionId: string;
  sessionTitle: string;
  courseId: string;
  courseTitle: string;
  sessionStartsAt: string;
  metrics: EmotionReportMetrics;
  highlights: string[];
  keyMoments: {
    moment: string;
    level: string;
    timeSeconds: number;
    value: number;
    participants: string;
  }[];
  recommendations: EmotionReportRecommendation[];
}

export interface TrainerEmotionReportsQuery {
  page: number;
  pageSize: number;
  courseId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface TrainerEmotionCourseSummary {
  courseId: string;
  title: string;
  reportCount: number;
  sessionCount: number;
  metrics: EmotionReportMetrics;
  recommendations: RecommendationMetrics;
}

export interface TrainerEmotionReportsAnalytics {
  summary: {
    reportCount: number;
    sessionCount: number;
    reportsWithoutRecommendationHistory: number;
    metrics: EmotionReportMetrics;
    recommendations: RecommendationMetrics;
  };
  courses: TrainerEmotionCourseSummary[];
  courseOptions: { id: string; title: string }[];
  items: TrainerEmotionReportItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ── Messages temps réel échangés avec l'agent (canal de données LiveKit) ──

/** Sujet des messages envoyés par l'agent au formateur (statistiques, suggestions, rapport prêt). */
export const EMOTION_STATS_TOPIC = 'emotion-stats';
/** Sujet des commandes envoyées par le formateur à l'agent ({ action: 'end' } ou { action: 'decision' }). */
export const EMOTION_CONTROL_TOPIC = 'emotion-control';

export interface EmotionParticipantStat {
  /** Pseudonyme attribué par l'agent (« Participant 1 »...), jamais le nom réel. */
  participant: string;
  emotion: string;
  confiance: number;
  positivite: number;
  tension: number;
}

export interface EmotionStatsMessage {
  type: 'emotion_stats';
  group: { positivite: number; tension: number };
  participants: EmotionParticipantStat[];
}

export interface ReportReadyMessage {
  type: 'report_ready';
  file?: string;
}

// ── Suggestions en direct ──

export type SuggestionSignal = 'tension_high' | 'positivity_drop' | 'disengagement' | 'repeated_surprise';
export type SuggestionDecision = 'accepted' | 'later' | 'ignored';

/** Suggestion envoyée par l'agent au formateur uniquement. */
export interface RecommendationMessage {
  type: 'recommendation';
  id: string;
  signal: SuggestionSignal;
  title: string;
  explanation: string;
  action: string;
  suggests_quiz: boolean;
  time_s: number;
  /** true si c'est une relance après « Plus tard ». */
  reminder: boolean;
  metrics: {
    positivite: number;
    tension: number;
    participants: number;
    neutral_share: number;
    baseline: number | null;
  };
}

/** Réponse du formateur, envoyée sur le sujet EMOTION_CONTROL_TOPIC. */
export interface SuggestionDecisionCommand {
  action: 'decision';
  id: string;
  decision: SuggestionDecision;
}

/** Une suggestion et la décision prise, pour l'historique affiché sous la carte. */
export interface SuggestionHistoryItem {
  suggestion: RecommendationMessage;
  decision: SuggestionDecision | 'expired' | null;
}

export type EmotionAgentMessage = EmotionStatsMessage | ReportReadyMessage | RecommendationMessage;