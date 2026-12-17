CREATE TABLE drive_objects (
  storageKey VARCHAR(64) PRIMARY KEY,
  name VARCHAR(191) NOT NULL,
  bytes MEDIUMBLOB NULL,
  checksum CHAR(64) NULL,
  remoteId VARCHAR(191) UNIQUE,
  draftId INT UNIQUE,
  revision INT NOT NULL DEFAULT 0,
  pending BOOLEAN NOT NULL DEFAULT TRUE,
  retryAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX drive_objects_pending_retryAt_idx (pending, retryAt)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
