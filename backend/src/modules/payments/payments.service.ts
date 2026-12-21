import type { Prisma, Role as PrismaRole, PaymentStatus, TransactionType } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import type { PaymentProvider } from './payment.provider.js';

interface Actor { id: string; role: PrismaRole }

export class PaymentsService {
  constructor(private readonly provider: PaymentProvider) {}

  async list(query: {
    page: number; pageSize: number; search?: string;
    type?: TransactionType; status?: PaymentStatus;
  }): Promise<Paginated<unknown>> {
    const where: Prisma.TransactionWhereInput = {};
    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { reference: { contains: query.search } },
        { student: { name: { contains: query.search } } },
      ];
    }
    const [items, total] = await prisma.$transaction([
      prisma.transaction.findMany({
        where,
        include: { student: true, course: true, enrollment: true, refunds: true },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.transaction.count({ where }),
    ]);
    return paginate(items.map((item) => ({ ...item, amount: Number(item.amount) })), total, query.page, query.pageSize);
  }

  async get(id: string) {
    const payment = await prisma.transaction.findUnique({
      where: { id },
      include: { student: true, course: true, enrollment: true, refunds: true },
    });
    if (!payment) throw new NotFound('Paiement introuvable');
    return { ...payment, amount: Number(payment.amount) };
  }

  async createOffline(actor: Actor, input: { enrollmentId: string; proofUrl: string; reference: string }) {
    if (actor.role !== 'admin' && actor.role !== 'student') {
      throw new Forbidden('Role invalide pour paiement hors ligne');
    }
    const enrollment = await prisma.enrollment.findUnique({
      where: { id: input.enrollmentId },
    });
    if (!enrollment) throw new NotFound('Inscription introuvable');
    if (actor.role === 'student' && enrollment.studentId !== actor.id) {
      throw new Forbidden('Cette inscription vous appartient pas');
    }
    if (enrollment.status === 'active' || enrollment.status === 'completed') {
      throw new Conflict('Inscription deja active ou terminee');
    }

    const existing = await prisma.transaction.findFirst({
      where: { enrollmentId: enrollment.id, type: 'offline', reference: input.reference },
    });
    if (existing) throw new Conflict('Ce paiement hors ligne existe deja');

    const payment = await prisma.transaction.create({
      data: {
        enrollmentId: enrollment.id,
        studentId: enrollment.studentId,
        courseId: enrollment.courseId,
        amount: enrollment.amount,
        currency: enrollment.currency,
        type: 'offline',
        status: 'pending',
        proofUrl: input.proofUrl,
        reference: input.reference,
      },
    });
    return { ...payment, amount: Number(payment.amount) };
  }

  async confirm(actor: Actor, id: string, proof?: string, reference?: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut confirmer');
    return prisma.$transaction(async (tx) => {
      const payment = await tx.transaction.findUnique({
        where: { id },
        include: { enrollment: true },
      });
      if (!payment) throw new NotFound('Paiement introuvable');
      if (payment.status === 'succeeded' || payment.status === 'processed') {
        throw new Conflict('Ce paiement est deja confirme');
      }
      if (payment.status === 'failed' || payment.status === 'refunded') {
        throw new Conflict('Ce paiement ne peut plus etre confirme');
      }

      const result = await this.provider.confirm(reference ?? payment.reference ?? payment.id);
      if (!result.succeeded) {
        await tx.transaction.update({
          where: { id },
          data: { status: 'failed', processedAt: new Date() },
        });
        throw new Conflict('Le paiement a ete refuse');
      }

      const updated = await tx.transaction.update({
        where: { id },
        data: {
          status: 'succeeded',
          reference: result.providerReference,
          proofUrl: proof ?? payment.proofUrl,
          processedAt: new Date(),
        },
      });
      await tx.enrollment.update({
        where: { id: payment.enrollmentId },
        data: { status: 'active', validatedAt: new Date() },
      });
      await tx.progress.upsert({
        where: {
          studentId_courseId: {
            studentId: payment.studentId,
            courseId: payment.courseId,
          },
        },
        update: {},
        create: {
          studentId: payment.studentId,
          courseId: payment.courseId,
          totalLessons: await tx.lesson.count({ where: { courseId: payment.courseId } }),
        },
      });
      return { ...updated, amount: Number(updated.amount) };
    });
  }

  async refund(actor: Actor, id: string, reason: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut rembourser');
    return prisma.$transaction(async (tx) => {
      const payment = await tx.transaction.findUnique({
        where: { id },
        include: { enrollment: true },
      });
      if (!payment) throw new NotFound('Paiement introuvable');
      if (payment.status === 'refunded') throw new Conflict('Ce paiement est deja rembourse');
      if (payment.status !== 'succeeded' && payment.status !== 'processed') {
        throw new Conflict('Seul un paiement reussi peut etre rembourse');
      }

      const result = await this.provider.refund(
        payment.reference ?? payment.id,
        Number(payment.amount),
      );
      if (!result.refunded) throw new Conflict('Le remboursement a echoue');

      await tx.refund.create({
        data: {
          paymentId: payment.id,
          amount: payment.amount,
          currency: payment.currency,
          reason,
        },
      });
      const updated = await tx.transaction.update({
        where: { id },
        data: { status: 'refunded', processedAt: new Date() },
      });
      await tx.enrollment.update({
        where: { id: payment.enrollmentId },
        data: { status: 'cancelled', reason },
      });
      await tx.progress.deleteMany({
        where: { studentId: payment.studentId, courseId: payment.courseId },
      });
      return { ...updated, amount: Number(updated.amount) };
    });
  }
}
