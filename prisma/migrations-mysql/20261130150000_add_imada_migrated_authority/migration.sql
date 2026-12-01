-- Appending a value preserves the existing ordinals and does not reclassify users.
ALTER TABLE `calendar_users`
  MODIFY COLUMN `credentialAuthority` ENUM('UNCLASSIFIED','NATIVE','CONTROL_HORARIO','IMADA_MIGRATED')
  NOT NULL DEFAULT 'UNCLASSIFIED';
