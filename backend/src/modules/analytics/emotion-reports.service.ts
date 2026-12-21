import type { EmotionReport, Prisma, Role as PrismaRole } from '@prisma/client';
import { Forbidden } from '../../common/errors/AppError.js';
import { prisma } from '../../common/prisma.js';
import type { TrainerEmotionReportsQuery } from './emotion-reports.dto.js';

type Actor = { id: string; role: PrismaRole };

type ReportRecord = Pick<EmotionReport, 'id' | 'createdAt' | 'summary'> & {
  liveSession: {
    id: string;
    title: string;
    courseId: string;
    scheduledAt: Date;
    course: { title: string };
  };
};

type Decision = 'accepted' | 'later' | 'ignored' | 'expired' | null;
type Signal =
  | 'tension_high'
  | 'positivity_drop'
  | 'sadness'
  | 'low_positivity'
  | 'disengagement'
  | 'repeated_surprise'
  | 'good_momentum';

export interface ReportRecommendation {
  id: string;
  signal: Signal;
  title: string;
  action: string;
  explanation: string;
  suggestsQuiz: boolean;
  sentAtSeconds: number;
  decision: Decision;
  decidedAtSeconds: number | null;
  reminderCount: number;
}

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
  bySignal: { signal: Signal; count: number }[];
}

export interface TrainerEmotionCourseSummary {
  courseId: string;
  title: string;
  reportCount: number;
  sessionCount: number;
  metrics: EmotionReportMetrics;
  recommendations: RecommendationMetrics;
}

export interface TrainerEmotionReportsAggregate {
  summary: {
    reportCount: number;
    sessionCount: number;
    reportsWithoutRecommendationHistory: number;
    metrics: EmotionReportMetrics;
    recommendations: RecommendationMetrics;
  };
  courses: TrainerEmotionCourseSummary[];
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
  recommendations: ReportRecommendation[];
}

