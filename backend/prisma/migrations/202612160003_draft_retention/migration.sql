ALTER TABLE employee_drafts ADD COLUMN expiresAt DATETIME(3) NULL,
 ADD INDEX employee_drafts_expiresAt_idx (expiresAt);
UPDATE employee_drafts SET expiresAt = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 72 HOUR) WHERE expiresAt IS NULL;
