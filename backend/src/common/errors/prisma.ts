import { Conflict, NotFound, AppError } from './AppError.js';

interface PrismaErrorLike {
  code?: string;
  meta?: { target?: string | string[] };
}

export function mapPrismaError(error: unknown): AppError | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const prismaError = error as PrismaErrorLike;

  if (prismaError.code === 'P2002') {
    return new Conflict('Une ressource avec cette valeur existe deja');
  }
  if (prismaError.code === 'P2025') {
    return new NotFound();
  }
  if (prismaError.code === 'P2003') {
    return new Conflict('Une reference associee est inexistante');
  }

  return null;
}