export interface TrainerEmotionReportsResult extends TrainerEmotionReportsAggregate {
  courseOptions: { id: string; title: string }[];
  items: TrainerEmotionReportItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface AggregateBucket {
  reportCount: number;
  reportsWithoutRecommendationHistory: number;
  sessionIds: Set<string>;
  positivity: number[];
  tension: number[];
  expressivity: number[];
  durationSeconds: number[];
  participants: number[];
  recommendations: ReportRecommendation[];
}

const signals = new Set<Signal>([
  'tension_high',
  'positivity_drop',
  'sadness',
  'low_positivity',
  'disengagement',
  'repeated_surprise',
  'good_momentum',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value;
}

function numberField(source: Record<string, unknown>, key: string): number | null {
  return finiteNumber(source[key]);
}

function textField(source: Record<string, unknown>, key: string): string {
  return typeof source[key] === 'string' ? source[key] : '';
}

function decisionField(value: unknown): Decision {
  return value === 'accepted' || value === 'later' || value === 'ignored' || value === 'expired'
    ? value
    : null;
}

function reportRecommendations(summary: unknown): ReportRecommendation[] {
  if (!isRecord(summary) || !Array.isArray(summary.recommendations)) return [];
  return summary.recommendations.flatMap((entry): ReportRecommendation[] => {
    if (!isRecord(entry) || typeof entry.signal !== 'string' || !signals.has(entry.signal as Signal)) return [];
    const sentAtSeconds = finiteNumber(entry.sent_at_s);
    if (sentAtSeconds === null) return [];
    return [{
      id: textField(entry, 'id'),
      signal: entry.signal as Signal,
      title: textField(entry, 'title'),
      action: textField(entry, 'action'),
      explanation: textField(entry, 'explanation'),
      suggestsQuiz: entry.suggests_quiz === true,
      sentAtSeconds,
      decision: decisionField(entry.decision),
      decidedAtSeconds: finiteNumber(entry.decided_at_s),
      reminderCount: finiteNumber(entry.reminders) ?? 0,
    }];
  });
}

function metricValue(summary: unknown, key: string): number | null {
  if (!isRecord(summary) || !isRecord(summary.group)) return null;
  return finiteNumber(summary.group[key]);
}

function reportMetrics(summary: unknown): EmotionReportMetrics {
  return {
    positivityAverage: metricValue(summary, 'positivite_moy'),
    tensionAverage: metricValue(summary, 'tension_moy'),
    expressivityAverage: metricValue(summary, 'expressivite_moy'),
    durationSecondsAverage: isRecord(summary) ? numberField(summary, 'duration_s') : null,
    participantsAverage: isRecord(summary) ? numberField(summary, 'n_participants') : null,
  };
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100;
}

function newBucket(): AggregateBucket {
  return {
    reportCount: 0,
    reportsWithoutRecommendationHistory: 0,
    sessionIds: new Set<string>(),
    positivity: [],
    tension: [],
    expressivity: [],
    durationSeconds: [],
    participants: [],
    recommendations: [],
  };
}

function addToBucket(bucket: AggregateBucket, report: ReportRecord): void {
  bucket.reportCount += 1;
  bucket.sessionIds.add(report.liveSession.id);
  if (!isRecord(report.summary) || !Array.isArray(report.summary.recommendations)) {
    bucket.reportsWithoutRecommendationHistory += 1;
  }
  const metrics = reportMetrics(report.summary);
  if (metrics.positivityAverage !== null) bucket.positivity.push(metrics.positivityAverage);
  if (metrics.tensionAverage !== null) bucket.tension.push(metrics.tensionAverage);
  if (metrics.expressivityAverage !== null) bucket.expressivity.push(metrics.expressivityAverage);
  if (metrics.durationSecondsAverage !== null) bucket.durationSeconds.push(metrics.durationSecondsAverage);
  if (metrics.participantsAverage !== null) bucket.participants.push(metrics.participantsAverage);
  bucket.recommendations.push(...reportRecommendations(report.summary));
}

function recommendationMetrics(recommendations: ReportRecommendation[]): RecommendationMetrics {
  const counts = {
    total: recommendations.length,
    accepted: 0,
    later: 0,
    ignored: 0,
    expired: 0,
    unanswered: 0,
  };
  const signalsCount = new Map<Signal, number>();
  for (const recommendation of recommendations) {
    if (recommendation.decision === null) counts.unanswered += 1;
    else counts[recommendation.decision] += 1;
    signalsCount.set(recommendation.signal, (signalsCount.get(recommendation.signal) ?? 0) + 1);
  }
  const responded = counts.accepted + counts.later + counts.ignored;
  const roundedRate = (part: number, total: number): number | null =>
    total === 0 ? null : Math.round((part / total) * 10000) / 100;
  return {
    ...counts,
    responseRatePercent: roundedRate(responded, counts.total),
    acceptanceRatePercent: roundedRate(counts.accepted, responded),
    bySignal: [...signalsCount.entries()]
      .map(([signal, count]) => ({ signal, count }))
      .sort((left, right) => right.count - left.count),
  };
}

function bucketMetrics(bucket: AggregateBucket): EmotionReportMetrics {
  return {
    positivityAverage: average(bucket.positivity),
    tensionAverage: average(bucket.tension),
    expressivityAverage: average(bucket.expressivity),
    durationSecondsAverage: average(bucket.durationSeconds),
    participantsAverage: average(bucket.participants),
  };
}

function reportItem(report: ReportRecord): TrainerEmotionReportItem {
  const summary = isRecord(report.summary) ? report.summary : {};
  const rawMoments = Array.isArray(summary.key_moments) ? summary.key_moments : [];
  const keyMoments = rawMoments.flatMap((value): TrainerEmotionReportItem['keyMoments'] => {
    if (!isRecord(value)) return [];
    const timeSeconds = finiteNumber(value.time_s);
    const metric = finiteNumber(value.valeur);
    if (timeSeconds === null || metric === null) return [];
    return [{
      moment: textField(value, 'moment'),
      level: textField(value, 'niveau'),
      timeSeconds,
      value: metric,
      participants: textField(value, 'participants'),
    }];
  });
  return {
    reportId: report.id,
    createdAt: report.createdAt.toISOString(),
    sessionId: report.liveSession.id,
    sessionTitle: report.liveSession.title,
    courseId: report.liveSession.courseId,
    courseTitle: report.liveSession.course.title,
    sessionStartsAt: report.liveSession.scheduledAt.toISOString(),
    metrics: reportMetrics(report.summary),
    highlights: Array.isArray(summary.summary)
      ? summary.summary.filter((item): item is string => typeof item === 'string')
      : [],
    keyMoments,
    recommendations: reportRecommendations(report.summary),
  };
}

export function aggregateTrainerEmotionReports(
  records: readonly ReportRecord[],
): TrainerEmotionReportsAggregate {
  const all = newBucket();
  const courses = new Map<string, { title: string; bucket: AggregateBucket }>();
  for (const report of records) {
    addToBucket(all, report);
    const course = courses.get(report.liveSession.courseId) ?? {
      title: report.liveSession.course.title,
      bucket: newBucket(),
    };
    addToBucket(course.bucket, report);
    courses.set(report.liveSession.courseId, course);
  }
  return {
    summary: {
      reportCount: all.reportCount,
      sessionCount: all.sessionIds.size,
      reportsWithoutRecommendationHistory: all.reportsWithoutRecommendationHistory,
      metrics: bucketMetrics(all),
      recommendations: recommendationMetrics(all.recommendations),
    },
    courses: [...courses.entries()]
      .map(([courseId, course]) => ({
        courseId,
        title: course.title,
        reportCount: course.bucket.reportCount,
        sessionCount: course.bucket.sessionIds.size,
        metrics: bucketMetrics(course.bucket),
        recommendations: recommendationMetrics(course.bucket.recommendations),
      }) satisfies TrainerEmotionCourseSummary)
      .sort((left, right) => left.title.localeCompare(right.title)),
  };
}

export class TrainerEmotionReportsService {
  async list(
    actor: Actor,
    query: TrainerEmotionReportsQuery,
  ): Promise<TrainerEmotionReportsResult> {
    if (actor.role !== 'trainer') throw new Forbidden('Acces reserve au role trainer');
    const startsAt: Prisma.DateTimeFilter = {
      ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
      ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
    };
    const where: Prisma.EmotionReportWhereInput = {
      liveSession: {
        trainerId: actor.id,
        ...(query.courseId ? { courseId: query.courseId } : {}),
        ...(Object.keys(startsAt).length > 0 ? { scheduledAt: startsAt } : {}),
      },
    };
    const [reports, courseOptions] = await Promise.all([
      prisma.emotionReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          liveSession: {
            select: {
              id: true,
              title: true,
              courseId: true,
              scheduledAt: true,
              course: { select: { title: true } },
            },
          },
        },
      }),
      prisma.course.findMany({
        where: { trainerId: actor.id },
        select: { id: true, title: true },
        orderBy: { title: 'asc' },
      }),
    ]);
    const aggregates = aggregateTrainerEmotionReports(reports);
    const start = (query.page - 1) * query.pageSize;
    const items = reports.slice(start, start + query.pageSize).map(reportItem);
    return {
      ...aggregates,
      courseOptions,
      items,
      total: reports.length,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.ceil(reports.length / query.pageSize),
    };
  }
}

export const trainerEmotionReportsService = new TrainerEmotionReportsService();
