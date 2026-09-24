-- AlterTable
ALTER TABLE `calendar_activities` ADD COLUMN `workLogStatusOverrideAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `calendar_work_logs` ADD COLUMN `activityStatusBeforeStartId` VARCHAR(191) NULL,
    ADD COLUMN `cancelledAt` DATETIME(3) NULL,
    MODIFY `status` ENUM('IN_PROGRESS', 'COMPLETION_PENDING', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'IN_PROGRESS';

-- CreateIndex
CREATE INDEX `calendar_activities_assignedToId_statusId_startsAt_idx` ON `calendar_activities`(`assignedToId`, `statusId`, `startsAt`);
