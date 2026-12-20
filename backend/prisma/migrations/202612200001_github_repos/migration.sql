-- AlterTable
ALTER TABLE `users`
    ADD COLUMN `githubUsername` VARCHAR(191) NULL,
    ADD UNIQUE INDEX `users_githubUsername_key`(`githubUsername`);

-- CreateTable
CREATE TABLE `team_repositories` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `teamId` INTEGER NOT NULL,
    `projectId` INTEGER NULL,
    `owner` VARCHAR(100) NOT NULL,
    `repo` VARCHAR(100) NOT NULL,
    `branch` VARCHAR(100) NOT NULL DEFAULT 'main',
    `webhookSecret` VARCHAR(128) NULL,
    `addedById` INTEGER NOT NULL,
    `lastSyncedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `team_repositories_teamId_idx`(`teamId`),
    INDEX `team_repositories_projectId_idx`(`projectId`),
    INDEX `team_repositories_addedById_idx`(`addedById`),
    UNIQUE INDEX `team_repositories_teamId_owner_repo_key`(`teamId`, `owner`, `repo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `github_events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `repositoryId` INTEGER NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `externalId` VARCHAR(100) NOT NULL,
    `authorLogin` VARCHAR(100) NOT NULL,
    `authorName` VARCHAR(170) NULL,
    `userId` INTEGER NULL,
    `title` VARCHAR(300) NOT NULL,
    `state` VARCHAR(40) NULL,
    `url` VARCHAR(500) NULL,
    `commitCount` INTEGER NOT NULL DEFAULT 1,
    `occurredAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `github_events_repositoryId_occurredAt_idx`(`repositoryId`, `occurredAt`),
    INDEX `github_events_userId_idx`(`userId`),
    UNIQUE INDEX `github_events_repositoryId_kind_externalId_key`(`repositoryId`, `kind`, `externalId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `team_repositories` ADD CONSTRAINT `team_repositories_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `teams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `team_repositories` ADD CONSTRAINT `team_repositories_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `team_repositories` ADD CONSTRAINT `team_repositories_addedById_fkey` FOREIGN KEY (`addedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `github_events` ADD CONSTRAINT `github_events_repositoryId_fkey` FOREIGN KEY (`repositoryId`) REFERENCES `team_repositories`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `github_events` ADD CONSTRAINT `github_events_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
