import type { Prisma, CourseStatus, CourseLevel, Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import { notificationsService } from '../notifications/notifications.service.js';

interface Actor {
  id: string;
  role: PrismaRole;
}

async function resolveCategory(categoryId?: string, category?: string) {
  if (categoryId) {
    const found = await prisma.category.findUnique({ where: { id: categoryId } });
    if (!found) throw new NotFound('Categorie introuvable');
    return found;
  }
  if (category) {
    const found = await prisma.category.findFirst({
      where: { OR: [{ id: category }, { slug: category }, { name: category }] },
    });
    if (!found) throw new NotFound('Categorie introuvable');
    return found;
  }
  throw new NotFound('Categorie introuvable');
}

async function enrichCourse(course: {
  id: string;
  title: string;
  shortDescription: string | null;
  description: string | null;
  categoryId: string;
  language: string;
  level: CourseLevel;
  status: CourseStatus;
  price: Prisma.Decimal;
  coverImageUrl: string | null;
  trainerId: string;
  createdAt: Date;
  updatedAt: Date;
  category?: { id: string; name: string; slug: string } | null;
  trainer?: { userId: string } | null;
}) {
  const [lessonCount, studentIds, progressRows, approvedReviews] = await Promise.all([
    prisma.lesson.count({ where: { courseId: course.id } }),
    prisma.lessonProgress.findMany({
      where: { courseId: course.id },
      select: { studentId: true },
      distinct: ['studentId'],
    }),
    prisma.lessonProgress.findMany({
      where: { courseId: course.id },
      select: { status: true },
    }),
    prisma.review.findMany({
      where: { courseId: course.id, status: 'approved' },
      select: { rating: true },
    }),
  ]);

  const studentCount = studentIds.length;
  const completionRate =
    progressRows.length === 0
      ? 0
      : Math.round(
          (progressRows.filter((row) => row.status === 'completed').length / progressRows.length) *
            100,
        );
  const rating =
    approvedReviews.length === 0
      ? null
      : Math.round(
          (approvedReviews.reduce((sum, review) => sum + review.rating, 0) /
            approvedReviews.length) *
            100,
        ) / 100;

  return {
    ...course,
    price: Number(course.price),
    lessonCount,
    studentCount,
    rating,
    completionRate,
  };
}

export class CoursesService {
  async list(
    actor: Actor,
    query: {
      page: number;
      pageSize: number;
      search?: string;
      category?: string;
      status?: CourseStatus;
      trainerId?: string;
      level?: CourseLevel;
      sortBy?: string;
      sortDirection?: 'asc' | 'desc';
    },
  ): Promise<Paginated<unknown>> {
    const where: Prisma.CourseWhereInput = {};

    if (actor.role === 'student') {
      where.status = 'published';
    } else if (actor.role === 'trainer') {
      where.trainerId = actor.id;
    }

    if (actor.role === 'admin' || actor.role === 'trainer') {
      if (query.status) where.status = query.status;
      if (query.trainerId) where.trainerId = query.trainerId;
    }
    if (query.level) where.level = query.level;
    if (query.search) {
      where.OR = [
        { title: { contains: query.search } },
        { shortDescription: { contains: query.search } },
        { description: { contains: query.search } },
      ];
    }
    if (query.category) {
      const category = await resolveCategory(undefined, query.category);
      where.categoryId = category.id;
    }

    const sortField =
      query.sortBy === 'title'
        ? 'title'
        : query.sortBy === 'price'
          ? 'price'
          : query.sortBy === 'status'
            ? 'status'
            : 'createdAt';
    const direction = query.sortDirection ?? 'desc';

    const [courses, total] = await prisma.$transaction([
      prisma.course.findMany({
        where,
        include: { category: true, trainer: true },
        orderBy: { [sortField]: direction },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.course.count({ where }),
    ]);

    const items = await Promise.all(courses.map(enrichCourse));
    return paginate(items, total, query.page, query.pageSize);
  }

  async get(actor: Actor, id: string) {
    const course = await prisma.course.findUnique({
      where: { id },
      include: { category: true, trainer: true },
    });
    if (!course) throw new NotFound('Cours introuvable');
    this.checkRead(actor, course);
    return enrichCourse(course);
  }

  async create(
    actor: Actor,
    input: {
      title: string;
      shortDescription?: string | null;
      description?: string | null;
      categoryId?: string;
      category?: string;
      trainerId?: string;
      language: string;
      level?: CourseLevel;
      price?: number;
      coverImageUrl?: string | null;
    },
  ) {
    if (actor.role !== 'trainer' && actor.role !== 'admin') {
      throw new Forbidden('Seuls les formateurs et admins peuvent creer un cours');
    }
    let trainerId: string;
    if (actor.role === 'trainer') {
      trainerId = actor.id;
    } else {
      if (!input.trainerId) {
        throw new Conflict('trainerId est requis pour creer un cours en tant quadmin');
      }
      const trainer = await prisma.trainerProfile.findUnique({
        where: { userId: input.trainerId },
      });
      if (!trainer) throw new NotFound('Formateur introuvable');
      trainerId = trainer.userId;
    }
    const category = await resolveCategory(input.categoryId, input.category);

    const course = await prisma.course.create({
      data: {
        title: input.title,
        ...(input.shortDescription !== undefined
          ? { shortDescription: input.shortDescription }
          : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        categoryId: category.id,
        language: input.language,
        level: input.level ?? 'all',
        price: input.price ?? 0,
        ...(input.coverImageUrl !== undefined ? { coverImageUrl: input.coverImageUrl } : {}),
        trainerId,
      },
      include: { category: true, trainer: true },
    });
    return enrichCourse(course);
  }

  async update(actor: Actor, id: string, input: Record<string, unknown>) {
    const course = await this.findManaged(actor, id);
    const category =
      input.categoryId !== undefined || input.category !== undefined
        ? await resolveCategory(
            input.categoryId as string | undefined,
            input.category as string | undefined,
          )
        : null;

    const updated = await prisma.course.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title as string } : {}),
        ...(input.shortDescription !== undefined
          ? { shortDescription: input.shortDescription as string | null }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description as string | null }
          : {}),
        ...(category ? { categoryId: category.id } : {}),
        ...(input.language !== undefined ? { language: input.language as string } : {}),
        ...(input.level !== undefined ? { level: input.level as CourseLevel } : {}),
        ...(input.price !== undefined ? { price: input.price as number } : {}),
        ...(input.coverImageUrl !== undefined
          ? { coverImageUrl: input.coverImageUrl as string | null }
          : {}),
        ...(course.status === 'published' ? {} : {}),
      },
      include: { category: true, trainer: true },
    });
    return enrichCourse(updated);
  }

  async delete(actor: Actor, id: string) {
    await this.findManaged(actor, id);
    const [lessonProgressCount, enrollmentCount] = await Promise.all([
      prisma.lessonProgress.count({ where: { courseId: id } }),
      prisma.enrollment.count({ where: { courseId: id } }),
    ]);
    if (lessonProgressCount > 0) {
      throw new Conflict('Ce cours a des inscriptions ou progressions');
    }
    if (enrollmentCount > 0) {
      throw new Conflict('Ce cours est associe a des inscriptions');
    }
    await prisma.course.delete({ where: { id } });
  }

  async transition(
    actor: Actor,
    id: string,
    target: 'pending' | 'published' | 'rejected' | 'unpublished',
    reason?: string,
  ) {
    const course = await this.findManaged(actor, id);

    if (target === 'pending') {
      if (course.status !== 'draft') throw new Conflict('Seul un cours draft peut etre soumis');
    } else if (target === 'published') {
      if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut publier');
      if (course.status !== 'pending') throw new Conflict('Seul un cours pending peut etre publie');
    } else if (target === 'rejected') {
      if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut rejeter');
      if (course.status !== 'pending') throw new Conflict('Seul un cours pending peut etre rejete');
    } else if (target === 'unpublished') {
      if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut depublier');
      if (course.status !== 'published')
        throw new Conflict('Seul un cours published peut etre depublie');
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.course.update({
        where: { id },
        data: { status: target },
        include: { category: true, trainer: true },
      });
      const notification =
        target === 'published'
          ? await notificationsService.createWithin(tx, {
              userId: course.trainerId,
              title: 'Cours publie',
              message: `Votre cours « ${course.title} » est maintenant publie.`,
              type: 'course',
              targetUrl: `/courses/${course.id}`,
            })
          : null;
      return { updated, notification };
    });
    if (result.notification) notificationsService.publish(result.notification);
    void reason;
    return enrichCourse(result.updated);
  }

  private checkRead(actor: Actor, course: { status: CourseStatus; trainerId: string }) {
    if (actor.role === 'student' && course.status !== 'published') {
      throw new Forbidden('Ce cours nest pas publie');
    }
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce cours appartient a un autre formateur');
    }
  }

  private async findManaged(actor: Actor, id: string) {
    const course = await prisma.course.findUnique({
      where: { id },
      include: { category: true, trainer: true },
    });
    if (!course) throw new NotFound('Cours introuvable');
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce cours appartient a un autre formateur');
    }
    if (actor.role === 'student') {
      throw new Forbidden('Les etudiants ne gerent pas les cours');
    }
    return course;
  }

  private async requireTrainer(input: { trainerId?: string }): Promise<string> {
    void input;
    throw new Forbidden('Precisez le formateur via le compte formateur authentifie');
  }
}
