ALTER TABLE employee_drafts DROP INDEX employee_drafts_expiresAt_idx, DROP COLUMN expiresAt;
CREATE TABLE company_drive (id INT NOT NULL PRIMARY KEY, encryptedToken TEXT NOT NULL, folderId VARCHAR(191) NOT NULL) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE saved_word_files (
 id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, ownerId INT NOT NULL, name VARCHAR(191) NOT NULL,
 remoteId VARCHAR(191) NOT NULL UNIQUE, bytes MEDIUMBLOB NOT NULL, expiresAt DATETIME(3) NOT NULL,
 INDEX saved_word_files_ownerId_expiresAt_idx(ownerId,expiresAt), INDEX saved_word_files_expiresAt_idx(expiresAt),
 FOREIGN KEY (ownerId) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
