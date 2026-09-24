-- CreateTable
CREATE TABLE `calendar_control_horario_work_log_links` (
    `id` VARCHAR(191) NOT NULL,
    `activityId` VARCHAR(191) NOT NULL,
    `workLogId` BIGINT UNSIGNED NOT NULL,
    `previousActivityStatusId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `calendar_control_horario_work_log_links_activityId_key`(`activityId`),
    UNIQUE INDEX `calendar_control_horario_work_log_links_workLogId_key`(`workLogId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `calendar_control_horario_work_log_links` ADD CONSTRAINT `calendar_control_horario_work_log_links_activityId_fkey` FOREIGN KEY (`activityId`) REFERENCES `calendar_activities`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
