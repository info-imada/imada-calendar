ALTER TABLE `calendar_users` ADD COLUMN `defaultWorkScope` VARCHAR(199) NULL;

ALTER TABLE `calendar_activities`
  ADD COLUMN `customerLocationId` VARCHAR(191) NULL,
  ADD COLUMN `machineReference` VARCHAR(255) NULL,
  ADD CONSTRAINT `calendar_activities_customerLocationId_fkey`
    FOREIGN KEY (`customerLocationId`) REFERENCES `calendar_customer_locations` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
