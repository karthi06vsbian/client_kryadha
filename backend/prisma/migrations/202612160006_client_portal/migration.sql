-- CreateTable
CREATE TABLE `client_accounts` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `login` VARCHAR(100) NOT NULL,
    `name` VARCHAR(170) NOT NULL,
    `company` VARCHAR(170) NOT NULL,
    `passwordHash` VARCHAR(100) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `client_accounts_login_key`(`login`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `client_sessions` (
    `digest` CHAR(64) NOT NULL,
    `clientId` INTEGER NOT NULL,
    `expires` DATETIME(3) NOT NULL,

    INDEX `client_sessions_clientId_idx`(`clientId`),
    PRIMARY KEY (`digest`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `client_access` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `clientId` INTEGER NOT NULL,
    `projectId` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,

    INDEX `client_access_projectId_idx`(`projectId`),
    UNIQUE INDEX `client_access_clientId_projectId_key`(`clientId`, `projectId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `client_meetings` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `accessId` INTEGER NOT NULL,
    `title` VARCHAR(170) NOT NULL,
    `purpose` TEXT NOT NULL,
    `start` DATETIME(3) NOT NULL,
    `end` DATETIME(3) NOT NULL,
    `link` TEXT NOT NULL,
    `status` VARCHAR(24) NOT NULL,

    INDEX `client_meetings_accessId_start_idx`(`accessId`, `start`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `client_posts` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `accessId` INTEGER NOT NULL,
    `fromAdmin` BOOLEAN NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `body` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `fileName` VARCHAR(170) NULL,
    `storageKey` VARCHAR(64) NULL,

    INDEX `client_posts_accessId_id_idx`(`accessId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `client_sessions` ADD CONSTRAINT `client_sessions_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `client_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_access` ADD CONSTRAINT `client_access_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `client_accounts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_access` ADD CONSTRAINT `client_access_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_meetings` ADD CONSTRAINT `client_meetings_accessId_fkey` FOREIGN KEY (`accessId`) REFERENCES `client_access`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_posts` ADD CONSTRAINT `client_posts_accessId_fkey` FOREIGN KEY (`accessId`) REFERENCES `client_access`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

