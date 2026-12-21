-- CreateTable
CREATE TABLE `Quiz` (
    `id` CHAR(36) NOT NULL,
    `courseId` CHAR(36) NOT NULL,
    `title` VARCHAR(255) NOT NULL,
    `type` ENUM('qcm', 'exam', 'assignment', 'quiz') NOT NULL,
    `durationMinutes` INTEGER NOT NULL,
    `questionCount` INTEGER NOT NULL,
    `attemptLimit` INTEGER NULL,
    `status` ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Quiz_courseId_idx`(`courseId`),
    INDEX `Quiz_status_idx`(`status`),
    INDEX `Quiz_type_idx`(`type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Question` (
    `id` CHAR(36) NOT NULL,
    `quizId` CHAR(36) NOT NULL,
    `text` TEXT NOT NULL,
    `type` ENUM('single_choice', 'multiple_choice', 'true_false', 'free_text', 'assignment') NOT NULL,
    `options` JSON NULL,
    `correctOptionIndex` INTEGER NULL,
    `correctAnswer` TEXT NULL,
    `explanation` TEXT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    INDEX `Question_quizId_idx`(`quizId`),
    INDEX `Question_sortOrder_idx`(`sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuizAttempt` (
    `id` CHAR(36) NOT NULL,
    `quizId` CHAR(36) NOT NULL,
    `studentId` CHAR(36) NOT NULL,
    `answers` JSON NOT NULL,
    `score` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `percentage` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `status` ENUM('in_progress', 'submitted', 'corrected') NOT NULL DEFAULT 'in_progress',
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `submittedAt` DATETIME(3) NULL,
    `correctedAt` DATETIME(3) NULL,
    `feedback` TEXT NULL,

    INDEX `QuizAttempt_quizId_idx`(`quizId`),
    INDEX `QuizAttempt_studentId_idx`(`studentId`),
    INDEX `QuizAttempt_status_idx`(`status`),
    INDEX `QuizAttempt_startedAt_idx`(`startedAt`),
    UNIQUE INDEX `QuizAttempt_quizId_studentId_startedAt_key`(`quizId`, `studentId`, `startedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Submission` (
    `id` CHAR(36) NOT NULL,
    `attemptId` CHAR(36) NOT NULL,
    `quizId` CHAR(36) NOT NULL,
    `studentId` CHAR(36) NOT NULL,
    `answers` JSON NOT NULL,
    `status` ENUM('submitted', 'corrected') NOT NULL DEFAULT 'submitted',
    `score` DECIMAL(10, 2) NULL,
    `percentage` DECIMAL(5, 2) NULL,
    `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `correctedAt` DATETIME(3) NULL,
    `feedback` TEXT NULL,

    UNIQUE INDEX `Submission_attemptId_key`(`attemptId`),
    INDEX `Submission_quizId_idx`(`quizId`),
    INDEX `Submission_studentId_idx`(`studentId`),
    INDEX `Submission_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Quiz` ADD CONSTRAINT `Quiz_courseId_fkey` FOREIGN KEY (`courseId`) REFERENCES `Course`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Question` ADD CONSTRAINT `Question_quizId_fkey` FOREIGN KEY (`quizId`) REFERENCES `Quiz`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuizAttempt` ADD CONSTRAINT `QuizAttempt_quizId_fkey` FOREIGN KEY (`quizId`) REFERENCES `Quiz`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuizAttempt` ADD CONSTRAINT `QuizAttempt_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Submission` ADD CONSTRAINT `Submission_attemptId_fkey` FOREIGN KEY (`attemptId`) REFERENCES `QuizAttempt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Submission` ADD CONSTRAINT `Submission_quizId_fkey` FOREIGN KEY (`quizId`) REFERENCES `Quiz`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Submission` ADD CONSTRAINT `Submission_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
