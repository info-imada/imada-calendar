ALTER TABLE `calendar_activities`
  ADD COLUMN `journeyId` VARCHAR(191) NULL,
  ADD INDEX `calendar_activities_journeyId_createdAt_idx` (`journeyId`, `createdAt`),
  ADD CONSTRAINT `calendar_activities_journeyId_fkey` FOREIGN KEY (`journeyId`)
    REFERENCES `calendar_work_logs` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `calendar_work_log_attachments`
  ADD COLUMN `activityId` VARCHAR(191) NULL,
  ADD INDEX `calendar_work_log_attachments_activityId_idx` (`activityId`),
  ADD CONSTRAINT `calendar_work_log_attachments_activityId_fkey` FOREIGN KEY (`activityId`)
    REFERENCES `calendar_activities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
