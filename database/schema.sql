-- SpendGuard schema (MySQL 8.0+ / 8.4, InnoDB). Safe to re-run: tables use IF NOT EXISTS, triggers are dropped first.

CREATE TABLE IF NOT EXISTS departments (
  id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(80)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_departments_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email         VARCHAR(190) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  full_name     VARCHAR(120) NOT NULL,
  role          ENUM('EMPLOYEE','MANAGER','FINANCE') NOT NULL,
  department_id INT UNSIGNED NOT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_department (department_id),
  CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS policy_rules (
  category               VARCHAR(30)   NOT NULL,
  max_amount             DECIMAL(12,2) NOT NULL,
  receipt_required_above DECIMAL(12,2) NOT NULL,
  duplicate_window_days  SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (category)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS expense_claims (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id             INT UNSIGNED    NOT NULL,
  department_id       INT UNSIGNED    NOT NULL,
  title               VARCHAR(160)    NOT NULL,
  merchant_name       VARCHAR(160)    NOT NULL,
  merchant_normalized VARCHAR(160)    NOT NULL,
  category            VARCHAR(30)     NOT NULL,
  amount              DECIMAL(12,2)   NOT NULL,
  expense_date        DATE            NOT NULL,
  receipt_url         VARCHAR(500)    NULL,
  fingerprint         CHAR(64)        NOT NULL,
  policy_flags        JSON            NOT NULL,
  status              ENUM('DRAFT','PENDING_MANAGER','FLAGGED','PENDING_FINANCE','APPROVED','REIMBURSED','REJECTED') NOT NULL DEFAULT 'DRAFT',
  submitted_at        DATETIME        NULL,
  created_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_claims_user_id (user_id, id),
  KEY idx_claims_dept_id (department_id, id),
  KEY idx_claims_dept_status_id (department_id, status, id),
  KEY idx_claims_status_id (status, id),
  KEY idx_claims_dup (user_id, fingerprint, expense_date),
  CONSTRAINT chk_claims_amount CHECK (amount > 0),
  CONSTRAINT fk_claims_user     FOREIGN KEY (user_id)       REFERENCES users (id),
  CONSTRAINT fk_claims_dept     FOREIGN KEY (department_id) REFERENCES departments (id),
  CONSTRAINT fk_claims_category FOREIGN KEY (category)      REFERENCES policy_rules (category)
) ENGINE=InnoDB;

-- One row per fingerprint, used only as a mutex: submitters lock it so duplicate checks run one at a time.
CREATE TABLE IF NOT EXISTS fingerprint_locks (
  fingerprint CHAR(64)  NOT NULL,
  touched_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (fingerprint)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS approval_steps (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  claim_id    BIGINT UNSIGNED NOT NULL,
  actor_id    INT UNSIGNED    NOT NULL,
  decision    ENUM('APPROVE','REJECT','REIMBURSE') NOT NULL,
  from_status VARCHAR(20)     NOT NULL,
  to_status   VARCHAR(20)     NOT NULL,
  remarks     VARCHAR(500)    NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_steps_claim (claim_id, id),
  CONSTRAINT fk_steps_claim FOREIGN KEY (claim_id) REFERENCES expense_claims (id),
  CONSTRAINT fk_steps_actor FOREIGN KEY (actor_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  claim_id    BIGINT UNSIGNED NOT NULL,
  actor_id    INT UNSIGNED    NULL,
  action      VARCHAR(40)     NOT NULL,
  from_status VARCHAR(20)     NULL,
  to_status   VARCHAR(20)     NULL,
  detail      JSON            NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_audit_claim (claim_id, id),
  CONSTRAINT fk_audit_claim FOREIGN KEY (claim_id) REFERENCES expense_claims (id)
) ENGINE=InnoDB;

DROP TRIGGER IF EXISTS audit_logs_block_update;
CREATE TRIGGER audit_logs_block_update BEFORE UPDATE ON audit_logs
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';

DROP TRIGGER IF EXISTS audit_logs_block_delete;
CREATE TRIGGER audit_logs_block_delete BEFORE DELETE ON audit_logs
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED    NOT NULL,
  family_id   CHAR(36)        NOT NULL,
  token_hash  CHAR(64)        NOT NULL,
  expires_at  DATETIME        NOT NULL,
  revoked_at  DATETIME        NULL,
  replaced_by BIGINT UNSIGNED NULL,
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_refresh_token_hash (token_hash),
  KEY idx_refresh_family (family_id),
  KEY idx_refresh_user (user_id),
  CONSTRAINT fk_refresh_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;
