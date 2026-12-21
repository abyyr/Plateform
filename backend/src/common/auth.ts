import type { Role as PrismaRole } from '@prisma/client';

export interface AccessTokenPayload {
  sub: string;
  role: PrismaRole;
  type: 'access';
}
