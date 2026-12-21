import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaClient, Role, UserStatus } from '@prisma/client';

const prisma = new PrismaClient();

function seedPassword(name: 'ADMIN' | 'TRAINER' | 'STUDENT'): string {
  const value = process.env[`SEED_${name}_PASSWORD`];
  if (!value) {
    throw new Error(`SEED_${name}_PASSWORD doit etre defini dans backend/.env`);
  }
  return value;
}

async function main(): Promise<void> {
  const categories = [
    ['Developpement Web', 'developpement-web'],
    ['UX/UI Design', 'ux-ui-design'],
    ['Marketing Digital', 'marketing-digital'],
  ] as const;

  for (const [name, slug] of categories) {
    await prisma.category.upsert({
      where: { slug },
      update: { name, active: true },
      create: {
        name,
        slug,
        active: true,
      },
    });
  }

  const adminPassword = await argon2.hash(seedPassword('ADMIN'));
  await prisma.user.upsert({
    where: { email: 'admin@designlms.local' },
    update: {
      name: 'Admin DesignLMS',
      firstName: 'Admin',
      lastName: 'DesignLMS',
      passwordHash: adminPassword,
      role: Role.admin,
      status: UserStatus.active,
    },
    create: {
      name: 'Admin DesignLMS',
      firstName: 'Admin',
      lastName: 'DesignLMS',
      email: 'admin@designlms.local',
      passwordHash: adminPassword,
      role: Role.admin,
      status: UserStatus.active,
    },
  });

  const trainerPassword = await argon2.hash(seedPassword('TRAINER'));
  const trainer = await prisma.user.upsert({
    where: { email: 'trainer@designlms.local' },
    update: {
      name: 'Formateur DesignLMS',
      firstName: 'Formateur',
      lastName: 'DesignLMS',
      passwordHash: trainerPassword,
      role: Role.trainer,
      status: UserStatus.active,
    },
    create: {
      name: 'Formateur DesignLMS',
      firstName: 'Formateur',
      lastName: 'DesignLMS',
      email: 'trainer@designlms.local',
      passwordHash: trainerPassword,
      role: Role.trainer,
      status: UserStatus.active,
    },
  });

  await prisma.trainerProfile.upsert({
    where: { userId: trainer.id },
    update: {
      title: 'Formateur expert',
      bio: 'Profil formateur initialise par le seed.',
      languages: ['Français'],
      expertise: ['Developpement', 'Pedagogie'],
    },
    create: {
      userId: trainer.id,
      title: 'Formateur expert',
      bio: 'Profil formateur initialise par le seed.',
      languages: ['Français'],
      expertise: ['Developpement', 'Pedagogie'],
    },
  });

  const studentPassword = await argon2.hash(seedPassword('STUDENT'));
  const student = await prisma.user.upsert({
    where: { email: 'student@designlms.local' },
    update: {
      name: 'Etudiant DesignLMS',
      firstName: 'Etudiant',
      lastName: 'DesignLMS',
      passwordHash: studentPassword,
      role: Role.student,
      status: UserStatus.active,
    },
    create: {
      name: 'Etudiant DesignLMS',
      firstName: 'Etudiant',
      lastName: 'DesignLMS',
      email: 'student@designlms.local',
      passwordHash: studentPassword,
      role: Role.student,
      status: UserStatus.active,
    },
  });

  await prisma.studentProfile.upsert({
    where: { userId: student.id },
    update: {
      initials: 'ED',
      skills: ['Apprentissage', 'Developpement'],
    },
    create: {
      userId: student.id,
      initials: 'ED',
      skills: ['Apprentissage', 'Developpement'],
    },
  });

  // ── Démo visioconférence : un cours publié, l'étudiant inscrit, 3 sessions live (planifiée, en cours, terminée) ──
  const category = await prisma.category.findUniqueOrThrow({ where: { slug: 'ux-ui-design' } });
  const demoTitle = 'Demo - Introduction au design UX';
  const course =
    (await prisma.course.findFirst({ where: { title: demoTitle, trainerId: trainer.id } })) ??
    (await prisma.course.create({
      data: {
        title: demoTitle,
        shortDescription: 'Cours de demonstration pour les sessions live',
        categoryId: category.id,
        language: 'Francais',
        status: 'published',
        trainerId: trainer.id,
      },
    }));
  await prisma.enrollment.upsert({
    where: { studentId_courseId: { studentId: student.id, courseId: course.id } },
    update: { status: 'active' },
    create: { studentId: student.id, courseId: course.id, status: 'active', type: 'manual', amount: 0 },
  });

  const hour = 3600 * 1000;
  const now = Date.now();
  const liveSessions = [
    { title: 'Demo live - Session planifiee', status: 'scheduled', scheduledAt: new Date(now + 48 * hour), startedAt: null, endedAt: null },
    { title: 'Demo live - Session en cours', status: 'live', scheduledAt: new Date(now - hour / 2), startedAt: new Date(now - hour / 4), endedAt: null },
    { title: 'Demo live - Session terminee', status: 'ended', scheduledAt: new Date(now - 48 * hour), startedAt: new Date(now - 48 * hour), endedAt: new Date(now - 47 * hour) },
  ] as const;
  for (const item of liveSessions) {
    const existing = await prisma.liveSession.findFirst({ where: { courseId: course.id, title: item.title } });
    if (existing) continue;
    const created = await prisma.liveSession.create({
      data: {
        courseId: course.id,
        trainerId: trainer.id,
        title: item.title,
        description: 'Session de demonstration creee par le seed.',
        scheduledAt: item.scheduledAt,
        durationMinutes: 60,
        status: item.status,
        startedAt: item.startedAt,
        endedAt: item.endedAt,
        roomName: `ls_seed_${item.status}_${Math.random().toString(36).slice(2, 10)}`,
      },
    });
    if (item.status === 'ended') {
      await prisma.liveSessionParticipant.createMany({
        data: [
          { sessionId: created.id, userId: trainer.id, role: 'host', joinedAt: new Date(now - 48 * hour), leftAt: new Date(now - 47 * hour), durationMinutes: 60 },
          { sessionId: created.id, userId: student.id, role: 'participant', joinedAt: new Date(now - 48 * hour + 300000), leftAt: new Date(now - 47 * hour - 300000), durationMinutes: 50 },
        ],
      });
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
