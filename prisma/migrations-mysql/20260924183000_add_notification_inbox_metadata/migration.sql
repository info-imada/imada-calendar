-- Additive Calendar-only metadata for the in-app notification inbox.
-- No Laravel table or existing column is altered or removed.

-- AlterTable
ALTER TABLE `calendar_notifications`
    ADD COLUMN `kind` VARCHAR(64) NULL,
    ADD COLUMN `entityType` VARCHAR(64) NULL,
    ADD COLUMN `entityId` VARCHAR(191) NULL,
    ADD COLUMN `href` VARCHAR(2048) NULL,
    ADD COLUMN `dedupeKey` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `calendar_notifications_dedupeKey_key` ON `calendar_notifications`(`dedupeKey`);

-- CreateIndex
CREATE INDEX `calendar_notifications_userId_createdAt_idx` ON `calendar_notifications`(`userId`, `createdAt`);
