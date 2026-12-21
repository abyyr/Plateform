import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import cron from 'node-cron';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { AppError, Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import type { Role } from '../../common/types.js';
import { env } from '../../config/env.js';
import { notificationsService } from '../notifications/notifications.service.js';

interface Actor {
  id: string;
  role: Role;
}

const ENROLLED = ['active', 'validated'] as const;
/** liveSessionId -> processus de l'agent en cours. */
const processes = new Map<string, ChildProcess>();

export function secretMatches(provided: unknown): boolean {
  const expected = env.EMOTION_WEBHOOK_SECRET;
  if (!expected || typeof provided !== 'string') return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function requireConfigured() {
  const { EMOTION_AGENT_DIR, EMOTION_AGENT_PYTHON, EMOTION_WEBHOOK_SECRET, LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = env;
  if (!EMOTION_AGENT_DIR || !EMOTION_AGENT_PYTHON || !EMOTION_WEBHOOK_SECRET || !LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    throw new AppError(503, 'EMOTION_AGENT_NOT_CONFIGURED', "L'agent d'analyse n'est pas configure");
  }
  return { EMOTION_AGENT_DIR, EMOTION_AGENT_PYTHON, EMOTION_WEBHOOK_SECRET, LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET };
}

export class EmotionAnalysisService {
  /** Charge la session et vérifie les droits. manage = true : formateur propriétaire ou admin uniquement. */
  private async loadSession(actor: Actor, id: string, manage: boolean) {
    const session = await prisma.liveSession.findUnique({ where: { id } });
    if (!session) throw new NotFound('Session introuvable');
    if (actor.role === 'admin') return session;
    if (actor.role === 'trainer') {
      if (session.trainerId !== actor.id) throw new Forbidden('Cette session appartient a un autre formateur');
      return session;
    }
    if (manage) throw new Forbidden('Reserve au formateur de la session');
    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: actor.id, courseId: session.courseId } },
    });
    if (!enrollment || !(ENROLLED as readonly string[]).includes(enrollment.status)) throw new Forbidden('Inscription active requise');
    return session;
  }

  async start(actor: Actor, liveSessionId: string) {
    const cfg = requireConfigured();
    const session = await this.loadSession(actor, liveSessionId, true);
    if (session.status !== 'live') throw new AppError(409, 'SESSION_NOT_LIVE', "La session n'est pas en cours");

    const existing = await prisma.emotionAnalysis.findFirst({ where: { liveSessionId, status: 'running' } });
    if (existing) {
      if (processes.has(liveSessionId)) throw new Conflict('Une analyse est deja en cours');
      // Ligne « running » sans processus (serveur redémarré) : on la clôt.
      await prisma.emotionAnalysis.update({ where: { id: existing.id }, data: { status: 'failed', endedAt: new Date() } });
    }

    const analysis = await prisma.emotionAnalysis.create({ data: { liveSessionId, startedById: actor.id } });

    const teacherIds = [session.trainerId, ...(actor.role === 'admin' ? [actor.id] : [])].join(',');
    const webhook = `${env.PUBLIC_BACKEND_URL}/api/v1/emotion-reports/webhook?secret=${cfg.EMOTION_WEBHOOK_SECRET}`;
    const maxMinutes = session.durationMinutes + 15;

    const child = spawn(
      cfg.EMOTION_AGENT_PYTHON,
      ['emotion_agent.py', '--room', session.roomName, '--auto-end', '--fps', '1', '--max-minutes', String(maxMinutes)],
      {
        cwd: cfg.EMOTION_AGENT_DIR,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          LIVEKIT_URL: cfg.LIVEKIT_URL,
          LIVEKIT_API_KEY: cfg.LIVEKIT_API_KEY,
          LIVEKIT_API_SECRET: cfg.LIVEKIT_API_SECRET,
          REPORT_WEBHOOK_URL: webhook,
          EMOTION_TEACHER_IDENTITIES: teacherIds,
          PYTHONUNBUFFERED: '1',
        },
      },
    );
    processes.set(liveSessionId, child);

    // Journaux de l'agent : on garde la fin, en masquant les secrets (l'URL du webhook contient le secret).
    let tail = '';
    const keep = (chunk: Buffer) => {
      tail = (tail + chunk.toString('utf8')).slice(-4000);
    };
    child.stdout?.on('data', keep);
    child.stderr?.on('data', keep);

    child.on('error', async (error) => {
      processes.delete(liveSessionId);
      console.error('Agent d\'analyse impossible a lancer :', error.message);
      await prisma.emotionAnalysis.updateMany({ where: { id: analysis.id, status: 'running' }, data: { status: 'failed', endedAt: new Date() } });
    });

    child.on('exit', async (code) => {
      processes.delete(liveSessionId);
      const safeTail = tail.split(cfg.EMOTION_WEBHOOK_SECRET).join('***').split(cfg.LIVEKIT_API_SECRET).join('***');
      if (code !== 0) console.error(`Agent d'analyse termine avec le code ${code}. Fin des journaux :\n${safeTail}`);
      // updateMany : une analyse déjà « stopped » ou « finished » (webhook reçu) n'est pas écrasée.
      await prisma.emotionAnalysis.updateMany({
        where: { id: analysis.id, status: 'running' },
        data: { status: code === 0 ? 'finished' : 'failed', endedAt: new Date(), exitCode: code ?? null },
      });
    });

    return { id: analysis.id, status: 'running' as const };
  }

  async stop(actor: Actor, liveSessionId: string) {
    await this.loadSession(actor, liveSessionId, true);
    const child = processes.get(liveSessionId);
    if (!child) throw new Conflict("Aucune analyse n'est en cours");
    await prisma.emotionAnalysis.updateMany({
      where: { liveSessionId, status: 'running' },
      data: { status: 'stopped', endedAt: new Date() },
    });
    // Sous Windows, kill() arrête brutalement : le rapport risque de ne pas être produit.
    child.kill();
    return { status: 'stopped' as const };
  }

  async status(actor: Actor, liveSessionId: string) {
    const session = await this.loadSession(actor, liveSessionId, false);
    const active = processes.has(liveSessionId);
    if (actor.role === 'student') return { active };
    const last = await prisma.emotionAnalysis.findFirst({ where: { liveSessionId: session.id }, orderBy: { startedAt: 'desc' } });
    return { active, last };
  }

  async listReports(actor: Actor, liveSessionId: string) {
    await this.loadSession(actor, liveSessionId, true);
    return prisma.emotionReport.findMany({
      where: { liveSessionId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true, summary: true },
    });
  }

  async reportFile(actor: Actor, reportId: string): Promise<{ path: string; filename: string }> {
    const report = await prisma.emotionReport.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFound('Rapport introuvable');
    await this.loadSession(actor, report.liveSessionId, true);
    return { path: report.pdfPath, filename: `rapport-emotions-${report.createdAt.toISOString().slice(0, 10)}.pdf` };
  }

  /** Appelé par le webhook de l'agent. */
  async receiveReport(roomName: string, pdf: Buffer, json: Buffer): Promise<string> {
    const session = await prisma.liveSession.findUnique({ where: { roomName } });
    if (!session) throw new NotFound('Salle inconnue');
    if (pdf.subarray(0, 4).toString('latin1') !== '%PDF') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Le fichier PDF est invalide');
    }
    let summary: Prisma.InputJsonValue;
    try {
      summary = JSON.parse(json.toString('utf8')) as Prisma.InputJsonValue;
    } catch {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Le fichier JSON est invalide');
    }

    const dir = path.resolve(env.EMOTION_REPORTS_DIR);
    await mkdir(dir, { recursive: true });
    const base = randomBytes(16).toString('hex');
    const pdfPath = path.join(dir, `${base}.pdf`);
    const jsonPath = path.join(dir, `${base}.json`);
    await writeFile(pdfPath, pdf);
    await writeFile(jsonPath, json);

    const report = await prisma.emotionReport.create({
      data: { liveSessionId: session.id, pdfPath, jsonPath, summary },
    });
    await prisma.emotionAnalysis.updateMany({
      where: { liveSessionId: session.id, status: 'running' },
      data: { status: 'finished', endedAt: new Date() },
    });
    await notificationsService.createMany([
      {
        userId: session.trainerId,
        title: "Rapport d'analyse disponible",
        message: `Le rapport d'analyse de « ${session.title} » est pret.`,
        type: 'course' as const,
        targetUrl: `/live/${session.id}`,
      },
    ]);
    return report.id;
  }

  /** Supprime les rapports plus anciens que la durée de conservation. */
  async purgeOldReports(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - env.EMOTION_REPORT_RETENTION_DAYS * 86_400_000);
    const old = await prisma.emotionReport.findMany({ where: { createdAt: { lt: cutoff } } });
    for (const report of old) {
      await unlink(report.pdfPath).catch(() => undefined);
      await unlink(report.jsonPath).catch(() => undefined);
    }
    if (old.length > 0) await prisma.emotionReport.deleteMany({ where: { id: { in: old.map((r) => r.id) } } });
    return old.length;
  }
}

export const emotionAnalysisService = new EmotionAnalysisService();

/** Purge quotidienne à 03h30. À démarrer dans server.ts. */
export function startEmotionReportPurge(): void {
  cron.schedule('30 3 * * *', () => {
    emotionAnalysisService.purgeOldReports().catch((error: unknown) => {
      console.error('Purge des rapports d\'analyse en echec', error);
    });
  });
}