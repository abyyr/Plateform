import type { Role as PrismaRole, UserStatus } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { hashPassword, verifyPassword } from '../../common/password.js';
import { hashToken, randomToken, createAccessToken } from '../../common/tokens.js';
import { Conflict, Forbidden, Unauthorized } from '../../common/errors/AppError.js';
import { Role } from '../../common/types.js';
import type { MailService } from './mail.js';

const REFRESH_DAYS = 7;
const RESET_HOURS = 1;

function publicUser(user: {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  role: PrismaRole;
  status: UserStatus;
  createdAt: Date;
  lastActivityAt: Date | null;
}) {
  return {
    id: user.id,
    name: user.name,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: user.phone ?? undefined,
    avatarUrl: user.avatarUrl ?? undefined,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    lastActivityAt: user.lastActivityAt ?? undefined,
  };
}

export class AuthService {
  constructor(private readonly mailService: MailService) {}

  async register(input: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role?: 'student' | 'trainer';
  }) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new Conflict('Cette adresse email est deja utilisee');
    }

    const passwordHash = await hashPassword(input.password);
    const role = input.role ?? 'student';
    const user = await prisma.user.create({
      data: {
        name: `${input.firstName} ${input.lastName}`,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        passwordHash,
        role,
        ...(role === 'student'
          ? {
              studentProfile: {
                create: {
                  initials: `${input.firstName[0] ?? ''}${input.lastName[0] ?? ''}`.toUpperCase(),
                  skills: [],
                },
              },
            }
          : {
              trainerProfile: {
                create: {
                  title: 'Formateur',
                  bio: '',
                  languages: [],
                  expertise: [],
                },
              },
            }),
      },
    });

    return this.issueSession(user);
  }

  async login(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new Unauthorized('Email ou mot de passe incorrect');
    }
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw new Unauthorized('Email ou mot de passe incorrect');
    }
    if (user.status !== 'active') {
      throw new Forbidden(`Compte ${user.status}`);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastActivityAt: new Date() },
    });
    return this.issueSession(user);
  }

  async refresh(refreshToken: string) {
    const record = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    });
    if (!record) {
      throw new Unauthorized('Refresh token invalide');
    }
    if (record.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new Unauthorized('Refresh token reutilise');
    }
    if (record.expiresAt <= new Date()) {
      throw new Unauthorized('Refresh token expire');
    }

    const user = await prisma.user.findUnique({ where: { id: record.userId } });
    if (!user || user.status !== 'active') {
      throw new Forbidden('Compte inaccessible');
    }

    const newRefreshToken = randomToken();
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(newRefreshToken),
          familyId: record.familyId,
          expiresAt: new Date(now.getTime() + REFRESH_DAYS * 24 * 60 * 60 * 1000),
        },
      });
      await tx.refreshToken.update({
        where: { id: record.id },
        data: { revokedAt: now, replacedById: created.id },
      });
    });

    return {
      user: publicUser(user),
      accessToken: createAccessToken(user.id, user.role as Role),
      refreshToken: newRefreshToken,
    };
  }

  async logout(userId: string, refreshToken?: string): Promise<void> {
    if (!refreshToken) {
      await prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return;
    }

    const record = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    });
    if (record?.userId === userId) {
      await prisma.refreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  async forgotPassword(email: string): Promise<void> {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return;
    }

    const token = randomToken();
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + RESET_HOURS * 60 * 60 * 1000),
      },
    });
    await this.mailService.sendPasswordReset(user.email, token);
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!record || record.usedAt) {
      throw new Unauthorized('Token de reinitialisation invalide');
    }
    if (record.expiresAt <= new Date()) {
      throw new Unauthorized('Token de reinitialisation expire');
    }

    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash: await hashPassword(newPassword) },
      }),
      prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  async me(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new Unauthorized('Utilisateur introuvable');
    }
    if (user.status !== 'active') {
      throw new Forbidden(`Compte ${user.status}`);
    }
    return publicUser(user);
  }

  private async issueSession(user: {
    id: string;
    role: PrismaRole;
  }) {
    const refreshToken = randomToken();
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        familyId: randomToken(18),
        expiresAt: new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000),
      },
    });

    const completeUser = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    return {
      user: publicUser(completeUser),
      accessToken: createAccessToken(user.id, completeUser.role as Role),
      refreshToken,
    };
  }
}
