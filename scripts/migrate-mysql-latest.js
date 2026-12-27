'use strict';
const mysql = require('mysql2/promise');
const config = require('../src/config');

async function ensureColumn(conn, table, column, definition) {
  const [cols] = await conn.query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [config.mysql.database, table, column]
  );
  if (cols.length === 0) {
    console.log(`[migrate] Adding column ${table}.${column}...`);
    await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    return true;
  }
  return false;
}

async function ensureIndex(conn, table, indexName, createIndexSql) {
  const [indexes] = await conn.query(
    'SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?',
    [config.mysql.database, table, indexName]
  );
  if (indexes.length === 0) {
    console.log(`[migrate] Adding index ${indexName} on ${table}...`);
    try {
      await conn.query(createIndexSql);
    } catch (err) {
      console.warn(`[migrate] Index notice (${indexName}):`, err.message);
    }
  }
}

async function run() {
  console.log('[migrate] Connecting to MySQL...');
  const conn = await mysql.createConnection({
    ...config.mysql,
    multipleStatements: true,
  });

  try {
    // 1. Create missing tables
    const tableQueries = [
      `CREATE TABLE IF NOT EXISTS \`branches\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`code\` VARCHAR(50) NOT NULL UNIQUE,
        \`name\` VARCHAR(255) NOT NULL,
        \`address\` TEXT NULL,
        \`is_default\` TINYINT(1) NOT NULL DEFAULT 0,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`user_branches\` (
        \`user_id\` INT NOT NULL,
        \`branch_id\` INT NOT NULL,
        PRIMARY KEY (\`user_id\`, \`branch_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`request_context\` (
        \`key\` VARCHAR(100) NOT NULL PRIMARY KEY,
        \`value\` TEXT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`queue_categories\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`code\` VARCHAR(50) NOT NULL UNIQUE,
        \`name\` VARCHAR(255) NOT NULL,
        \`kind\` VARCHAR(50) NOT NULL DEFAULT 'consult',
        \`location\` TEXT NULL,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`op_rooms\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`name\` VARCHAR(100) NOT NULL,
        \`floor\` VARCHAR(100) NOT NULL,
        \`floor_order\` INT NOT NULL DEFAULT 0,
        \`note\` TEXT NULL,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (\`floor\`, \`name\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`op_room_categories\` (
        \`room_id\` INT NOT NULL,
        \`category_id\` INT NOT NULL,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        PRIMARY KEY (\`room_id\`, \`category_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`queue_tokens\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`category_id\` INT NOT NULL,
        \`issue_date\` DATE NOT NULL,
        \`seq\` INT NOT NULL,
        \`label\` VARCHAR(100) NOT NULL,
        \`patient_id\` INT NULL,
        \`visit_id\` INT NULL,
        \`doctor_id\` INT NULL,
        \`room_id\` INT NULL,
        \`status\` VARCHAR(50) NOT NULL DEFAULT 'waiting',
        \`called_at\` DATETIME NULL,
        \`called_by\` INT NULL,
        \`call_count\` INT NOT NULL DEFAULT 0,
        \`passed_at\` DATETIME NULL,
        \`serving_at\` DATETIME NULL,
        \`done_at\` DATETIME NULL,
        \`note\` TEXT NULL,
        \`issued_by\` INT NULL,
        \`branch_id\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`asset_item_codes\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`code\` VARCHAR(50) NOT NULL UNIQUE,
        \`name\` VARCHAR(255) NOT NULL,
        \`category\` VARCHAR(100) NULL,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`display_slides\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`title\` VARCHAR(255) NULL,
        \`mime\` VARCHAR(100) NOT NULL,
        \`bytes\` INT NOT NULL,
        \`content\` LONGBLOB NOT NULL,
        \`seconds\` INT NOT NULL DEFAULT 12,
        \`floor\` VARCHAR(100) NULL,
        \`from_date\` DATE NULL,
        \`to_date\` DATE NULL,
        \`from_time\` VARCHAR(50) NULL,
        \`to_time\` VARCHAR(50) NULL,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`uploaded_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`expense_categories\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`code\` VARCHAR(100) NOT NULL UNIQUE,
        \`name\` VARCHAR(255) NOT NULL,
        \`cost_group\` VARCHAR(50) NOT NULL DEFAULT 'operating',
        \`nature\` VARCHAR(50) NOT NULL DEFAULT 'operating',
        \`report_line\` VARCHAR(100) NULL,
        \`default_department\` VARCHAR(100) NOT NULL DEFAULT 'common',
        \`cash_category\` VARCHAR(100) NULL,
        \`is_direct\` TINYINT(1) NOT NULL DEFAULT 0,
        \`is_fixed\` TINYINT(1) NOT NULL DEFAULT 0,
        \`note\` TEXT NULL,
        \`seeded\` TINYINT(1) NOT NULL DEFAULT 0,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`created_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`expense_items\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`category_id\` INT NOT NULL,
        \`name\` VARCHAR(255) NOT NULL,
        \`seeded\` TINYINT(1) NOT NULL DEFAULT 0,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`created_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (\`category_id\`, \`name\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`expenses\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`ref_no\` VARCHAR(100) NOT NULL UNIQUE,
        \`category_id\` INT NOT NULL,
        \`item_id\` INT NULL,
        \`department\` VARCHAR(100) NOT NULL DEFAULT 'common',
        \`supplier_id\` INT NULL,
        \`supplier_name\` VARCHAR(255) NULL,
        \`description\` TEXT NULL,
        \`invoice_no\` VARCHAR(100) NULL,
        \`invoice_date\` DATE NOT NULL,
        \`period_from\` VARCHAR(50) NULL,
        \`period_to\` VARCHAR(50) NULL,
        \`taxable\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`tax\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`total\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`due_date\` DATE NULL,
        \`status\` VARCHAR(50) NOT NULL DEFAULT 'unpaid',
        \`paid\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`approved_by\` INT NULL,
        \`approved_at\` DATETIME NULL,
        \`approval_note\` TEXT NULL,
        \`notes\` TEXT NULL,
        \`voided_at\` DATETIME NULL,
        \`voided_by\` INT NULL,
        \`void_reason\` TEXT NULL,
        \`branch_id\` INT NULL,
        \`created_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`expense_payments\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`expense_id\` INT NOT NULL,
        \`amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`paid_on\` DATE NOT NULL,
        \`mode\` VARCHAR(50) NOT NULL DEFAULT 'cash',
        \`reference\` VARCHAR(100) NULL,
        \`cash_book_id\` INT NULL,
        \`created_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`expense_attachments\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`expense_id\` INT NOT NULL,
        \`kind\` VARCHAR(50) NOT NULL DEFAULT 'invoice',
        \`filename\` VARCHAR(255) NOT NULL,
        \`mime\` VARCHAR(100) NOT NULL,
        \`bytes\` INT NOT NULL DEFAULT 0,
        \`content\` LONGBLOB NOT NULL,
        \`uploaded_by\` INT NULL,
        \`uploaded_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`stock_snapshots\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`as_on\` DATE NOT NULL UNIQUE,
        \`units\` DOUBLE NOT NULL DEFAULT 0,
        \`value\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`batches\` INT NOT NULL DEFAULT 0,
        \`unpriced\` INT NOT NULL DEFAULT 0,
        \`notes\` TEXT NULL,
        \`taken_by\` INT NULL,
        \`taken_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`stock_snapshot_lines\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`snapshot_id\` INT NOT NULL,
        \`batch_id\` INT NOT NULL,
        \`drug_id\` INT NOT NULL,
        \`qty\` DOUBLE NOT NULL DEFAULT 0,
        \`cost\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`value\` DECIMAL(12,2) NOT NULL DEFAULT 0.00
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`consumable_areas\` (
        \`code\` VARCHAR(50) NOT NULL PRIMARY KEY,
        \`label\` VARCHAR(255) NOT NULL,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`consumables\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`code\` VARCHAR(50) NOT NULL UNIQUE,
        \`name\` VARCHAR(255) NOT NULL,
        \`description\` TEXT NULL,
        \`area\` VARCHAR(50) NOT NULL,
        \`unit\` VARCHAR(50) NOT NULL DEFAULT 'No.',
        \`indent_qty\` DOUBLE NOT NULL DEFAULT 0,
        \`reorder_at\` DOUBLE NULL,
        \`seeded\` TINYINT(1) NOT NULL DEFAULT 0,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`created_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`consumable_movements\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`item_id\` INT NOT NULL,
        \`kind\` VARCHAR(50) NOT NULL,
        \`qty\` DOUBLE NOT NULL DEFAULT 0,
        \`moved_on\` DATE NOT NULL,
        \`supplier\` VARCHAR(255) NULL,
        \`invoice_no\` VARCHAR(100) NULL,
        \`unit_cost\` DECIMAL(12,2) NULL,
        \`issued_to\` VARCHAR(255) NULL,
        \`reason\` TEXT NULL,
        \`notes\` TEXT NULL,
        \`created_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`service_departments\` (
        \`code\` VARCHAR(100) NOT NULL PRIMARY KEY,
        \`name\` VARCHAR(255) NOT NULL,
        \`name_ta\` VARCHAR(255) NULL,
        \`section\` VARCHAR(255) NULL,
        \`sort_order\` INT NOT NULL DEFAULT 0
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`external_referrals\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`patient_id\` INT NOT NULL,
        \`visit_id\` INT NULL,
        \`consultation_id\` INT NULL,
        \`sheet_id\` INT NULL,
        \`doctor_id\` INT NULL,
        \`modality\` VARCHAR(64) NOT NULL DEFAULT 'MRI',
        \`test_name\` VARCHAR(255) NOT NULL,
        \`facility_name\` VARCHAR(255) NOT NULL,
        \`priority\` VARCHAR(32) NOT NULL DEFAULT 'routine',
        \`clinical_notes\` TEXT NULL,
        \`facility_contact\` VARCHAR(255) NULL,
        \`referred_on\` VARCHAR(20) NULL,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`cash_categories\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`direction\` VARCHAR(16) NOT NULL,
        \`name\` VARCHAR(120) NOT NULL,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`active\` TINYINT NOT NULL DEFAULT 1,
        \`added_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`uq_cash_cat_dir_name\` (\`direction\`, \`name\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`homecare_visits\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`hc_no\` VARCHAR(64) NOT NULL UNIQUE,
        \`patient_id\` INT NULL,
        \`patient_name\` VARCHAR(255) NOT NULL,
        \`contact_phone\` VARCHAR(50) NOT NULL,
        \`service_type\` VARCHAR(64) NOT NULL DEFAULT 'doctor_visit',
        \`service_id\` INT NULL,
        \`assigned_staff_id\` INT NULL,
        \`scheduled_date\` DATE NOT NULL,
        \`time_slot\` VARCHAR(64) NULL,
        \`address\` TEXT NOT NULL,
        \`landmark\` VARCHAR(255) NULL,
        \`notes\` TEXT NULL,
        \`visit_summary\` TEXT NULL,
        \`vitals_id\` INT NULL,
        \`invoice_id\` INT NULL,
        \`source\` VARCHAR(32) NOT NULL DEFAULT 'desk',
        \`status\` VARCHAR(32) NOT NULL DEFAULT 'requested',
        \`dispatched_at\` DATETIME NULL,
        \`completed_at\` DATETIME NULL,
        \`cancel_reason\` TEXT NULL,
        \`branch_id\` INT NULL,
        \`created_by\` INT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`homecare_doctor_schedules\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`doctor_id\` INT NOT NULL,
        \`weekday\` TINYINT NOT NULL,
        \`start_time\` VARCHAR(10) NOT NULL,
        \`end_time\` VARCHAR(10) NOT NULL,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`expense_departments\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`dept_key\` VARCHAR(100) NOT NULL UNIQUE,
        \`label\` VARCHAR(255) NOT NULL,
        \`commercial\` VARCHAR(100) DEFAULT NULL,
        \`seeded\` TINYINT(1) NOT NULL DEFAULT 0,
        \`active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`sort_order\` INT NOT NULL DEFAULT 0,
        \`created_by\` INT DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY \`idx_exp_dept_sort\` (\`active\`, \`sort_order\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`pharmacy_held_sales\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`hold_no\` VARCHAR(100) NOT NULL UNIQUE,
        \`customer_name\` VARCHAR(255) DEFAULT NULL,
        \`customer_phone\` VARCHAR(100) DEFAULT NULL,
        \`rx_reference\` VARCHAR(255) DEFAULT NULL,
        \`discount_mode\` VARCHAR(20) NOT NULL DEFAULT 'amount',
        \`discount_value\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`note\` VARCHAR(255) DEFAULT NULL,
        \`items_json\` TEXT NOT NULL,
        \`item_count\` INT NOT NULL DEFAULT 0,
        \`total_estimate\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`branch_id\` INT DEFAULT NULL,
        \`created_by\` INT DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY \`idx_ph_held_branch\` (\`branch_id\`, \`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`held_drafts\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`kind\` VARCHAR(40) NOT NULL,
        \`hold_no\` VARCHAR(100) NOT NULL UNIQUE,
        \`reference\` VARCHAR(255) NOT NULL,
        \`patient_id\` INT DEFAULT NULL,
        \`payload_json\` TEXT NOT NULL,
        \`item_count\` INT NOT NULL DEFAULT 0,
        \`total_estimate\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        \`branch_id\` INT DEFAULT NULL,
        \`created_by\` INT DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY \`idx_held_drafts_kind_branch\` (\`kind\`, \`branch_id\`, \`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS \`clinical_templates\` (
        \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`doctor_id\` INT NOT NULL,
        \`scope\` VARCHAR(20) NOT NULL,
        \`name\` VARCHAR(150) NOT NULL,
        \`payload\` LONGTEXT NOT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY \`uq_clinical_tpl_doctor_scope_name\` (\`doctor_id\`, \`scope\`, \`name\`),
        KEY \`idx_clinical_tpl_doctor_scope\` (\`doctor_id\`, \`scope\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    ];

    for (const q of tableQueries) {
      await conn.query(q);
    }
    console.log(`[migrate] Verified / created all ${tableQueries.length} additional MySQL tables.`);

    // 2. Ensure missing columns
    const columns = [
      ['users', 'op_room_id', 'INT NULL'],
      ['users', 'branch_id', 'INT NULL'],
      ['users', 'erased_at', 'DATETIME NULL'],
      ['users', 'erased_by', 'INT NULL'],
      ['users', 'erase_reason', 'TEXT NULL'],
      ['users', 'password_set_at', 'DATETIME NULL'],
      ['users', 'password_set_by', 'INT NULL'],
      ['users', 'whatsapp', 'VARCHAR(100) NULL'],

      ['departments', 'queue_category_id', 'INT NULL'],
      ['departments', 'kind', "VARCHAR(50) NOT NULL DEFAULT 'specialist'"],
      ['departments', 'sort_order', 'INT NOT NULL DEFAULT 0'],

      ['queue_categories', 'location', 'TEXT NULL'],

      ['patients', 'branch_id', 'INT NULL'],
      ['patients', 'relationship_to_primary', 'VARCHAR(100) NULL'],
      ['patients', 'guardian_name', 'VARCHAR(255) NULL'],
      ['patients', 'guardian_relation', 'VARCHAR(100) NULL'],
      ['patients', 'aadhaar_number', 'VARCHAR(50) NULL'],
      ['patients', 'stage', "VARCHAR(50) NOT NULL DEFAULT 'registered'"],
      ['patients', 'enquiry_at', 'DATETIME NULL'],

      ['appointments', 'branch_id', 'INT NULL'],
      ['visits', 'branch_id', 'INT NULL'],
      ['sessions', 'branch_id', 'INT NULL'],

      ['invoices', 'branch_id', 'INT NULL'],
      ['invoices', 'bill_discount', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
      ['invoices', 'bill_discount_reason', 'TEXT NULL'],

      ['payments', 'branch_id', 'INT NULL'],

      ['pharmacy_sales', 'branch_id', 'INT NULL'],
      ['pharmacy_sales', 'sale_type', "VARCHAR(50) NOT NULL DEFAULT 'prescription'"],
      ['pharmacy_sales', 'customer_name', 'VARCHAR(255) NULL'],
      ['pharmacy_sales', 'customer_phone', 'VARCHAR(50) NULL'],
      ['pharmacy_sales', 'rx_reference', 'VARCHAR(100) NULL'],
      ['pharmacy_sales', 'paid_amount', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
      ['pharmacy_sales', 'payment_mode', 'VARCHAR(50) NULL'],
      ['pharmacy_sales', 'payment_reference', 'VARCHAR(100) NULL'],
      ['pharmacy_sales', 'round_off', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
      ['pharmacy_sales', 'customer_gstin', 'VARCHAR(50) NULL'],
      ['pharmacy_sales', 'customer_address', 'TEXT NULL'],

      ['cash_book', 'branch_id', 'INT NULL'],

      ['lab_orders', 'branch_id', 'INT NULL'],
      ['lab_orders', 'billing_status', "VARCHAR(50) NOT NULL DEFAULT 'pending'"],
      ['lab_orders', 'invoice_id', 'INT NULL'],
      ['lab_orders', 'released_by', 'INT NULL'],
      ['lab_orders', 'release_note', 'TEXT NULL'],
      ['lab_orders', 'released_at', 'DATETIME NULL'],
      ['lab_orders', 'referred_by', 'VARCHAR(50) NULL'],
      ['lab_orders', 'referrer_name', 'VARCHAR(255) NULL'],

      ['enquiries', 'branch_id', 'INT NULL'],
      ['admissions', 'branch_id', 'INT NULL'],

      ['assets', 'asset_code', 'VARCHAR(100) NULL'],
      ['assets', 'item_code', 'VARCHAR(100) NULL'],
      ['assets', 'branch_id', 'INT NULL'],
      ['assets', 'code_serial', 'INT NULL'],
      ['assets', 'code_minted_at', 'DATETIME NULL'],
      ['assets', 'code_minted_by', 'INT NULL'],
      ['assets', 'life_years', 'INT NULL'],

      ['stock_ledger', 'reason', 'TEXT NULL'],
      ['stock_ledger', 'credit_amount', 'DECIMAL(12,2) NULL'],

      ['doctor_profiles', 'signature_image', 'LONGTEXT NULL'],
      ['doctor_profiles', 'notify_whatsapp', 'TINYINT(1) NOT NULL DEFAULT 1'],
      ['doctor_profiles', 'notify_email', 'TINYINT(1) NOT NULL DEFAULT 0'],
      ['doctor_profiles', 'doctor_code', 'VARCHAR(100) NULL'],

      ['doctor_availability', 'op_room_id', 'INT NULL'],

      ['doctor_schedules', 'op_room_id', 'INT NULL'],
      ['doctor_schedules', 'note', 'TEXT NULL'],

      ['display_slides', 'from_date', 'DATE NULL'],
      ['display_slides', 'to_date', 'DATE NULL'],
      ['display_slides', 'from_time', 'VARCHAR(50) NULL'],
      ['display_slides', 'to_time', 'VARCHAR(50) NULL'],

      ['drugs', 'barcode', 'VARCHAR(100) NULL'],
      ['drugs', 'category', 'VARCHAR(100) NULL'],
      ['drugs', 'pack_size', 'VARCHAR(100) NULL'],
      ['drugs', 'units_per_pack', 'INT NOT NULL DEFAULT 1'],
      ['drugs', 'unit_rate', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
      ['drugs', 'combo', 'TEXT NULL'],

      ['drug_batches', 'barcode', 'VARCHAR(100) NULL'],

      ['pharmacy_sale_items', 'hsn', 'VARCHAR(50) NULL'],
      ['pharmacy_sale_items', 'taxable', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
      ['pharmacy_sale_items', 'cgst', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
      ['pharmacy_sale_items', 'sgst', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
      ['pharmacy_sale_items', 'discount', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],

      ['prescriptions', 'sheet_id', 'INT NULL'],
      ['prescriptions', 'doctor_id', 'INT NULL'],
      ['prescriptions', 'dose_morning', 'DOUBLE NOT NULL DEFAULT 0'],
      ['prescriptions', 'dose_afternoon', 'DOUBLE NOT NULL DEFAULT 0'],
      ['prescriptions', 'dose_night', 'DOUBLE NOT NULL DEFAULT 0'],
      ['prescriptions', 'dose_unit', 'VARCHAR(50) NULL'],
      ['prescriptions', 'food_relation', 'VARCHAR(50) NULL'],

      ['prescription_sheets', 'signed_at', 'DATETIME NULL'],
      ['prescription_sheets', 'signature_image', 'LONGTEXT NULL'],
      ['prescription_sheets', 'amended_at', 'DATETIME NULL'],
      ['prescription_sheets', 'amended_by', 'INT NULL'],

      ['vitals', 'purpose', 'TEXT NULL'],
      ['vitals', 'amended_at', 'DATETIME NULL'],
      ['vitals', 'amended_by', 'INT NULL'],

      ['appointments', 'service_id', 'INT NULL'],
      ['appointments', 'has_time', 'TINYINT(1) NOT NULL DEFAULT 1'],

      ['services', 'bill_group', 'VARCHAR(100) NULL'],
      ['services', 'directory_code', 'VARCHAR(100) NULL'],
      ['services', 'department_code', 'VARCHAR(50) NULL'],
      ['services', 'department_name', 'VARCHAR(255) NULL'],
      ['services', 'section', 'VARCHAR(255) NULL'],
      ['services', 'sub_group', 'VARCHAR(255) NULL'],
      ['services', 'uom', 'VARCHAR(100) NULL'],
      ['services', 'performed_by', 'VARCHAR(255) NULL'],
      ['services', 'directory_note', 'TEXT NULL'],
      ['services', 'rate_set_at', 'DATETIME NULL'],
      ['services', 'rate_set_by', 'INT NULL'],

      ['lab_tests', 'bill_group', 'VARCHAR(100) NULL'],
      ['lab_tests', 'component_of', 'VARCHAR(100) NULL'],
      ['lab_tests', 'sort_order', 'INT NOT NULL DEFAULT 0'],
      ['lab_tests', 'directory_code', 'VARCHAR(100) NULL'],
      ['lab_tests', 'department_code', 'VARCHAR(50) NULL'],
      ['lab_tests', 'department_name', 'VARCHAR(255) NULL'],
      ['lab_tests', 'section', 'VARCHAR(255) NULL'],
      ['lab_tests', 'sub_group', 'VARCHAR(255) NULL'],
      ['lab_tests', 'uom', 'VARCHAR(100) NULL'],
      ['lab_tests', 'performed_by', 'VARCHAR(255) NULL'],
      ['lab_tests', 'directory_note', 'TEXT NULL'],
      ['lab_tests', 'rate_set_at', 'DATETIME NULL'],
      ['lab_tests', 'rate_set_by', 'INT NULL'],
      ['lab_tests', 'result_kind', "VARCHAR(50) NOT NULL DEFAULT 'numeric'"],
      ['lab_tests', 'discipline', 'VARCHAR(100) NULL'],
      ['lab_tests', 'method', 'VARCHAR(255) NULL'],
      ['lab_tests', 'interpretation', 'TEXT NULL'],
      ['lab_tests', 'low_note', 'TEXT NULL'],
      ['lab_tests', 'high_note', 'TEXT NULL'],
      ['lab_tests', 'ref_verified_at', 'DATETIME NULL'],
      ['lab_tests', 'ref_verified_by', 'INT NULL'],

      ['lab_order_items', 'parent_item_id', 'INT NULL'],
      ['lab_order_items', 'sort_order', 'INT NOT NULL DEFAULT 0'],

      ['doctor_profiles', 'homecare_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
      ['doctor_profiles', 'homecare_days', 'VARCHAR(32) NULL'],
      ['doctor_profiles', 'homecare_start', 'VARCHAR(10) NULL'],
      ['doctor_profiles', 'homecare_end', 'VARCHAR(10) NULL'],
      ['doctor_profiles', 'homecare_slot_minutes', 'INT NOT NULL DEFAULT 30'],

      ['whatsapp_sessions', 'preferred_lang', 'VARCHAR(8) NULL'],
      ['pharmacy_sale_items', 'unit', 'VARCHAR(50) NULL'],
    ];

    for (const [table, col, def] of columns) {
      await ensureColumn(conn, table, col, def);
    }

    // 3. Ensure indexes
    const indexes = [
      ['queue_tokens', 'idx_queue_tokens_day', 'CREATE INDEX idx_queue_tokens_day ON queue_tokens(issue_date, category_id, seq)'],
      ['queue_tokens', 'idx_queue_tokens_room', 'CREATE INDEX idx_queue_tokens_room ON queue_tokens(issue_date, room_id, status)'],
      ['queue_tokens', 'idx_queue_tokens_visit', 'CREATE INDEX idx_queue_tokens_visit ON queue_tokens(visit_id)'],
      ['display_slides', 'idx_slides_order', 'CREATE INDEX idx_slides_order ON display_slides(active, sort_order)'],
      ['expense_categories', 'idx_exp_cat_group', 'CREATE INDEX idx_exp_cat_group ON expense_categories(cost_group, sort_order)'],
      ['expense_items', 'idx_exp_item_cat', 'CREATE INDEX idx_exp_item_cat ON expense_items(category_id, sort_order)'],
      ['expenses', 'idx_expenses_date', 'CREATE INDEX idx_expenses_date ON expenses(invoice_date)'],
      ['expenses', 'idx_expenses_status', 'CREATE INDEX idx_expenses_status ON expenses(status)'],
      ['asset_item_codes', 'idx_item_codes_name', 'CREATE INDEX idx_item_codes_name ON asset_item_codes(name)'],
      ['assets', 'idx_assets_code', 'CREATE UNIQUE INDEX idx_assets_code ON assets(asset_code)'],
      ['doctor_profiles', 'idx_doctor_code', 'CREATE UNIQUE INDEX idx_doctor_code ON doctor_profiles(doctor_code)'],
      ['services', 'idx_services_dircode', 'CREATE INDEX idx_services_dircode ON services(directory_code)'],
      ['lab_tests', 'idx_lab_tests_dircode', 'CREATE INDEX idx_lab_tests_dircode ON lab_tests(directory_code)'],
      ['external_referrals', 'idx_ext_ref_patient', 'CREATE INDEX idx_ext_ref_patient ON external_referrals(patient_id)'],
      ['external_referrals', 'idx_ext_ref_consult', 'CREATE INDEX idx_ext_ref_consult ON external_referrals(consultation_id)'],
      ['external_referrals', 'idx_ext_ref_sheet', 'CREATE INDEX idx_ext_ref_sheet ON external_referrals(sheet_id)'],
      ['external_referrals', 'idx_ext_ref_visit', 'CREATE INDEX idx_ext_ref_visit ON external_referrals(visit_id)'],
      ['cash_categories', 'idx_cash_categories_dir', 'CREATE INDEX idx_cash_categories_dir ON cash_categories(direction, active, sort_order)'],
      ['homecare_visits', 'idx_hc_date', 'CREATE INDEX idx_hc_date ON homecare_visits(scheduled_date, status)'],
      ['homecare_visits', 'idx_hc_patient', 'CREATE INDEX idx_hc_patient ON homecare_visits(patient_id)'],
      ['homecare_visits', 'idx_hc_staff', 'CREATE INDEX idx_hc_staff ON homecare_visits(assigned_staff_id, scheduled_date)'],
      ['homecare_doctor_schedules', 'idx_hc_doc_sched', 'CREATE INDEX idx_hc_doc_sched ON homecare_doctor_schedules(doctor_id, weekday, active)'],
    ];

    for (const [table, idxName, sql] of indexes) {
      await ensureIndex(conn, table, idxName, sql);
    }

    // Branch indexes on branched tables
    const BRANCHED = ['patients', 'appointments', 'visits', 'queue_tokens', 'invoices',
      'payments', 'pharmacy_sales', 'cash_book', 'expenses', 'lab_orders', 'enquiries', 'admissions', 'homecare_visits'];
    for (const t of BRANCHED) {
      await ensureIndex(conn, t, `idx_${t}_branch`, `CREATE INDEX idx_${t}_branch ON \`${t}\`(branch_id)`);
    }

    // Backfill rate_set_at for existing priced services & lab_tests once
    const [ratedFlag] = await conn.query("SELECT `key` FROM settings WHERE `key` = 'services.rates_backfilled'");
    if (ratedFlag.length === 0) {
      await conn.query("UPDATE services SET rate_set_at = NOW() WHERE rate_set_at IS NULL AND price > 0");
      await conn.query("UPDATE lab_tests SET rate_set_at = NOW() WHERE rate_set_at IS NULL AND price > 0");
      await conn.query("REPLACE INTO settings (`key`, value) VALUES ('services.rates_backfilled', NOW())");
      console.log('[migrate] Backfilled rate_set_at for existing priced services and lab tests.');
    }

    // Backfill ml pack volumes (units_per_pack) for liquid/ml medicines once
    const [mlFlag] = await conn.query("SELECT `key` FROM settings WHERE `key` = 'pharmacy.ml_units_backfilled'");
    if (mlFlag.length === 0) {
      const pharmacy = require('../src/services/pharmacy');
      const [drugRows] = await conn.query(
        "SELECT id, form, pack_size, strength, units_per_pack FROM drugs WHERE COALESCE(units_per_pack, 1) <= 1"
      );
      let updatedMl = 0;
      for (const d of drugRows) {
        const f = String(d.form || '').toLowerCase().trim();
        if (!pharmacy.ML_FORMS.has(f)) continue;
        const parsed = pharmacy.parseUnitsPerPack(d.form, d.pack_size, d.strength);
        if (parsed > 1) {
          await conn.query('UPDATE drugs SET units_per_pack = ? WHERE id = ?', [parsed, d.id]);
          updatedMl += 1;
        }
      }
      await conn.query("REPLACE INTO settings (`key`, value) VALUES ('pharmacy.ml_units_backfilled', NOW())");
      if (updatedMl) {
        console.log(`[migrate] Backfilled ml volume (units_per_pack) for ${updatedMl} liquid/ml medicine(s).`);
      }
    }

    // Seed default expense_departments if missing (preserves user edits/deletions)
    const { DEPARTMENTS } = require('../src/db/expenseBook');
    for (const d of DEPARTMENTS) {
      const [found] = await conn.query('SELECT id FROM expense_departments WHERE dept_key = ?', [d.key]);
      if (found.length === 0) {
        await conn.query(
          'INSERT INTO expense_departments (dept_key, label, commercial, seeded, active, sort_order) VALUES (?, ?, ?, 1, 1, ?)',
          [d.key, d.label, d.commercial || null, d.sort]
        );
      }
    }

    // Apply auto-branch triggers
    const { applyTriggers } = require('./apply-mysql-triggers');
    await applyTriggers();

    // Ensure active owner exists
    const [owners] = await conn.query("SELECT id FROM users WHERE role = 'owner' AND active = 1 LIMIT 1");
    if (owners.length === 0) {
      const { hashPassword } = require('../src/lib/auth');
      const passHash = hashPassword('Samiha#2026');
      const [existing] = await conn.query("SELECT id FROM users WHERE role = 'owner' LIMIT 1");
      if (existing.length > 0) {
        await conn.query("UPDATE users SET active = 1, password_hash = ? WHERE id = ?", [passHash, existing[0].id]);
      } else {
        await conn.query(
          "INSERT INTO users (staff_code, name, email, password_hash, role, active) VALUES (?, ?, ?, ?, ?, 1)",
          ['EMP0003', 'A.B Mohamed Abdul Kasim', 'owner@samiha.local', passHash, 'owner']
        );
      }
      console.log('[migrate] Active owner account verified.');
    }

    console.log('[migrate] All MySQL latest schema migrations applied successfully.');
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  run().catch((err) => {
    console.error('[migrate] Error running migration:', err);
    process.exit(1);
  });
}

module.exports = { run };
