import type { Prisma, Role as PrismaRole, UserStatus } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { hashPassword, verifyPassword } from '../../common/password.js';
import { randomToken } from '../../common/tokens.js';
import { Conflict, Forbidden, NotFound, Unauthorized } from '../../common/errors/AppError.js';
import type { MailService } from '../auth/mail.js';

const allowedSortFields: Record<string, Prisma.UserOrderByWithRelationInput> = {
  name: { name: 'asc' },
  email: { email: 'asc' },
  role: { role: 'asc' },
  status: { status: 'asc' },
  createdAt: { createdAt: 'asc' },
};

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

export class UsersService {
  constructor(private readonly mailService: MailService) {}

  async list(query: {
    page: number;
    pageSize: number;
    search?: string;
    sortBy?: string;
    sortDirection?: 'asc' | 'desc';
    role?: PrismaRole;
    status?: UserStatus;
  }): Promise<Paginated<ReturnType<typeof publicUser>>> {
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { email: { contains: query.search } },
              { firstName: { contains: query.search } },
              { lastName: { contains: query.search } },
            ],
          }
        : {}),
    };

    let orderBy: Prisma.UserOrderByWithRelationInput = { createdAt: 'desc' };
    if (query.sortBy && allowedSortFields[query.sortBy]) {
      const selected = allowedSortFields[query.sortBy];
      const field = Object.keys(selected ?? {})[0] as
        | 'name'
        | 'email'
        | 'role'
        | 'status'
        | 'createdAt';
      orderBy = { [field]: query.sortDirection ?? 'asc' } as Prisma.UserOrderByWithRelationInput;
    }

    const [users, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.user.count({ where }),
    ]);

    return paginate(users.map(publicUser), total, query.page, query.pageSize);
  }

  async create(input: {
    firstName: string;
    lastName: string;
    email: string;
    role: PrismaRole;
    status?: UserStatus;
    temporaryPassword?: string;
    password?: string;
    emailWelcome?: boolean;
  }) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new Conflict('Cette adresse email est deja utilisee');
    }

    const temporaryPassword = input.temporaryPassword ?? input.password;
    const password = temporaryPassword ?? randomToken(18);
    const passwordHash = await hashPassword(password);
    const role = input.role;

    const user = await prisma.user.create({
      data: {
        name: `${input.firstName} ${input.lastName}`,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        passwordHash,
        role,
        status: input.status ?? 'active',
        ...(role === 'student'
          ? {
              studentProfile: {
                create: {
                  initials: `${input.firstName[0] ?? ''}${input.lastName[0] ?? ''}`.toUpperCase(),
                  skills: [],
                },
              },
            }
          : role === 'trainer'
            ? {
                trainerProfile: {
                  create: {
                    title: 'Formateur',
                    bio: '',
                    languages: [],
                    expertise: [],
                  },
                },
              }
            : {}),
      },
    });

    if (input.emailWelcome) {
      await this.mailService.sendWelcome(user.email, temporaryPassword);
    }
    return publicUser(user);
  }

  async getById(id: string) {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFound('Utilisateur introuvable');
    }
    return publicUser(user);
  }

  async update(
    actor: { id: string; role: PrismaRole },
    id: string,
    input: Record<string, unknown>,
  ) {
    const target = await prisma.user.findUnique({
      where: { id },
      include: { studentProfile: true, trainerProfile: true },
    });
    if (!target) {
      throw new NotFound('Utilisateur introuvable');
    }
    if (actor.role !== 'admin' && actor.id !== id) {
      throw new Forbidden('Vous ne pouvez modifier que votre propre profil');
    }

    if (actor.role !== 'admin') {
      if ('role' in input || 'status' in input) {
        throw new Forbidden('role et status ne peuvent etre modifies que par un admin');
      }
    }

    const { firstName, lastName, phone, avatarUrl, bio, location, skills, role, status } =
      input as {
        firstName?: string;
        lastName?: string;
        phone?: string | null;
        avatarUrl?: string | null;
        bio?: string | null;
        location?: string | null;
        skills?: string[];
        role?: PrismaRole;
        status?: UserStatus;
      };

    if (status && status !== 'active') {
      await this.guardAdminStatusChange(actor, target, status);
    }
    if (role && target.role === 'admin' && role !== 'admin') {
      if (target.id === actor.id) {
        throw new Conflict('Un admin ne peut pas retirer son propre role admin');
      }
      const activeAdmins = await prisma.user.count({
        where: { role: 'admin', status: 'active' },
      });
      if (activeAdmins <= 1) {
        throw new Conflict('Impossible de retirer le dernier admin actif');
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const userUpdate: Prisma.UserUpdateInput = {
        ...(firstName !== undefined ? { firstName } : {}),
        ...(lastName !== undefined
          ? { lastName, name: `${firstName ?? target.firstName} ${lastName}` }
          : firstName !== undefined
            ? { name: `${firstName} ${target.lastName}` }
            : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(avatarUrl !== undefined ? { avatarUrl } : {}),
        ...(actor.role === 'admin' && role !== undefined ? { role } : {}),
        ...(actor.role === 'admin' && status !== undefined ? { status } : {}),
      };

      const result = await tx.user.update({
        where: { id },
        data: userUpdate,
      });

      if (bio !== undefined || location !== undefined || skills !== undefined) {
        if (target.studentProfile) {
          await tx.studentProfile.update({
            where: { userId: id },
            data: {
              ...(bio !== undefined ? { bio } : {}),
              ...(location !== undefined ? { location } : {}),
              ...(skills !== undefined ? { skills } : {}),
            },
          });
        } else if (target.trainerProfile) {
          const trainerData: Prisma.TrainerProfileUpdateInput = {};
          if (bio !== undefined && bio !== null) {
            trainerData.bio = bio;
          }
          if (location !== undefined) {
            trainerData.location = location;
          }
          if (skills !== undefined) {
            trainerData.expertise = skills;
          }
          await tx.trainerProfile.update({
            where: { userId: id },
            data: trainerData,
          });
        }
      }

      return result;
    });

    if (status && status !== 'active') {
      await this.revokeUserTokens(id);
    }
    if (role && role !== target.role) {
      await this.revokeUserTokens(id);
    }

    return publicUser(updated);
  }

  async setStatus(actor: { id: string; role: PrismaRole }, id: string, status: UserStatus) {
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) {
      throw new NotFound('Utilisateur introuvable');
    }

    await this.guardAdminStatusChange(actor, target, status);
    const updated = await prisma.user.update({
      where: { id },
      data: { status },
    });
    if (status !== 'active') {
      await this.revokeUserTokens(id);
    }
    return publicUser(updated);
  }

  async activate(actor: { id: string; role: PrismaRole }, id: string) {
    return this.setStatus(actor, id, 'active');
  }

  async deactivate(actor: { id: string; role: PrismaRole }, id: string) {
    return this.setStatus(actor, id, 'inactive');
  }

  async reminder(id: string) {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFound('Utilisateur introuvable');
    }
    await this.mailService.sendReminder(user.email);
  }

  async changePassword(
    userId: string,
    oldPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFound('Utilisateur introuvable');
    }
    if (!(await verifyPassword(user.passwordHash, oldPassword))) {
      throw new Unauthorized('Ancien mot de passe incorrect');
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { passwordHash: await hashPassword(newPassword) },
      }),
      prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  private async revokeUserTokens(userId: string): Promise<void> {
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async guardAdminStatusChange(
    actor: { id: string; role: PrismaRole },
    target: { id: string; role: PrismaRole },
    status: UserStatus,
  ): Promise<void> {
    if (target.id === actor.id && status !== 'active') {
      throw new Conflict('Un admin ne peut pas se desactiver lui-meme');
    }
    if (target.role === 'admin' && status !== 'active') {
      const activeAdmins = await prisma.user.count({
        where: { role: 'admin', status: 'active' },
      });
      if (activeAdmins <= 1) {
        throw new Conflict('Impossible de retirer le dernier admin actif');
      }
    }
  }
}
