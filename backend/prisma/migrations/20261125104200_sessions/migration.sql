CREATE TABLE `Session` (
    `id` CHAR(36) NOT NULL,
    `courseId` CHAR(36) NOT NULL,
    `trainerId` CHAR(36) NOT NULL,
    `title` VARCHAR(255) NOT NULL,
    `type` ENUM('live', 'exam', 'office_hours', 'seminar') NOT NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `endsAt` DATETIME(3) NOT NULL,
    `roomOrUrl` VARCHAR(2048) NOT NULL,
    `status` ENUM('scheduled', 'live', 'completed', 'cancelled') NOT NULL DEFAULT 'scheduled',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Session_trainerId_startsAt_endsAt_idx`(`trainerId`, `startsAt`, `endsAt`),
    INDEX `Session_courseId_startsAt_idx`(`courseId`, `startsAt`),
    INDEX `Session_status_startsAt_idx`(`status`, `startsAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SessionParticipant` (
    `sessionId` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `joinedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `remindedAt` DATETIME(3) NULL,

    INDEX `SessionParticipant_userId_joinedAt_idx`(`userId`, `joinedAt`),
    PRIMARY KEY (`sessionId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Session`
    ADD CONSTRAINT `Session_courseId_fkey`
    FOREIGN KEY (`courseId`) REFERENCES `Course`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `Session`
    ADD CONSTRAINT `Session_trainerId_fkey`
    FOREIGN KEY (`trainerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `SessionParticipant`
    ADD CONSTRAINT `SessionParticipant_sessionId_fkey`
    FOREIGN KEY (`sessionId`) REFERENCES `Session`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `SessionParticipant`
    ADD CONSTRAINT `SessionParticipant_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
