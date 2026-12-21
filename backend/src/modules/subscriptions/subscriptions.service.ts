import type { Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';

interface Actor { id: string; role: PrismaRole }

export class SubscriptionsService {
  async create(actor: Actor, plan: 'monthly' | 'yearly', currency = 'EUR') {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut souscrire');
    const active = await prisma.subscription.findFirst({
      where: { studentId: actor.id, status: 'active', expiresAt: { gt: new Date() } },
    });
    if (active) throw new Conflict('Un abonnement actif existe deja');
    const expiresAt = new Date();
    if (plan === 'monthly') expiresAt.setMonth(expiresAt.getMonth() + 1);
    else expiresAt.setFullYear(expiresAt.getFullYear() + 1);

    return prisma.subscription.create({
      data: { studentId: actor.id, plan, currency, expiresAt },
    });
  }

  async me(actor: Actor) {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut consulter son abonnement');
    const subscription = await prisma.subscription.findFirst({
      where: { studentId: actor.id },
      orderBy: { startedAt: 'desc' },
    });
    if (!subscription) throw new NotFound('Abonnement introuvable');
    return subscription;
  }

  async cancel(actor: Actor, id: string) {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut annuler');
    const subscription = await prisma.subscription.findUnique({ where: { id } });
    if (!subscription) throw new NotFound('Abonnement introuvable');
    if (subscription.studentId !== actor.id) throw new Forbidden('Cet abonnement vous appartient pas');
    if (subscription.status !== 'active') throw new Conflict('Cet abonnement est deja annule ou expire');

    return prisma.subscription.update({
      where: { id },
      data: { status: 'cancelled', cancelledAt: new Date() },
    });
  }
}
