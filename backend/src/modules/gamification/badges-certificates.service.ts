import type { Prisma, Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import { GamificationService } from './gamification.service.js';
import { generateCertificatePdf } from './gamification.js';
import type { MailService } from '../auth/mail.js';

interface Actor { id: string; role: PrismaRole }

export class BadgesCertificatesService {
  constructor(
    private readonly gamification: GamificationService,
    private readonly mail: MailService,
  ) {}

  async listBadges(query: { page: number; pageSize: number; search?: string; sortBy?: string; sortDirection?: 'asc'|'desc' }): Promise<Paginated<unknown>> {
    const where: Prisma.BadgeWhereInput = query.search
      ? { OR: [{ name: { contains: query.search } }, { description: { contains: query.search } }] }
      : {};
    const orderBy: Prisma.BadgeOrderByWithRelationInput =
      query.sortBy === 'xpReward'
        ? { xpReward: query.sortDirection ?? 'asc' }
        : query.sortBy === 'name'
          ? { name: query.sortDirection ?? 'asc' }
          : { createdAt: 'desc' };
    const [items, total] = await prisma.$transaction([
      prisma.badge.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.badge.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async createBadge(input: {
    name: string; description: string; icon: string;
    xpReward?: number; rule: unknown; isLocked?: boolean;
  }) {
    const existing = await prisma.badge.findUnique({ where: { name: input.name } });
    if (existing) throw new Conflict('Ce badge existe deja');
    return prisma.badge.create({
      data: {
        name: input.name,
        description: input.description,
        icon: input.icon,
        xpReward: input.xpReward ?? 0,
        rule: input.rule as Prisma.InputJsonObject,
        isLocked: input.isLocked ?? true,
      },
    });
  }

  async updateBadge(id: string, input: Record<string, unknown>) {
    const badge = await prisma.badge.findUnique({ where: { id } });
    if (!badge) throw new NotFound('Badge introuvable');
    if (input.name !== undefined) {
      const existing = await prisma.badge.findFirst({
        where: { name: input.name as string, id: { not: id } },
      });
      if (existing) throw new Conflict('Ce nom de badge est deja utilise');
    }
    const data: Prisma.BadgeUpdateInput = {};
    if (input.name !== undefined) data.name = input.name as string;
    if (input.description !== undefined) data.description = input.description as string;
    if (input.icon !== undefined) data.icon = input.icon as string;
    if (input.xpReward !== undefined) data.xpReward = input.xpReward as number;
    if (input.rule !== undefined) data.rule = input.rule as Prisma.InputJsonObject;
    if (input.isLocked !== undefined) data.isLocked = input.isLocked as boolean;
    return prisma.badge.update({ where: { id }, data });
  }

  async deleteBadge(id: string) {
    const badge = await prisma.badge.findUnique({
      where: { id },
      include: { _count: { select: { studentBadges: true } } },
    });
    if (!badge) throw new NotFound('Badge introuvable');
    if (badge._count.studentBadges > 0) throw new Conflict('Ce badge a deja ete attribue');
    await prisma.badge.delete({ where: { id } });
  }

  async studentBadges(studentId: string) {
    return prisma.studentBadge.findMany({
      where: { studentId },
      include: { badge: true },
      orderBy: { awardedAt: 'desc' },
    });
  }

  async awardBadge(actor: Actor, badgeId: string, studentId: string) {
    if (actor.role !== 'admin' && actor.role !== 'trainer') {
      throw new Forbidden('Seul un admin ou un formateur peut attribuer un badge');
    }
    const [badge, student] = await Promise.all([
      prisma.badge.findUnique({ where: { id: badgeId } }),
      prisma.user.findUnique({ where: { id: studentId } }),
    ]);
    if (!badge) throw new NotFound('Badge introuvable');
    if (!student) throw new NotFound('Etudiant introuvable');

    const existing = await prisma.studentBadge.findUnique({
      where: { studentId_badgeId: { studentId, badgeId } },
    });
    if (existing) throw new Conflict('Ce badge est deja obtenu');

    const profile = await prisma.studentProfile.findUnique({ where: { userId: studentId } });
    if (!profile) throw new NotFound('Profil etudiant introuvable');
    const [lessonCount, quizCount, courseCount] = await Promise.all([
      prisma.lessonProgress.count({ where: { studentId, status: 'completed' } }),
      prisma.quizAttempt.count({ where: { studentId, status: { in: ['submitted', 'corrected'] }, percentage: { gte: 70 } } }),
      prisma.enrollment.count({ where: { studentId, status: 'completed' } }),
    ]);
    const satisfied = this.gamification.evaluateBadgeRule(badge.rule, {
      xp_gte: profile.xp,
      lesson_completed_count: lessonCount,
      quiz_success_count: quizCount,
      streak_days: profile.streakDays,
      course_completed_count: courseCount,
    });
    if (!satisfied) throw new Conflict('La regle du badge nest pas satisfaite');

    const awarded = await prisma.$transaction(async (tx) => {
      const studentBadge = await tx.studentBadge.create({ data: { studentId, badgeId } });
      if (badge.xpReward > 0) await this.gamification.awardXp(studentId, badge.xpReward);
      return studentBadge;
    });
    return awarded;
  }

  async listCertificates(actor: Actor, query: { page: number; pageSize: number; studentId?: string; courseId?: string }): Promise<Paginated<unknown>> {
    const where: Prisma.CertificateWhereInput = {};
    if (actor.role === 'student') where.studentId = actor.id;
    if (actor.role === 'admin') {
      if (query.studentId) where.studentId = query.studentId;
    }
    if (query.courseId) where.courseId = query.courseId;
    const [items, total] = await prisma.$transaction([
      prisma.certificate.findMany({
        where,
        include: { student: true, course: true },
        orderBy: { issuedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.certificate.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async downloadCertificate(actor: Actor, id: string) {
    const certificate = await prisma.certificate.findUnique({
      where: { id },
      include: { student: true, course: true },
    });
    if (!certificate) throw new NotFound('Certificat introuvable');
    if (actor.role === 'student' && certificate.studentId !== actor.id) throw new Forbidden('Ce certificat vous appartient pas');
    if (actor.role !== 'student' && actor.role !== 'admin') throw new Forbidden('Acces interdit');
    if (certificate.status === 'revoked') throw new Conflict('Ce certificat est revoque');

    const config = await this.getCertificateConfig();
    const verificationUrl = `http://localhost:3000/api/v1/certificates/verify/${certificate.verificationCode}`;
    const pdfInput = {
      studentName: certificate.student.name,
      courseTitle: certificate.course.title,
      score: Number(certificate.score),
      verificationCode: certificate.verificationCode,
      verificationUrl,
      organism: config.organism,
      subtitle: config.subtitle,
      signatory: config.signatory,
      qrEnabled: config.qrEnabled,
      ...(config.logoUrl ? { logoUrl: config.logoUrl } : {}),
    };
    const pdf = await generateCertificatePdf(pdfInput);
    await prisma.certificate.update({
      where: { id },
      data: { downloadCount: { increment: 1 } },
    });
    return Buffer.from(pdf);
  }

  async verifyCertificate(code: string) {
    const certificate = await prisma.certificate.findUnique({
      where: { verificationCode: code },
      include: { student: { select: { name: true } }, course: { select: { title: true } } },
    });
    if (!certificate || certificate.status === 'revoked') throw new NotFound('Certificat introuvable');
    return {
      id: certificate.id,
      studentName: certificate.student.name,
      courseTitle: certificate.course.title,
      score: Number(certificate.score),
      issuedAt: certificate.issuedAt,
      verificationCode: certificate.verificationCode,
      status: certificate.status,
    };
  }

  async resendCertificate(actor: Actor, id: string, email?: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut renvoyer');
    const certificate = await prisma.certificate.findUnique({
      where: { id },
      include: { student: true },
    });
    if (!certificate) throw new NotFound('Certificat introuvable');
    await this.mail.sendCertificate(email ?? certificate.student.email, certificate.id);
  }

  async getCertificateConfig() {
    const existing = await prisma.certificateConfig.findUnique({
      where: { id: 'certificate-config' },
    });
    if (existing) return existing;
    return prisma.certificateConfig.create({
      data: {
        id: 'certificate-config',
        organism: 'DesignLMS',
        subtitle: 'Certificat de formation',
        signatory: 'Directeur pedagogique',
        qrEnabled: true,
      },
    });
  }

  async putCertificateConfig(input: {
    organism: string; subtitle: string; signatory: string;
    logoUrl?: string | null; qrEnabled: boolean;
  }) {
    return prisma.certificateConfig.upsert({
      where: { id: 'certificate-config' },
      update: {
        organism: input.organism,
        subtitle: input.subtitle,
        signatory: input.signatory,
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
        qrEnabled: input.qrEnabled,
      },
      create: {
        id: 'certificate-config',
        organism: input.organism,
        subtitle: input.subtitle,
        signatory: input.signatory,
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
        qrEnabled: input.qrEnabled,
      },
    });
  }
}
