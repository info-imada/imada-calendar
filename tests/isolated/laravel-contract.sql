-- Minimal synthetic DDL derived from the documented contract. This is not production DDL.
CREATE TABLE imada_isolated_fixture (marker VARCHAR(60) PRIMARY KEY);
INSERT INTO imada_isolated_fixture VALUES ('calendar-isolated-qa-v1');

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  is_active TINYINT NOT NULL DEFAULT 1,
  must_change_password TINYINT NOT NULL DEFAULT 0,
  timezone VARCHAR(64) NOT NULL DEFAULT 'America/Panama',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE TABLE contacts (id BIGINT UNSIGNED PRIMARY KEY, name VARCHAR(255) NOT NULL);
CREATE TABLE client_locations (
  id BIGINT UNSIGNED PRIMARY KEY, client_id BIGINT UNSIGNED NOT NULL, name VARCHAR(255) NOT NULL,
  FOREIGN KEY (client_id) REFERENCES contacts(id)
);
CREATE TABLE work_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  client_id BIGINT UNSIGNED NULL,
  client_location_id BIGINT UNSIGNED NULL,
  work_date DATE NOT NULL,
  timezone VARCHAR(64) NOT NULL,
  started_at DATETIME(3) NOT NULL,
  ended_at DATETIME(3) NULL,
  duration_minutes INT NULL,
  status ENUM('in_progress','completion_pending','completed') NOT NULL,
  completed_at DATETIME(3) NULL,
  active_key VARCHAR(255) NULL UNIQUE,
  start_reset_used_at DATETIME(3) NULL,
  draft_notified_at DATETIME(3) NULL,
  machine_reference VARCHAR(255) NULL,
  location VARCHAR(255) NULL,
  description TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (client_id) REFERENCES contacts(id),
  FOREIGN KEY (client_location_id) REFERENCES client_locations(id)
) AUTO_INCREMENT=9007199254740993;

CREATE TABLE work_log_attachments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  work_log_id BIGINT UNSIGNED NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  upload_uuid CHAR(36) NOT NULL UNIQUE,
  object_key VARCHAR(1024) NOT NULL,
  reference_url TEXT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(255) NOT NULL,
  size_bytes BIGINT UNSIGNED NOT NULL,
  etag VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  FOREIGN KEY (work_log_id) REFERENCES work_logs(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE roles (id BIGINT UNSIGNED PRIMARY KEY, name VARCHAR(255) NOT NULL);
CREATE TABLE model_has_roles (
  role_id BIGINT UNSIGNED NOT NULL, model_type VARCHAR(255) NOT NULL, model_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, model_id, model_type),
  FOREIGN KEY (role_id) REFERENCES roles(id)
);
