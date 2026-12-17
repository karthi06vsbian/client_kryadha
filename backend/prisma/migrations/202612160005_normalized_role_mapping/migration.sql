-- AlterTable
ALTER TABLE `roles`
    ADD COLUMN `scopeType` ENUM('GLOBAL', 'TEAM', 'PROJECT') NOT NULL DEFAULT 'TEAM',
    ADD COLUMN `rank` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `isSystem` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `users`
    ADD COLUMN `pendingApproval` BOOLEAN NOT NULL DEFAULT false,
    ADD INDEX `users_pendingApproval_active_idx`(`pendingApproval`, `active`);

-- CreateTable
CREATE TABLE `permissions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `resource` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `description` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `permissions_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role_permissions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `roleId` INTEGER NOT NULL,
    `permissionId` INTEGER NOT NULL,
    `isCeiling` BOOLEAN NOT NULL DEFAULT true,
    `isEnabled` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `role_permissions_permissionId_idx`(`permissionId`),
    UNIQUE INDEX `role_permissions_roleId_permissionId_key`(`roleId`, `permissionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_roles` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `roleId` INTEGER NOT NULL,
    `teamId` INTEGER NULL,
    `projectId` INTEGER NULL,
    `scopeKey` VARCHAR(191) NOT NULL DEFAULT 'GLOBAL',
    `assignedById` INTEGER NULL,
    `expiresAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `user_roles_userId_idx`(`userId`),
    INDEX `user_roles_roleId_idx`(`roleId`),
    INDEX `user_roles_teamId_idx`(`teamId`),
    INDEX `user_roles_projectId_idx`(`projectId`),
    INDEX `user_roles_userId_expiresAt_idx`(`userId`, `expiresAt`),
    UNIQUE INDEX `user_roles_userId_roleId_scopeKey_key`(`userId`, `roleId`, `scopeKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `roles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_permissionId_fkey` FOREIGN KEY (`permissionId`) REFERENCES `permissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `teams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_assignedById_fkey` FOREIGN KEY (`assignedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill role metadata, canonical permissions, role ceilings/toggles, and scoped user_roles
UPDATE `roles` SET `scopeType` = 'GLOBAL', `rank` = 100, `isSystem` = true WHERE `name` = 'ADMIN';
UPDATE `roles` SET `scopeType` = 'GLOBAL', `rank` = 90, `isSystem` = true WHERE `name` = 'FOUNDER';
UPDATE `roles` SET `scopeType` = 'TEAM', `rank` = 60, `isSystem` = true WHERE `name` = 'CHIEF';
UPDATE `roles` SET `scopeType` = 'TEAM', `rank` = 40, `isSystem` = true WHERE `name` = 'TEAM_LEADER';
UPDATE `roles` SET `scopeType` = 'TEAM', `rank` = 20, `isSystem` = true WHERE `name` = 'WORKER';

INSERT IGNORE INTO `permissions` (`code`, `resource`, `action`, `description`, `updatedAt`) VALUES
    ('admin', 'user', 'manage', 'Manage members, teams, roles, and settings', CURRENT_TIMESTAMP(3)),
    ('security', 'audit', 'manage', 'Manage security audits and credentials', CURRENT_TIMESTAMP(3)),
    ('global', 'org', 'read', 'Global organization visibility', CURRENT_TIMESTAMP(3)),
    ('projects', 'project', 'manage', 'Create and manage projects', CURRENT_TIMESTAMP(3)),
    ('assign', 'task', 'assign', 'Assign and reassign tasks', CURRENT_TIMESTAMP(3)),
    ('review', 'submission', 'approve', 'Review and approve submissions', CURRENT_TIMESTAMP(3)),
    ('supervise', 'task', 'supervise', 'Supervise work and send corrections', CURRENT_TIMESTAMP(3)),
    ('award', 'recognition', 'manage', 'Award credits, reviews, and certificates', CURRENT_TIMESTAMP(3)),
    ('work', 'task', 'write', 'Work on assigned tasks and workspace drafts', CURRENT_TIMESTAMP(3));

INSERT IGNORE INTO `role_permissions` (`roleId`, `permissionId`, `isCeiling`, `isEnabled`, `updatedAt`)
SELECT r.`id`, p.`id`, true,
    IF(JSON_CONTAINS(r.`permissions`, JSON_QUOTE(p.`code`)), true, false),
    CURRENT_TIMESTAMP(3)
FROM `roles` r
JOIN `permissions` p ON (
    (r.`name` = 'ADMIN' AND p.`code` IN ('admin', 'security')) OR
    (r.`name` = 'FOUNDER' AND p.`code` IN ('global', 'projects', 'assign', 'review', 'supervise', 'award')) OR
    (r.`name` = 'CHIEF' AND p.`code` IN ('assign', 'review', 'supervise', 'award', 'work')) OR
    (r.`name` = 'TEAM_LEADER' AND p.`code` IN ('assign', 'review', 'work')) OR
    (r.`name` = 'WORKER' AND p.`code` IN ('work'))
);

INSERT IGNORE INTO `user_roles` (`userId`, `roleId`, `teamId`, `projectId`, `scopeKey`, `updatedAt`)
SELECT u.`id`, u.`roleId`, NULL, NULL, 'GLOBAL', CURRENT_TIMESTAMP(3)
FROM `users` u
JOIN `roles` r ON r.`id` = u.`roleId`
WHERE r.`name` IN ('ADMIN', 'FOUNDER');

INSERT IGNORE INTO `user_roles` (`userId`, `roleId`, `teamId`, `projectId`, `scopeKey`, `updatedAt`)
SELECT t.`chiefId`, r.`id`, t.`id`, NULL, CONCAT('TEAM:', t.`id`), CURRENT_TIMESTAMP(3)
FROM `teams` t
JOIN `roles` r ON r.`name` = 'CHIEF';

INSERT IGNORE INTO `user_roles` (`userId`, `roleId`, `teamId`, `projectId`, `scopeKey`, `updatedAt`)
SELECT t.`leaderId`, r.`id`, t.`id`, NULL, CONCAT('TEAM:', t.`id`), CURRENT_TIMESTAMP(3)
FROM `teams` t
JOIN `roles` r ON r.`name` = 'TEAM_LEADER';

INSERT IGNORE INTO `user_roles` (`userId`, `roleId`, `teamId`, `projectId`, `scopeKey`, `updatedAt`)
SELECT tm.`userId`, r.`id`, tm.`teamId`, NULL, CONCAT('TEAM:', tm.`teamId`), CURRENT_TIMESTAMP(3)
FROM `team_members` tm
JOIN `roles` r ON r.`name` = 'WORKER';

INSERT IGNORE INTO `user_roles` (`userId`, `roleId`, `teamId`, `projectId`, `scopeKey`, `updatedAt`)
SELECT u.`id`, u.`roleId`, NULL, NULL, 'GLOBAL', CURRENT_TIMESTAMP(3)
FROM `users` u
LEFT JOIN `user_roles` ur ON ur.`userId` = u.`id`
WHERE ur.`id` IS NULL;
