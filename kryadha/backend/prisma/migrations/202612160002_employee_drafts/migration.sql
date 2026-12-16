CREATE TABLE `employee_drafts` (
  `userId` INTEGER NOT NULL,
  `revision` INTEGER NOT NULL DEFAULT 0,
  `content` MEDIUMTEXT NOT NULL,
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`userId`),
  CONSTRAINT `employee_drafts_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
