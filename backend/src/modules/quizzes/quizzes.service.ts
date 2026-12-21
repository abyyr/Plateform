import type { Prisma, Role as PrismaRole, QuizAttemptStatus } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import { appEvents } from '../../common/events.js';
import { notificationsService } from '../notifications/notifications.service.js';

interface Actor {
  id: string;
  role: PrismaRole;
}
type Answer = string | number | Array<string | number>;
interface AnswerRow {
  questionId: string;
  answer: Answer;
}

export class QuizzesService {
  async list(
    actor: Actor,
    query: {
      page: number;
      pageSize: number;
      search?: string;
      courseId?: string;
      type?: string;
      status?: string;
    },
  ): Promise<Paginated<unknown>> {
    const where: Prisma.QuizWhereInput = {};
    if (query.search) where.title = { contains: query.search };
    if (query.courseId) where.courseId = query.courseId;
    if (query.type) where.type = query.type as never;
    if (query.status) where.status = query.status as never;

    if (actor.role === 'student') {
      where.status = 'published';
      where.course = {
        enrollments: {
          some: { studentId: actor.id, status: { in: ['active', 'completed', 'validated'] } },
        },
      };
    } else if (actor.role === 'trainer') {
      where.course = { trainerId: actor.id };
    }

    const [quizzes, total] = await prisma.$transaction([
      prisma.quiz.findMany({
        where,
        include: { questions: { orderBy: { sortOrder: 'asc' } }, attempts: true },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.quiz.count({ where }),
    ]);
    return paginate(
      quizzes.map((quiz) => this.statsShape(quiz, actor)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async get(actor: Actor, id: string) {
    const quiz = await prisma.quiz.findUnique({
      where: { id },
      include: { course: true, questions: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!quiz) throw new NotFound('Quiz introuvable');

    if (actor.role === 'trainer' && quiz.course.trainerId !== actor.id) {
      throw new Forbidden('Ce quiz appartient a un autre formateur');
    }
    if (actor.role === 'student') {
      if (quiz.status !== 'published') throw new Forbidden('Ce quiz nest pas publie');
      const enrollment = await prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: actor.id, courseId: quiz.courseId } },
      });
      if (!enrollment || !['active', 'completed', 'validated'].includes(enrollment.status)) {
        throw new Forbidden('Inscription active requise');
      }
    }

    const submitted =
      actor.role === 'student'
        ? await prisma.quizAttempt.findFirst({
            where: { quizId: id, studentId: actor.id, status: { in: ['submitted', 'corrected'] } },
          })
        : null;

    return {
      ...quiz,
      questions: quiz.questions.map((question) =>
        actor.role === 'student' && !submitted
          ? {
              id: question.id,
              text: question.text,
              type: question.type,
              options: question.options,
              sortOrder: question.sortOrder,
            }
          : question,
      ),
    };
  }

  async create(
    actor: Actor,
    input: {
      courseId: string;
      title: string;
      type: string;
      durationMinutes: number;
      attemptLimit?: number | null;
      status?: string;
      questions: Record<string, unknown>[];
    },
  ) {
    const course = await prisma.course.findUnique({ where: { id: input.courseId } });
    if (!course) throw new NotFound('Cours introuvable');
    if (actor.role === 'student') throw new Forbidden('Les etudiants ne creent pas de quiz');
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce quiz appartient a un autre formateur');
    }

    return prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.create({
        data: {
          courseId: input.courseId,
          title: input.title,
          type: input.type as never,
          durationMinutes: input.durationMinutes,
          questionCount: input.questions.length,
          ...(input.attemptLimit !== undefined ? { attemptLimit: input.attemptLimit } : {}),
          ...(input.status !== undefined ? { status: input.status as never } : {}),
        },
      });
      await tx.question.createMany({
        data: input.questions.map((question, index) => {
          const data: Prisma.QuestionCreateManyInput = {
            quizId: quiz.id,
            text: question.text as string,
            type: question.type as never,
            sortOrder: index,
          };
          if (question.options !== undefined) data.options = question.options as string[];
          if (question.correctOptionIndex !== undefined)
            data.correctOptionIndex = question.correctOptionIndex as number;
          if (question.correctAnswer !== undefined)
            data.correctAnswer = question.correctAnswer as string;
          if (question.explanation !== undefined) data.explanation = question.explanation as string;
          return data;
        }),
      });
      return tx.quiz.findUniqueOrThrow({
        where: { id: quiz.id },
        include: { questions: { orderBy: { sortOrder: 'asc' } } },
      });
    });
  }

