import cron from 'node-cron';
import { prisma } from '../../common/prisma.js';
import { notificationsService } from '../notifications/notifications.service.js';

const REMINDER_MINUTES = 15;

/** Envoie un rappel (étudiants inscrits + formateur) pour les sessions qui commencent dans ≤ 15 min. Une seule fois par session. */
export async function sendDueReminders(now = new Date()): Promise<number> {
  const horizon = new Date(now.getTime() + REMINDER_MINUTES * 60000);
  const due = await prisma.liveSession.findMany({
    where: { status: 'scheduled', reminderSentAt: null, scheduledAt: { gt: now, lte: horizon } },
    select: { id: true, title: true, courseId: true, trainerId: true },
  });
  let sent = 0;
  for (const session of due) {
    // Marquage atomique : deux exécutions concurrentes n'envoient pas le rappel deux fois.
    const claimed = await prisma.liveSession.updateMany({ where: { id: session.id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (claimed.count === 0) continue;
    const students = await prisma.enrollment.findMany({
      where: { courseId: session.courseId, status: { in: ['active', 'validated'] } },
      select: { studentId: true },
    });
    const userIds = [session.trainerId, ...students.map((s) => s.studentId)];
    await notificationsService.createMany(
      userIds.map((userId) => ({
        userId,
        title: 'Session live dans 15 minutes',
        message: `« ${session.title} » commence bientot.`,
        type: 'course' as const,
        targetUrl: `/live/${session.id}`,
      })),
    );
    sent += 1;
  }
  return sent;
}

/** Planifie la vérification chaque minute (node-cron, déjà présent dans les dépendances). */
export function startLiveSessionReminders(): void {
  cron.schedule('* * * * *', () => {
    sendDueReminders().catch((error: unknown) => {
      console.error('Rappels de sessions live en echec', error);
    });
  });
}
