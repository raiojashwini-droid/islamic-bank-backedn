-- CreateTable
CREATE TABLE `admins` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(60) NOT NULL,
    `email` VARCHAR(120) NOT NULL,
    `full_name` VARCHAR(120) NOT NULL,
    `role` VARCHAR(80) NOT NULL DEFAULT 'Chief Verification Officer',
    `department` VARCHAR(100) NOT NULL DEFAULT 'Statement Compliance & Audit',
    `phone` VARCHAR(40) NOT NULL DEFAULT '',
    `bio` TEXT NOT NULL DEFAULT '',
    `password_hash` VARCHAR(255) NOT NULL,
    `token_version` INTEGER NOT NULL DEFAULT 1,
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `admins_username_key`(`username`),
    UNIQUE INDEX `admins_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customer_code` VARCHAR(64) NOT NULL,
    `account_name` VARCHAR(140) NOT NULL,
    `father_name` VARCHAR(120) NOT NULL,
    `mother_name` VARCHAR(120) NOT NULL,
    `spouse` VARCHAR(120) NULL,
    `mobile` VARCHAR(40) NOT NULL,
    `address` VARCHAR(255) NOT NULL,
    `account_number_masked` VARCHAR(64) NOT NULL,
    `account_number_hash` VARCHAR(128) NOT NULL,
    `account_type` VARCHAR(80) NOT NULL,
    `opening_date` DATE NOT NULL,
    `last_transaction_date` DATE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customers_customer_code_key`(`customer_code`),
    INDEX `customers_account_name_idx`(`account_name`),
    INDEX `customers_account_number_hash_idx`(`account_number_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_statements` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `statement_ref_id` VARCHAR(64) NOT NULL,
    `customer_id` INTEGER NOT NULL,
    `created_by_admin_id` INTEGER NULL,
    `account_number_masked` VARCHAR(64) NOT NULL,
    `account_number_hash` VARCHAR(128) NOT NULL,
    `account_name` VARCHAR(140) NOT NULL,
    `opening_balance` DECIMAL(18, 2) NOT NULL,
    `closing_balance` DECIMAL(18, 2) NOT NULL,
    `generation_date` DATE NOT NULL,
    `statement_period_start` DATE NOT NULL,
    `statement_period_end` DATE NOT NULL,
    `statement_period` VARCHAR(80) NOT NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'BDT',
    `issued_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `valid_until` DATE NOT NULL,
    `verification_status` ENUM('Verified', 'Pending', 'Expired', 'Revoked', 'Invalid') NOT NULL DEFAULT 'Verified',
    `is_password_protected` BOOLEAN NOT NULL DEFAULT false,
    `password_instruction` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `bank_statements_statement_ref_id_key`(`statement_ref_id`),
    INDEX `bank_statements_generation_date_idx`(`generation_date`),
    INDEX `bank_statements_valid_until_idx`(`valid_until`),
    INDEX `bank_statements_verification_status_idx`(`verification_status`),
    INDEX `bank_statements_customer_id_idx`(`customer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `statement_documents` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `statement_id` INTEGER NOT NULL,
    `original_filename` VARCHAR(255) NOT NULL,
    `stored_filename` VARCHAR(255) NOT NULL,
    `storage_path` VARCHAR(500) NOT NULL,
    `mime_type` VARCHAR(80) NOT NULL,
    `file_size` INTEGER NOT NULL,
    `sha256_hash` VARCHAR(64) NOT NULL,
    `uploaded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `statement_documents_statement_id_key`(`statement_id`),
    UNIQUE INDEX `statement_documents_stored_filename_key`(`stored_filename`),
    INDEX `statement_documents_sha256_hash_idx`(`sha256_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `qr_verifications` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `statement_id` INTEGER NOT NULL,
    `created_by_admin_id` INTEGER NULL,
    `verification_ref` VARCHAR(80) NOT NULL,
    `public_url` VARCHAR(500) NOT NULL,
    `status` ENUM('Verified', 'Pending', 'Expired', 'Revoked', 'Invalid') NOT NULL DEFAULT 'Verified',
    `expires_at` DATE NOT NULL,
    `scan_count` INTEGER NOT NULL DEFAULT 0,
    `last_verified_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `qr_verifications_verification_ref_key`(`verification_ref`),
    INDEX `qr_verifications_status_idx`(`status`),
    INDEX `qr_verifications_expires_at_idx`(`expires_at`),
    INDEX `qr_verifications_statement_id_idx`(`statement_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `verification_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `statement_id` INTEGER NULL,
    `qr_verification_id` INTEGER NULL,
    `admin_id` INTEGER NULL,
    `action_type` VARCHAR(60) NOT NULL,
    `actor_name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `reference_code` VARCHAR(80) NOT NULL DEFAULT '',
    `outcome` VARCHAR(40) NULL,
    `ip_address` VARCHAR(64) NULL,
    `user_agent` VARCHAR(255) NULL,
    `is_read` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `verification_logs_created_at_idx`(`created_at`),
    INDEX `verification_logs_action_type_idx`(`action_type`),
    INDEX `verification_logs_reference_code_idx`(`reference_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_settings` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `display_name` VARCHAR(120) NOT NULL DEFAULT 'Islami Bank Bangladesh PLC',
    `subtitle` VARCHAR(180) NOT NULL DEFAULT 'Bank Statement QR Verification Portal',
    `logo_path` VARCHAR(255) NOT NULL DEFAULT '',
    `primary_color` VARCHAR(16) NOT NULL DEFAULT '#14532d',
    `default_expiry_days` INTEGER NOT NULL DEFAULT 90,
    `auto_expire_enabled` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `bank_statements` ADD CONSTRAINT `bank_statements_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bank_statements` ADD CONSTRAINT `bank_statements_created_by_admin_id_fkey` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `statement_documents` ADD CONSTRAINT `statement_documents_statement_id_fkey` FOREIGN KEY (`statement_id`) REFERENCES `bank_statements`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_verifications` ADD CONSTRAINT `qr_verifications_statement_id_fkey` FOREIGN KEY (`statement_id`) REFERENCES `bank_statements`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_verifications` ADD CONSTRAINT `qr_verifications_created_by_admin_id_fkey` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `verification_logs` ADD CONSTRAINT `verification_logs_statement_id_fkey` FOREIGN KEY (`statement_id`) REFERENCES `bank_statements`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `verification_logs` ADD CONSTRAINT `verification_logs_qr_verification_id_fkey` FOREIGN KEY (`qr_verification_id`) REFERENCES `qr_verifications`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `verification_logs` ADD CONSTRAINT `verification_logs_admin_id_fkey` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
