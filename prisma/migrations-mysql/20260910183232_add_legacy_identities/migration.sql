-- CreateTable
CREATE TABLE `calendar_legacy_identities` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `source` VARCHAR(64) NOT NULL,
    `legacyUserId` VARCHAR(191) NOT NULL,
    `legacyEmail` VARCHAR(320) NOT NULL,
    `legacyRoleKey` VARCHAR(64) NULL,
    `requestedRoleKey` VARCHAR(64) NULL,
    `activatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `calendar_legacy_identities_userId_key`(`userId`),
    UNIQUE INDEX `calendar_legacy_identities_source_legacyUserId_key`(`source`, `legacyUserId`),
    UNIQUE INDEX `calendar_legacy_identities_source_legacyEmail_key`(`source`, `legacyEmail`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `calendar_legacy_identities` ADD CONSTRAINT `calendar_legacy_identities_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `calendar_users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
