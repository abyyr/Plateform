import { prisma } from '../../common/prisma.js';
import { Conflict, NotFound } from '../../common/errors/AppError.js';

export class CategoriesService {
  async list() {
    return prisma.category.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async listAdmin() {
    return prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async create(input: {
    name: string;
    slug: string;
    description?: string | null;
    sortOrder?: number;
    active?: boolean;
  }) {
    const existing = await prisma.category.findUnique({ where: { slug: input.slug } });
    if (existing) {
      throw new Conflict('Cette categorie existe deja');
    }
    return prisma.category.create({
      data: {
        name: input.name,
        slug: input.slug,
        ...(input.description !== undefined ? { description: input.description } : {}),
        sortOrder: input.sortOrder ?? 0,
        active: input.active ?? true,
      },
    });
  }

  async update(id: string, input: Record<string, unknown>) {
    const category = await prisma.category.findUnique({ where: { id } });
    if (!category) {
      throw new NotFound('Categorie introuvable');
    }
    if (input.slug !== undefined) {
      const existing = await prisma.category.findFirst({
        where: { slug: input.slug as string, id: { not: id } },
      });
      if (existing) {
        throw new Conflict('Ce slug est deja utilise');
      }
    }
    return prisma.category.update({ where: { id }, data: input });
  }

  async delete(id: string) {
    const category = await prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { courses: true } } },
    });
    if (!category) {
      throw new NotFound('Categorie introuvable');
    }
    if (category._count.courses > 0) {
      throw new Conflict('Cette categorie contient des cours');
    }
    await prisma.category.delete({ where: { id } });
  }
}
