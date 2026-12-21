import type { LiveSession, Prisma, Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { AppError, Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import { appEvents } from '../../common/events.js';
import { randomToken } from '../../common/tokens.js';
import { notificationsService } from '../notifications/notifications.service.js';
import type { VideoProvider } from './video-provider.js';

interface Actor {
  id: string;
  role: PrismaRole;
}

/** Statuts d'inscription donnant accès aux sessions live d'un cours. */
const ENROLLED_STATUSES = ['active', 'validated'] as const;
const JOIN_TOKEN_TTL_SECONDS = 3600;
/** Marqueur UTF-8 pour qu'Excel affiche correctement les accents du CSV. */
const BOM = String.fromCharCode(0xfeff);

const sessionInclude = {
  course: { select: { id: true, title: true } },
  trainer: { select: { id: true, name: true } },
  _count: { select: { participants: { where: { leftAt: null } } } },
} satisfies Prisma.LiveSessionInclude;

type SessionRecord = Prisma.LiveSessionGetPayload<{ include: typeof sessionInclude }>;

export interface CreateInput {
  title: string;
  description?: string | null;
  scheduledAt: string;
  durationMinutes: number;
  maxParticipants?: number;
  recordingEnabled?: boolean;
}

export type SessionView = Omit<SessionRecord, '_count' | 'roomName'> & {
  participantCount: number;
  roomName?: string;
};

export interface JoinResult {
  token: string;
  serverUrl: string;
  role: 'host' | 'participant';
}

function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
}

export class LiveSessionsService {
  constructor(private readonly provider: VideoProvider) {}

  // ── Lecture ─────────────────────────────────────────────

  async list(
    actor: Actor,
    query: {
      page: number;
      pageSize: number;
      search?: string;
      status?: LiveSession['status'];
      courseId?: string;
      dateFrom?: string;
      dateTo?: string;
      sortBy?: 'scheduledAt' | 'createdAt' | 'title';
      sortDirection?: 'asc' | 'desc';
    },
  ): Promise<Paginated<unknown>> {
    const where: Prisma.LiveSessionWhereInput = {};
    if (actor.role === 'trainer') where.trainerId = actor.id;
    if (actor.role === 'student') {
      where.course = { enrollments: { some: { studentId: actor.id, status: { in: [...ENROLLED_STATUSES] } } } };
    }
    if (query.status) where.status = query.status;
    if (query.courseId) where.courseId = query.courseId;
    if (query.search) where.title = { contains: query.search };
    if (query.dateFrom || query.dateTo) {
      where.scheduledAt = {
        ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
        ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
      };
    }
    const field = query.sortBy ?? 'scheduledAt';
    const [items, total] = await prisma.$transaction([
      prisma.liveSession.findMany({
        where,
        include: sessionInclude,
        orderBy: { [field]: query.sortDirection ?? 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.liveSession.count({ where }),
    ]);
    return paginate(
      items.map((item) => this.view(item, actor)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async get(actor: Actor, id: string): Promise<SessionView> {
    const session = await this.findAccessible(actor, id);
    return this.view(session, actor);
  }

  // ── Création / modification / annulation ───────────────

  async create(actor: Actor, courseId: string, input: CreateInput): Promise<SessionView> {
    if (actor.role === 'student') throw new Forbidden('Les etudiants ne planifient pas de session live');
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFound('Cours introuvable');
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce cours appartient a un autre formateur');
    }
    const scheduledAt = this.requireFuture(input.scheduledAt);

    const session = await prisma.liveSession.create({
      data: {
        courseId,
        trainerId: course.trainerId,
        title: input.title,
        description: input.description ?? null,
        scheduledAt,
        durationMinutes: input.durationMinutes,
        roomName: `ls_${randomToken(18)}`,
        ...(input.maxParticipants !== undefined ? { maxParticipants: input.maxParticipants } : {}),
        ...(input.recordingEnabled !== undefined ? { recordingEnabled: input.recordingEnabled } : {}),
      },
      include: sessionInclude,
    });
    await this.notifyStudents(session, 'Nouvelle session live', `« ${session.title} » est planifiee pour le cours « ${session.course.title} ».`);
    return this.view(session, actor);
  }

  async update(actor: Actor, id: string, input: Partial<CreateInput>): Promise<SessionView> {
    const session = await this.findManageable(actor, id);
    if (session.status !== 'scheduled') throw new Conflict('Seule une session planifiee peut etre modifiee');
    const scheduledAt = input.scheduledAt !== undefined ? this.requireFuture(input.scheduledAt) : undefined;

    const updated = await prisma.liveSession.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(scheduledAt ? { scheduledAt, reminderSentAt: null } : {}),
        ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
        ...(input.maxParticipants !== undefined ? { maxParticipants: input.maxParticipants } : {}),
        ...(input.recordingEnabled !== undefined ? { recordingEnabled: input.recordingEnabled } : {}),
      },
      include: sessionInclude,
    });
    await this.notifyStudents(updated, 'Session live modifiee', `« ${updated.title} » a ete modifiee : consultez les nouveaux details.`);
    return this.view(updated, actor);
  }

  async cancel(actor: Actor, id: string): Promise<SessionView> {
    await this.findManageable(actor, id);
    // Transition atomique : deux annulations simultanées ne passent pas toutes les deux.
    const moved = await prisma.liveSession.updateMany({ where: { id, status: 'scheduled' }, data: { status: 'cancelled' } });
    if (moved.count === 0) throw new Conflict('Seule une session planifiee peut etre annulee');
    const session = await this.reload(id);
    await this.notifyStudents(session, 'Session live annulee', `« ${session.title} » a ete annulee.`);
    return this.view(session, actor);
  }

  // ── Cycle de vie : start / join / leave / end ───────────

  async start(actor: Actor, id: string): Promise<{ session: SessionView } & JoinResult> {
    const existing = await this.findManageable(actor, id);
    const startedAt = new Date();
    const moved = await prisma.liveSession.updateMany({ where: { id, status: 'scheduled' }, data: { status: 'live', startedAt } });
    if (moved.count === 0) {
      throw new Conflict(
        existing.status === 'live' ? 'La session est deja en cours' : 'Seule une session planifiee peut etre lancee',
      );
    }
    try {
      await this.provider.createRoom({ roomName: existing.roomName, maxParticipants: existing.maxParticipants });
    } catch (error) {
      // La salle n'a pas pu être créée : on remet la session à l'état planifié pour pouvoir réessayer.
      await prisma.liveSession.updateMany({ where: { id, status: 'live' }, data: { status: 'scheduled', startedAt: null } });
      throw this.providerError(error);
    }
    const token = await this.issueToken(existing.roomName, actor, existing.id, 'host');
    const session = await this.reload(id);

    await this.notifyStudents(session, 'Session live demarree', `« ${session.title} » vient de demarrer : rejoignez-la maintenant.`);
    const studentIds = await this.enrolledStudentIds(session.courseId);
    // Réutilise le pont temps réel existant (appEvents → socket.io « session:started »).
    appEvents.emit('session.started', {
      participantIds: studentIds,
      session: { kind: 'live', liveSessionId: session.id, courseId: session.courseId, title: session.title, status: 'live' },
    });
    return { session: this.view(session, actor), token, serverUrl: this.provider.serverUrl, role: 'host' };
  }

  async join(actor: Actor, id: string): Promise<JoinResult> {
    const session = await this.findAccessible(actor, id);
    if (session.status === 'scheduled') {
      throw new AppError(409, 'SESSION_NOT_STARTED', 'La session na pas encore demarre');
    }
    if (session.status === 'ended' || session.status === 'cancelled') {
      throw new AppError(409, 'SESSION_ENDED', 'Cette session est terminee ou annulee');
    }
    const role: JoinResult['role'] = session.trainerId === actor.id ? 'host' : 'participant';
    if (role !== 'host') {
      const others = await prisma.liveSessionParticipant.findMany({
        where: { sessionId: id, leftAt: null, userId: { not: actor.id }, role: 'participant' },
        distinct: ['userId'],
        select: { userId: true },
      });
      if (others.length >= session.maxParticipants) throw new AppError(409, 'SESSION_FULL', 'La session est complete');
    }
    const token = await this.issueToken(session.roomName, actor, id, role);
    return { token, serverUrl: this.provider.serverUrl, role };
  }

  async leave(actor: Actor, id: string): Promise<void> {
    const exists = await prisma.liveSession.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new NotFound('Session introuvable');
    await this.closeOpenEntries({ sessionId: id, userId: actor.id }, new Date());
  }

  async end(actor: Actor, id: string): Promise<SessionView> {
    const existing = await this.findManageable(actor, id);
    const endedAt = new Date();
    const moved = await prisma.liveSession.updateMany({ where: { id, status: 'live' }, data: { status: 'ended', endedAt } });
    if (moved.count === 0) throw new Conflict('Seule une session en cours peut etre terminee');
    await this.closeOpenEntries({ sessionId: id }, endedAt);
    try {
      await this.provider.endRoom(existing.roomName);
    } catch (error) {
      // La session est bien terminée côté plateforme ; la salle expirera d'elle-même chez le fournisseur.
      console.error('Fermeture de la salle impossible', error);
    }
    return this.view(await this.reload(id), actor);
  }

  // ── Présence ────────────────────────────────────────────

  async participants(actor: Actor, id: string, query: { page: number; pageSize: number }): Promise<Paginated<unknown>> {
    await this.findManageable(actor, id);
    const [items, total] = await prisma.$transaction([
      prisma.liveSessionParticipant.findMany({
        where: { sessionId: id },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { joinedAt: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.liveSessionParticipant.count({ where: { sessionId: id } }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  /** CSV de présence agrégé par utilisateur (BOM UTF-8 pour Excel, protection contre l'injection de formules). */
  async attendanceCsv(actor: Actor, id: string): Promise<{ filename: string; csv: string }> {
    const session = await this.findManageable(actor, id);
    const entries = await prisma.liveSessionParticipant.findMany({
      where: { sessionId: id },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { joinedAt: 'asc' },
    });
    const now = new Date();
    const byUser = new Map<string, { name: string; email: string; role: string; first: Date; last: Date | null; minutes: number; connections: number }>();
    for (const entry of entries) {
      const minutes = entry.durationMinutes ?? (entry.leftAt ? minutesBetween(entry.joinedAt, entry.leftAt) : minutesBetween(entry.joinedAt, now));
      const row = byUser.get(entry.userId);
      if (!row) {
        byUser.set(entry.userId, { name: entry.user.name, email: entry.user.email, role: entry.role, first: entry.joinedAt, last: entry.leftAt, minutes, connections: 1 });
      } else {
        row.minutes += minutes;
        row.connections += 1;
        row.last = entry.leftAt === null || row.last === null ? null : entry.leftAt > row.last ? entry.leftAt : row.last;
      }
    }
    const cell = (value: string | number): string => {
      let text = String(value);
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const header = ['Nom', 'Email', 'Role', 'Premiere connexion (UTC)', 'Derniere sortie (UTC)', 'Duree totale (min)', 'Connexions'];
    const lines = [...byUser.values()].map((r) =>
      [r.name, r.email, r.role, r.first.toISOString(), r.last ? r.last.toISOString() : '', r.minutes, r.connections].map(cell).join(','),
    );
    const slug = session.title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'session';
    return { filename: `presence-${slug}.csv`, csv: `${BOM}${[header.map(cell).join(','), ...lines].join('\r\n')}\r\n` };
  }

  // ── Webhook fournisseur (idempotent) ────────────────────

  async handleWebhook(rawBody: string, authorization: string | undefined): Promise<void> {
    const event = await this.provider.parseWebhook(rawBody, authorization);
    if (event.type === 'ignored') return;
    const session = await prisma.liveSession.findUnique({ where: { roomName: event.roomName } });
    if (!session) return;

    switch (event.type) {
      case 'participant_joined': {
        const open = await prisma.liveSessionParticipant.findFirst({ where: { sessionId: session.id, userId: event.identity, leftAt: null } });
        if (!open && session.status === 'live') {
          const user = await prisma.user.findUnique({ where: { id: event.identity }, select: { id: true } });
          if (user) {
            await prisma.liveSessionParticipant.create({
              data: { sessionId: session.id, userId: user.id, role: session.trainerId === user.id ? 'host' : 'participant' },
            });
          }
        }
        break;
      }
      case 'participant_left':
        await this.closeOpenEntries({ sessionId: session.id, userId: event.identity }, new Date());
        break;
      case 'room_finished': {
        const endedAt = new Date();
        const moved = await prisma.liveSession.updateMany({ where: { id: session.id, status: 'live' }, data: { status: 'ended', endedAt } });
        if (moved.count > 0) await this.closeOpenEntries({ sessionId: session.id }, endedAt);
        break;
      }
      case 'recording_ready':
        if (session.recordingEnabled) {
          await prisma.liveSession.update({ where: { id: session.id }, data: { recordingUrl: event.recordingUrl } });
        }
        break;
    }
  }

  // ── Utilitaires privés ──────────────────────────────────

  private async issueToken(roomName: string, actor: Actor, sessionId: string, role: JoinResult['role']): Promise<string> {
    const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { name: true } });
    let token: string;
    try {
      token = await this.provider.generateJoinToken({
        roomName,
        identity: actor.id,
        displayName: user?.name ?? 'Participant',
        isHost: role === 'host',
        ttlSeconds: JOIN_TOKEN_TTL_SECONDS,
        attributes: { role: role === 'host' ? 'teacher' : 'student', emotion_consent: 'false' },

      });
    } catch (error) {
      throw this.providerError(error);
    }
    // Reconnexion : on ferme l'entrée précédente avant d'en ouvrir une nouvelle (plusieurs entrées par utilisateur possibles).
    const now = new Date();
    await this.closeOpenEntries({ sessionId, userId: actor.id }, now);
    await prisma.liveSessionParticipant.create({ data: { sessionId, userId: actor.id, role } });
    return token;
  }

  private async closeOpenEntries(where: { sessionId: string; userId?: string }, leftAt: Date): Promise<void> {
    const open = await prisma.liveSessionParticipant.findMany({ where: { ...where, leftAt: null } });
    await Promise.all(
      open.map((entry) =>
        prisma.liveSessionParticipant.updateMany({
          where: { id: entry.id, leftAt: null },
          data: { leftAt, durationMinutes: minutesBetween(entry.joinedAt, leftAt) },
        }),
      ),
    );
  }

  private providerError(error: unknown): AppError {
    if (error instanceof AppError) return error;
    console.error('Erreur du fournisseur de visioconference', error);
    return new AppError(502, 'VIDEO_PROVIDER_ERROR', 'Le service de visioconference est indisponible');
  }

  private requireFuture(iso: string): Date {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Parametres invalides', { scheduledAt: ['La date doit etre dans le futur'] });
    }
    return date;
  }

  private async reload(id: string): Promise<SessionRecord> {
    return prisma.liveSession.findUniqueOrThrow({ where: { id }, include: sessionInclude });
  }

  /** Lecture autorisée : admin, formateur propriétaire, étudiant inscrit (active/validated). */
  private async findAccessible(actor: Actor, id: string): Promise<SessionRecord> {
    const session = await prisma.liveSession.findUnique({ where: { id }, include: sessionInclude });
    if (!session) throw new NotFound('Session introuvable');
    if (actor.role === 'trainer' && session.trainerId !== actor.id) throw new Forbidden('Cette session appartient a un autre formateur');
    if (actor.role === 'student') {
      const enrollment = await prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: actor.id, courseId: session.courseId } },
      });
      if (!enrollment || !(ENROLLED_STATUSES as readonly string[]).includes(enrollment.status)) {
        throw new Forbidden('Inscription active requise');
      }
    }
    return session;
  }

  /** Gestion autorisée : admin ou formateur propriétaire. */
  private async findManageable(actor: Actor, id: string): Promise<SessionRecord> {
    if (actor.role === 'student') throw new Forbidden('Les etudiants ne gerent pas les sessions live');
    return this.findAccessible(actor, id);
  }

  private async enrolledStudentIds(courseId: string): Promise<string[]> {
    const rows = await prisma.enrollment.findMany({
      where: { courseId, status: { in: [...ENROLLED_STATUSES] } },
      select: { studentId: true },
    });
    return rows.map((row) => row.studentId);
  }

  private async notifyStudents(session: SessionRecord, title: string, message: string): Promise<void> {
    const ids = await this.enrolledStudentIds(session.courseId);
    if (ids.length === 0) return;
    await notificationsService.createMany(
      ids.map((userId) => ({ userId, title, message, type: 'course' as const, targetUrl: `/live/${session.id}` })),
    );
  }

  /** Forme publique : le nom de salle (secret) n'est visible que du propriétaire et des admins. */
  private view(session: SessionRecord, actor: Actor): SessionView {
    const privileged = actor.role === 'admin' || session.trainerId === actor.id;
    const { _count, roomName, ...rest } = session;
    return {
      ...rest,
      participantCount: _count.participants,
      ...(privileged ? { roomName } : {}),
    };
  }
}
