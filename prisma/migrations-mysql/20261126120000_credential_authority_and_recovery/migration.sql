ALTER TABLE `calendar_users`
  ADD COLUMN `credentialAuthority` ENUM('UNCLASSIFIED','NATIVE','CONTROL_HORARIO') NOT NULL DEFAULT 'UNCLASSIFIED';

-- Positive evidence only. Absence of a bridge cannot establish native origin.
UPDATE `calendar_users` u
SET u.`credentialAuthority` = 'CONTROL_HORARIO'
WHERE EXISTS (
  SELECT 1 FROM `calendar_legacy_identities` i WHERE i.`userId` = u.`id`
) OR EXISTS (
  SELECT 1 FROM `calendar_audit_logs` a
  WHERE a.`entityType` = 'LegacyIdentity' AND a.`entityId` = u.`id`
    AND a.`action` = 'ACTIVATE_LEGACY_ACCOUNT'
);

CREATE TABLE `calendar_password_recoveries` (
  `userId` VARCHAR(191) NOT NULL,
  `tokenDigest` CHAR(64) NOT NULL,
  `legacyUserId` VARCHAR(191) NOT NULL,
  `credentialVersion` CHAR(64) NOT NULL,
  `issuedAt` DATETIME(3) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`userId`),
  UNIQUE INDEX `calendar_password_recoveries_tokenDigest_key` (`tokenDigest`),
  CONSTRAINT `calendar_password_recoveries_userId_fkey` FOREIGN KEY (`userId`)
    REFERENCES `calendar_users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