  async update(actor: Actor, id: string, input: Record<string, unknown>) {
    const quiz = await this.findManaged(actor, id);
    const questions = input.questions as Record<string, unknown>[] | undefined;
    return prisma.$transaction(async (tx) => {
      const updated = await tx.quiz.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title as string } : {}),
          ...(input.type !== undefined ? { type: input.type as never } : {}),
          ...(input.durationMinutes !== undefined
            ? { durationMinutes: input.durationMinutes as number }
            : {}),
          ...(input.attemptLimit !== undefined
            ? { attemptLimit: input.attemptLimit as number | null }
            : {}),
          ...(input.status !== undefined ? { status: input.status as never } : {}),
          ...(questions ? { questionCount: questions.length } : {}),
        },
      });
      if (questions) {
        await tx.question.deleteMany({ where: { quizId: id } });
        await tx.question.createMany({
          data: questions.map((question, index) => {
            const data: Prisma.QuestionCreateManyInput = {
              quizId: id,
              text: question.text as string,
              type: question.type as never,
              sortOrder: index,
            };
            if (question.options !== undefined) data.options = question.options as string[];
            if (question.correctOptionIndex !== undefined)
              data.correctOptionIndex = question.correctOptionIndex as number;
            if (question.correctAnswer !== undefined)
              data.correctAnswer = question.correctAnswer as string;
            if (question.explanation !== undefined)
              data.explanation = question.explanation as string;
            return data;
          }),
        });
      }
      void quiz;
      return tx.quiz.findUniqueOrThrow({
        where: { id },
        include: { questions: { orderBy: { sortOrder: 'asc' } } },
      });
    });
  }

  async delete(actor: Actor, id: string) {
    await this.findManaged(actor, id);
    const attempts = await prisma.quizAttempt.count({ where: { quizId: id } });
    if (attempts > 0) throw new Conflict('Ce quiz contient des tentatives');
    await prisma.quiz.delete({ where: { id } });
  }

  async startAttempt(actor: Actor, quizId: string) {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut tenter un quiz');
    const quiz = await prisma.quiz.findUnique({
      where: { id: quizId },
      include: { course: true },
    });
    if (!quiz) throw new NotFound('Quiz introuvable');
    if (quiz.status !== 'published') throw new Forbidden('Ce quiz nest pas publie');
    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: actor.id, courseId: quiz.courseId } },
    });
    if (!enrollment || !['active', 'completed', 'validated'].includes(enrollment.status)) {
      throw new Forbidden('Inscription active requise');
    }

    const submittedCount = await prisma.quizAttempt.count({
      where: { quizId, studentId: actor.id },
    });
    if (quiz.attemptLimit !== null && submittedCount >= quiz.attemptLimit) {
      throw new Conflict('Limite de tentatives atteinte');
    }

    return prisma.quizAttempt.create({
      data: { quizId, studentId: actor.id, answers: [] },
    });
  }

  async answer(actor: Actor, attemptId: string, answer: AnswerRow) {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut repondre');
    const attempt = await prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: { quiz: true },
    });
    if (!attempt) throw new NotFound('Tentative introuvable');
    if (attempt.studentId !== actor.id) throw new Forbidden('Cette tentative vous appartient pas');
    if (attempt.status !== 'in_progress') throw new Conflict('Cette tentative est deja soumise');
    this.checkExpired(attempt.startedAt, attempt.quiz.durationMinutes);

    const question = await prisma.question.findFirst({
      where: { id: answer.questionId, quizId: attempt.quizId },
    });
    if (!question) throw new NotFound('Question introuvable');

    const current = Array.isArray(attempt.answers)
      ? (attempt.answers as unknown as AnswerRow[])
      : [];
    const updated = current.filter((row) => row.questionId !== answer.questionId);
    updated.push(answer);
    return prisma.quizAttempt.update({
      where: { id: attemptId },
      data: { answers: JSON.parse(JSON.stringify(updated)) as Prisma.InputJsonValue },
    });
  }

  async submit(actor: Actor, attemptId: string) {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut soumettre');
    const attempt = await prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: { quiz: true },
    });
    if (!attempt) throw new NotFound('Tentative introuvable');
    const previousActivity = await prisma.user.findUnique({
      where: { id: actor.id },
      select: { lastActivityAt: true },
    });
    if (attempt.studentId !== actor.id) throw new Forbidden('Cette tentative vous appartient pas');
    if (attempt.status !== 'in_progress') throw new Conflict('Cette tentative est deja soumise');
    this.checkExpired(attempt.startedAt, attempt.quiz.durationMinutes);

    const questions = await prisma.question.findMany({
      where: { quizId: attempt.quizId },
      orderBy: { sortOrder: 'asc' },
    });
    const answers = (Array.isArray(attempt.answers)
      ? attempt.answers
      : []) as unknown as AnswerRow[];
    const answerMap = new Map(answers.map((row) => [row.questionId, row.answer]));

    let correct = 0;
    let manual = false;
    for (const question of questions) {
      const answer = answerMap.get(question.id);
      if (question.type === 'single_choice') {
        if (typeof answer === 'number' && answer === question.correctOptionIndex) correct++;
      } else if (question.type === 'true_false') {
        if (String(answer).toLowerCase() === String(question.correctAnswer).toLowerCase())
          correct++;
      } else if (question.type === 'multiple_choice') {
        const expected = question.correctAnswer
          ? (JSON.parse(question.correctAnswer) as Array<string | number>)
          : [];
        if (Array.isArray(answer) && this.sameArray(answer, expected)) correct++;
      } else {
        manual = true;
      }
    }

    const total = questions.length;
    const percentage = total === 0 ? 0 : Math.round((correct / total) * 10000) / 100;
    const status: QuizAttemptStatus = manual ? 'submitted' : 'corrected';
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.id },
        data: { lastActivityAt: now },
      });
      const updated = await tx.quizAttempt.update({
        where: { id: attemptId },
        data: {
          score: percentage,
          percentage,
          status,
          submittedAt: now,
          correctedAt: manual ? null : now,
        },
      });
      if (manual) {
        await tx.submission.create({
          data: {
            attemptId,
            quizId: attempt.quizId,
            studentId: actor.id,
            answers: JSON.parse(JSON.stringify(answers)) as Prisma.InputJsonValue,
            status: 'submitted',
            score: percentage,
            percentage,
          },
        });
      }
      const notification = manual
        ? null
        : await notificationsService.createWithin(tx, {
            userId: actor.id,
            title: 'Quiz corrige',
            message: `Votre tentative pour « ${attempt.quiz.title} » a ete corrigee (${percentage} %).`,
            type: 'quiz',
            targetUrl: `/quizzes/${attempt.quizId}`,
          });
      return { updated, notification };
    });
    if (result.notification) notificationsService.publish(result.notification);
    appEvents.emit('quiz.corrected', {
      studentId: actor.id,
      quizId: attempt.quizId,
      percentage,
      previousActivityAt: previousActivity?.lastActivityAt ?? undefined,
    });
    return result.updated;
  }

  async attempts(
    actor: Actor,
    query: {
      page: number;
      pageSize: number;
      quizId?: string;
      studentId?: string;
      status?: QuizAttemptStatus;
    },
  ): Promise<Paginated<unknown>> {
    const where: Prisma.QuizAttemptWhereInput = {};
    if (query.quizId) where.quizId = query.quizId;
    if (query.status) where.status = query.status;
    if (actor.role === 'student') where.studentId = actor.id;
    else if (actor.role === 'admin' && query.studentId) where.studentId = query.studentId;
    else if (actor.role === 'trainer') {
      where.quiz = { course: { trainerId: actor.id } };
      if (query.studentId) where.studentId = query.studentId;
    }
    const [items, total] = await prisma.$transaction([
      prisma.quizAttempt.findMany({
        where,
        include: { quiz: true, student: true, submission: true },
        orderBy: { startedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.quizAttempt.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async getAttempt(actor: Actor, id: string) {
    const attempt = await prisma.quizAttempt.findUnique({
      where: { id },
      include: { quiz: { include: { course: true } }, submission: true, student: true },
    });
    if (!attempt) throw new NotFound('Tentative introuvable');
    if (actor.role === 'student' && attempt.studentId !== actor.id)
      throw new Forbidden('Cette tentative vous appartient pas');
    if (actor.role === 'trainer' && attempt.quiz.course.trainerId !== actor.id)
      throw new Forbidden('Ce quiz appartient a un autre formateur');
    return attempt;
  }

  async correctSubmission(actor: Actor, submissionId: string, score: number, feedback?: string) {
    if (actor.role === 'student') throw new Forbidden('Seul un trainer ou admin peut corriger');
    const submission = await prisma.submission.findUnique({
      where: { id: submissionId },
      include: { quiz: { include: { course: true } }, attempt: true },
    });
    if (!submission) throw new NotFound('Soumission introuvable');
    if (actor.role === 'trainer' && submission.quiz.course.trainerId !== actor.id) {
      throw new Forbidden('Cette soumission appartient a un autre formateur');
    }
    if (submission.status === 'corrected') throw new Conflict('Cette soumission est deja corrigee');
    const previousActivity = await prisma.user.findUnique({
      where: { id: submission.studentId },
      select: { lastActivityAt: true },
    });

    const result = await prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.submission.update({
        where: { id: submissionId },
        data: {
          status: 'corrected',
          score,
          percentage: score,
          correctedAt: now,
          ...(feedback !== undefined ? { feedback } : {}),
        },
      });
      const corrected = await tx.quizAttempt.update({
        where: { id: submission.attemptId },
        data: {
          status: 'corrected',
          score,
          percentage: score,
          correctedAt: now,
          ...(feedback !== undefined ? { feedback } : {}),
        },
      });
      const notification = await notificationsService.createWithin(tx, {
        userId: submission.studentId,
        title: 'Devoir corrige',
        message: `Votre soumission pour « ${submission.quiz.title} » a ete corrigee (${score} %).`,
        type: 'quiz',
        targetUrl: `/quiz-attempts/${submission.attemptId}`,
      });
      return { corrected, notification };
    });
    notificationsService.publish(result.notification);
    appEvents.emit('quiz.corrected', {
      studentId: submission.studentId,
      quizId: submission.quizId,
      percentage: score,
      previousActivityAt: previousActivity?.lastActivityAt ?? undefined,
    });
    appEvents.emit('submission.corrected', {
      studentId: submission.studentId,
      submissionId,
      quizId: submission.quizId,
      score,
      percentage: score,
      feedback,
    });
    return result.corrected;
  }

  async stats(id: string) {
    const quiz = await prisma.quiz.findUnique({ where: { id } });
    if (!quiz) throw new NotFound('Quiz introuvable');
    const attempts = await prisma.quizAttempt.findMany({
      where: { quizId: id, status: { in: ['submitted', 'corrected'] } },
      select: { percentage: true },
    });
    const average =
      attempts.length === 0
        ? 0
        : attempts.reduce((sum, attempt) => sum + Number(attempt.percentage), 0) / attempts.length;
    const successful = attempts.filter((attempt) => Number(attempt.percentage) >= 70).length;
    return {
      quizId: id,
      averageScore: Math.round(average * 100) / 100,
      successRate:
        attempts.length === 0 ? 0 : Math.round((successful / attempts.length) * 10000) / 100,
    };
  }

  private checkExpired(startedAt: Date, durationMinutes: number) {
    if (Date.now() > startedAt.getTime() + durationMinutes * 60 * 1000) {
      throw new Conflict('Le temps imparti est expire');
    }
  }

  private sameArray(left: Array<string | number>, right: Array<string | number>) {
    if (left.length !== right.length) return false;
    const sortedLeft = [...left].map(String).sort();
    const sortedRight = [...right].map(String).sort();
    return sortedLeft.every((value, index) => value === sortedRight[index]);
  }

  private async findManaged(actor: Actor, id: string) {
    const quiz = await prisma.quiz.findUnique({
      where: { id },
      include: { course: true },
    });
    if (!quiz) throw new NotFound('Quiz introuvable');
    if (actor.role === 'student') throw new Forbidden('Les etudiants ne gerent pas les quiz');
    if (actor.role === 'trainer' && quiz.course.trainerId !== actor.id) {
      throw new Forbidden('Ce quiz appartient a un autre formateur');
    }
    return quiz;
  }

  private statsShape(
    quiz: {
      attempts: Array<{ percentage: Prisma.Decimal }>;
    },
    _actor: Actor,
  ) {
    const submitted = quiz.attempts.filter(() => true);
    const average =
      submitted.length === 0
        ? 0
        : submitted.reduce((sum, attempt) => sum + Number(attempt.percentage), 0) /
          submitted.length;
    const successful = submitted.filter((attempt) => Number(attempt.percentage) >= 70).length;
    return {
      ...quiz,
      stats: {
        averageScore: Math.round(average * 100) / 100,
        successRate:
          submitted.length === 0 ? 0 : Math.round((successful / submitted.length) * 10000) / 100,
      },
    };
  }
}
