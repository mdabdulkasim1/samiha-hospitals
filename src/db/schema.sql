-- =============================================================================
-- SAMIHA POLYCLINIC & DIAGNOSTICS — ERP schema
-- Covers the clinic visit workflow end to end:
--   enquiry -> appointment -> registration -> financial screening -> check-in
--   -> vitals -> consultation -> diagnostics -> pharmacy -> billing -> exit
-- plus in-patient (IPD) records and the WhatsApp booking channel.
-- =============================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------- core / auth
CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_code     TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  email          TEXT UNIQUE,
  phone          TEXT,
  password_hash  TEXT NOT NULL,
  -- 'owner' sits above 'admin': full access to everything, and the only role
  -- that decides what the other roles may see.
  role           TEXT NOT NULL CHECK (role IN
                   ('owner','admin','reception','counselor','nurse','doctor','lab','pharmacy','pharmacy_sales','cashier','ward','store')),
  department_id  INTEGER REFERENCES departments(id),
  active         INTEGER NOT NULL DEFAULT 1,
  last_login_at  TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  code    TEXT NOT NULL UNIQUE,
  name    TEXT NOT NULL,
  -- 'specialist' departments take consultations and appear in the booking flow;
  -- 'diagnostic' departments are service counters (lab, pharmacy, imaging, day care).
  kind    TEXT NOT NULL DEFAULT 'specialist'
            CHECK (kind IN ('specialist','diagnostic')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  active  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS doctor_profiles (
  user_id        INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  qualification  TEXT,
  specialization TEXT,
  reg_no         TEXT,
  consult_fee    REAL NOT NULL DEFAULT 0,
  follow_up_fee  REAL NOT NULL DEFAULT 0,
  slot_minutes   INTEGER NOT NULL DEFAULT 15,
  room_no        TEXT,
  signature_line TEXT
);

CREATE TABLE IF NOT EXISTS doctor_schedules (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday       INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0=Sunday
  start_time    TEXT NOT NULL,      -- 'HH:MM'
  end_time      TEXT NOT NULL,
  slot_minutes  INTEGER NOT NULL DEFAULT 15,
  max_tokens    INTEGER NOT NULL DEFAULT 40,
  active        INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS doctor_leaves (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  leave_date TEXT NOT NULL,
  reason     TEXT,
  UNIQUE (doctor_id, leave_date)
);

-- ------------------------------------------------------------------- patients
CREATE TABLE IF NOT EXISTS patients (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  uhid                TEXT NOT NULL UNIQUE,
  title               TEXT,
  first_name          TEXT NOT NULL,
  last_name           TEXT,
  dob                 TEXT,
  age_years           INTEGER,
  gender              TEXT CHECK (gender IN ('male','female','other')),
  phone               TEXT,
  whatsapp            TEXT,
  email               TEXT,
  address             TEXT,
  city                TEXT,
  state               TEXT,
  pincode             TEXT,
  blood_group         TEXT,
  marital_status      TEXT,
  occupation          TEXT,
  emergency_name      TEXT,
  emergency_phone     TEXT,
  emergency_relation  TEXT,
  id_type             TEXT,
  id_number           TEXT,
  -- Sex recorded at birth is kept alongside gender identity; both matter
  -- clinically (reference ranges and screening are driven by the former).
  sex_at_birth        TEXT CHECK (sex_at_birth IN ('male','female','intersex')),
  -- Where invoices and insurance claims go, when that is not the home address.
  billing_address     TEXT,
  -- Social history
  smoking_status      TEXT CHECK (smoking_status IN ('never','former','current','unknown')),
  alcohol_use         TEXT CHECK (alcohol_use IN ('never','occasional','regular','former','unknown')),
  -- Free-text clinical background captured at registration
  current_medications TEXT,
  immunisations       TEXT,
  presenting_complaint TEXT,
  -- Consent
  consent_treatment   INTEGER NOT NULL DEFAULT 0,
  consent_privacy     INTEGER NOT NULL DEFAULT 0,
  consent_contact     INTEGER NOT NULL DEFAULT 0,
  consent_signed_at   TEXT,
  consent_signed_by   TEXT,          -- the patient or the guardian who signed
  consent_taken_by    INTEGER REFERENCES users(id),
  -- insurance / assistance
  is_uninsured        INTEGER NOT NULL DEFAULT 1,
  insurance_provider  TEXT,
  insurance_policy_no TEXT,
  insurance_valid_till TEXT,
  sliding_scale_band  TEXT,
  assistance_program_id INTEGER REFERENCES assistance_programs(id),
  -- clinical flags
  allergies           TEXT,
  chronic_conditions  TEXT,
  last_screening_date TEXT,
  -- preferred pharmacy (workflow step: "Update Patient Pharmacy Information")
  pharmacy_name       TEXT,
  pharmacy_phone      TEXT,
  pharmacy_address    TEXT,
  notes               TEXT,
  active              INTEGER NOT NULL DEFAULT 1,
  -- A person enters as an 'enquiry' the moment they first make contact, and
  -- becomes 'registered' when they turn up and full demographics are taken.
  stage               TEXT NOT NULL DEFAULT 'registered'
                        CHECK (stage IN ('enquiry','registered')),
  enquiry_at          TEXT,
  registered_at       TEXT NOT NULL DEFAULT (datetime('now')),
  created_by          INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
CREATE INDEX IF NOT EXISTS idx_patients_whatsapp ON patients(whatsapp);
CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(first_name, last_name);

CREATE TABLE IF NOT EXISTS patient_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id  INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN
                ('past_illness','surgery','family','social','allergy','immunisation','obstetric')),
  detail      TEXT NOT NULL,
  since       TEXT,
  recorded_by INTEGER REFERENCES users(id),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_history_patient ON patient_history(patient_id);

-- ------------------------------------------------------------------ enquiries
CREATE TABLE IF NOT EXISTS enquiries (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref_no         TEXT NOT NULL UNIQUE,
  source         TEXT NOT NULL CHECK (source IN
                   ('whatsapp','walk_in','phone','web','referral','camp')),
  name           TEXT NOT NULL,
  phone          TEXT,
  patient_id     INTEGER REFERENCES patients(id),
  department_id  INTEGER REFERENCES departments(id),
  doctor_id      INTEGER REFERENCES users(id),
  subject        TEXT,
  notes          TEXT,
  status         TEXT NOT NULL DEFAULT 'new'
                   CHECK (status IN ('new','contacted','converted','closed','lost')),
  assigned_to    INTEGER REFERENCES users(id),
  follow_up_at   TEXT,
  appointment_id INTEGER REFERENCES appointments(id),
  created_by     INTEGER REFERENCES users(id),
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status);

-- --------------------------------------------------------------- appointments
CREATE TABLE IF NOT EXISTS appointments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  appt_no        TEXT NOT NULL UNIQUE,
  patient_id     INTEGER REFERENCES patients(id),
  -- unregistered WhatsApp/phone bookings keep contact details until registration
  guest_name     TEXT,
  guest_phone    TEXT,
  doctor_id      INTEGER NOT NULL REFERENCES users(id),
  department_id  INTEGER REFERENCES departments(id),
  service_id     INTEGER REFERENCES services(id),
  scheduled_at   TEXT NOT NULL,
  has_time       INTEGER NOT NULL DEFAULT 1,
  slot_minutes   INTEGER NOT NULL DEFAULT 15,
  token_no       INTEGER,
  visit_kind     TEXT NOT NULL DEFAULT 'new'
                   CHECK (visit_kind IN ('new','follow_up','screening','procedure','teleconsult')),
  source         TEXT NOT NULL DEFAULT 'reception'
                   CHECK (source IN ('whatsapp','reception','phone','web','walk_in','referral')),
  status         TEXT NOT NULL DEFAULT 'booked'
                   CHECK (status IN ('booked','confirmed','checked_in','in_consult','completed','cancelled','no_show')),
  reason         TEXT,
  reminder_sent  INTEGER NOT NULL DEFAULT 0,
  cancel_reason  TEXT,
  created_by     INTEGER REFERENCES users(id),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_appt_doctor_time ON appointments(doctor_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_appt_status ON appointments(status);

-- --------------------------------------------------------------------- visits
-- One OPD encounter. Drives the queue board and mirrors the workflow stages.
CREATE TABLE IF NOT EXISTS visits (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_no            TEXT NOT NULL UNIQUE,
  patient_id          INTEGER NOT NULL REFERENCES patients(id),
  appointment_id      INTEGER REFERENCES appointments(id),
  doctor_id           INTEGER REFERENCES users(id),
  department_id       INTEGER REFERENCES departments(id),
  visit_type          TEXT NOT NULL DEFAULT 'opd'
                        CHECK (visit_type IN ('opd','emergency','review','teleconsult')),
  status              TEXT NOT NULL DEFAULT 'waiting_room'
                        CHECK (status IN ('waiting_room','financial_screening','checked_in','vitals_done',
                                          'with_provider','labs_pending','pharmacy_pending','billing_pending',
                                          'checked_out','cancelled')),
  token_no            INTEGER,
  reason_for_visit    TEXT,
  is_new_patient      INTEGER NOT NULL DEFAULT 0,
  financial_changed   INTEGER NOT NULL DEFAULT 0,
  screening_due       INTEGER NOT NULL DEFAULT 0,
  arrived_at          TEXT NOT NULL DEFAULT (datetime('now')),
  checked_in_at       TEXT,
  checked_in_by       INTEGER REFERENCES users(id),
  vitals_at           TEXT,
  consult_start_at    TEXT,
  consult_end_at      TEXT,
  billing_at          TEXT,
  checked_out_at      TEXT,
  checked_out_by      INTEGER REFERENCES users(id),
  exit_pass_no        TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_visits_status ON visits(status);
CREATE INDEX IF NOT EXISTS idx_visits_patient ON visits(patient_id);

-- Immutable trail of every workflow stage a visit passed through.
CREATE TABLE IF NOT EXISTS visit_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id   INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  stage      TEXT NOT NULL,
  detail     TEXT,
  actor_id   INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_visit_events_visit ON visit_events(visit_id);

-- --------------------------------------------------------------------- vitals
CREATE TABLE IF NOT EXISTS vitals (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id      INTEGER REFERENCES visits(id) ON DELETE CASCADE,
  admission_id  INTEGER REFERENCES admissions(id) ON DELETE CASCADE,
  patient_id    INTEGER NOT NULL REFERENCES patients(id),
  height_cm     REAL,
  weight_kg     REAL,
  bmi           REAL,
  temp_c        REAL,
  pulse         INTEGER,
  resp_rate     INTEGER,
  bp_systolic   INTEGER,
  bp_diastolic  INTEGER,
  spo2          INTEGER,
  blood_sugar   REAL,
  pain_score    INTEGER,
  notes         TEXT,
  recorded_by   INTEGER REFERENCES users(id),
  recorded_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_vitals_patient ON vitals(patient_id);

-- -------------------------------------------------------------- consultations
CREATE TABLE IF NOT EXISTS consultations (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id        INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  patient_id      INTEGER NOT NULL REFERENCES patients(id),
  doctor_id       INTEGER NOT NULL REFERENCES users(id),
  chief_complaint TEXT,
  subjective      TEXT,   -- history of present illness
  objective       TEXT,   -- examination findings
  assessment      TEXT,
  plan            TEXT,
  advice          TEXT,
  screening_done  INTEGER NOT NULL DEFAULT 0,
  referred_to     TEXT,
  follow_up_days  INTEGER,
  follow_up_date  TEXT,
  signed_at       TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_consult_patient ON consultations(patient_id);

/*
 * Why the patient came, in the doctor's own words.
 *
 * Kept apart from the consultation and from the prescription on purpose. A
 * consultation needs a visit, and plenty of this is written before there is
 * one — a patient rings about their sugars, someone booked for Thursday
 * mentions something on the phone, a doctor wants a line on the record before
 * the clinic starts. And a prescription is a document that goes home with the
 * patient and on to a pharmacist; this is the hospital's own note about them
 * and is never printed on it.
 */
CREATE TABLE IF NOT EXISTS patient_notes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id     INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id       INTEGER REFERENCES visits(id),
  appointment_id INTEGER REFERENCES appointments(id),
  note           TEXT NOT NULL,
  created_by     INTEGER REFERENCES users(id),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_patient_notes ON patient_notes(patient_id, id DESC);

CREATE TABLE IF NOT EXISTS consultation_diagnoses (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  consultation_id INTEGER NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,
  icd_code        TEXT,
  title           TEXT NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'provisional'
                    CHECK (kind IN ('provisional','final','differential','comorbidity'))
);

CREATE TABLE IF NOT EXISTS icd_codes (
  code  TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  chapter TEXT
);

CREATE TABLE IF NOT EXISTS prescriptions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  consultation_id INTEGER REFERENCES consultations(id) ON DELETE CASCADE,
  visit_id        INTEGER REFERENCES visits(id),
  admission_id    INTEGER REFERENCES admissions(id),
  patient_id      INTEGER NOT NULL REFERENCES patients(id),
  drug_id         INTEGER REFERENCES drugs(id),
  drug_name       TEXT NOT NULL,
  dose            TEXT,
  frequency       TEXT,
  route           TEXT DEFAULT 'oral',
  duration_days   INTEGER,
  quantity        REAL NOT NULL DEFAULT 0,
  instructions    TEXT,
  dispensed_qty   REAL NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','partially_dispensed','dispensed','cancelled','external')),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rx_visit ON prescriptions(visit_id);

-- ------------------------------------------- financial screening / assistance
CREATE TABLE IF NOT EXISTS assistance_programs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  description  TEXT,
  coverage_pct REAL NOT NULL DEFAULT 0,
  max_fpl_pct  REAL,
  active       INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS sliding_scale_bands (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  band          TEXT NOT NULL UNIQUE,
  fpl_min       REAL NOT NULL,
  fpl_max       REAL NOT NULL,
  discount_pct  REAL NOT NULL,
  flat_consult_fee REAL NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1
);

-- Federal-poverty-line style income slabs used to compute FPL%.
CREATE TABLE IF NOT EXISTS poverty_guidelines (
  household_size INTEGER PRIMARY KEY,
  annual_income  REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS financial_screenings (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  screening_no       TEXT NOT NULL UNIQUE,
  patient_id         INTEGER NOT NULL REFERENCES patients(id),
  visit_id           INTEGER REFERENCES visits(id),
  status             TEXT NOT NULL DEFAULT 'initiated'
                       CHECK (status IN ('initiated','awaiting_counselor','with_counselor',
                                         'docs_pending','completed','declined','deferred')),
  counselor_id       INTEGER REFERENCES users(id),
  uninsured          INTEGER NOT NULL DEFAULT 1,
  household_size     INTEGER,
  annual_income      REAL,
  fpl_pct            REAL,
  has_proof_of_income INTEGER NOT NULL DEFAULT 0,
  proof_type         TEXT,
  eligible_programs  TEXT,          -- JSON array of program codes
  sliding_scale_band TEXT,
  discount_pct       REAL NOT NULL DEFAULT 0,
  assistance_program_id INTEGER REFERENCES assistance_programs(id),
  patient_decision   TEXT CHECK (patient_decision IN ('continue','defer','decline')),
  notes              TEXT,
  created_by         INTEGER REFERENCES users(id),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_screen_status ON financial_screenings(status);

-- ---------------------------------------------------------- diagnostics / lab
CREATE TABLE IF NOT EXISTS lab_tests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  category      TEXT NOT NULL DEFAULT 'lab'
                  CHECK (category IN ('lab','radiology','cardiology','procedure')),
  sample_type   TEXT,
  unit          TEXT,
  ref_low       REAL,
  ref_high      REAL,
  ref_text      TEXT,
  price         REAL NOT NULL DEFAULT 0,
  tat_hours     INTEGER NOT NULL DEFAULT 24,
  active        INTEGER NOT NULL DEFAULT 1,
  result_kind   TEXT NOT NULL DEFAULT 'numeric',
  discipline    TEXT,
  method        TEXT,
  interpretation TEXT,
  low_note      TEXT,
  high_note     TEXT,
  ref_verified_at TEXT,
  ref_verified_by INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS lab_orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no       TEXT NOT NULL UNIQUE,
  visit_id       INTEGER REFERENCES visits(id),
  admission_id   INTEGER REFERENCES admissions(id),
  patient_id     INTEGER NOT NULL REFERENCES patients(id),
  doctor_id      INTEGER REFERENCES users(id),
  priority       TEXT NOT NULL DEFAULT 'routine'
                   CHECK (priority IN ('routine','urgent','stat')),
  status         TEXT NOT NULL DEFAULT 'ordered'
                   CHECK (status IN ('ordered','sample_collected','in_process','result_entered','verified','reported','cancelled')),
  clinical_notes TEXT,
  ordered_at     TEXT NOT NULL DEFAULT (datetime('now')),
  reported_at    TEXT,
  -- Where the order stands with the counter. A doctor orders a test; the
  -- cashier prices it and takes the money; only then does the bench see it.
  billing_status TEXT NOT NULL DEFAULT 'pending'
                   CHECK (billing_status IN ('pending','billed','paid','waived')),
  invoice_id     INTEGER REFERENCES invoices(id),
  -- The gate itself. Null means the order has not been let through to the
  -- bench; every hands-on step checks this one column.
  released_at    TEXT,
  released_by    INTEGER REFERENCES users(id),
  release_note   TEXT,
  referred_by    TEXT,
  referrer_name  TEXT
);
CREATE INDEX IF NOT EXISTS idx_lab_orders_status ON lab_orders(status);

CREATE TABLE IF NOT EXISTS lab_order_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id      INTEGER NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
  test_id       INTEGER REFERENCES lab_tests(id),
  test_name     TEXT NOT NULL,
  price         REAL NOT NULL DEFAULT 0,
  unit          TEXT,
  ref_range     TEXT,
  result_value  TEXT,
  result_notes  TEXT,
  abnormal_flag TEXT CHECK (abnormal_flag IN ('normal','low','high','critical')),
  status        TEXT NOT NULL DEFAULT 'ordered'
                  CHECK (status IN ('ordered','sample_collected','in_process','result_entered','verified','cancelled')),
  result_by     INTEGER REFERENCES users(id),
  result_at     TEXT,
  verified_by   INTEGER REFERENCES users(id),
  verified_at   TEXT
);

CREATE TABLE IF NOT EXISTS lab_samples (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id     INTEGER NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
  barcode      TEXT NOT NULL UNIQUE,
  sample_type  TEXT,
  collected_at TEXT NOT NULL DEFAULT (datetime('now')),
  collected_by INTEGER REFERENCES users(id)
);

-- ------------------------------------------------------------------- pharmacy
CREATE TABLE IF NOT EXISTS drugs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  generic_name   TEXT,
  combo          TEXT,
  form           TEXT,          -- tablet / syrup / injection ...
  strength       TEXT,
  mfr            TEXT,
  manufacturer   TEXT,
  hsn            TEXT,
  tax_pct        REAL NOT NULL DEFAULT 12,
  mrp            REAL NOT NULL DEFAULT 0,
  purchase_price REAL NOT NULL DEFAULT 0,
  pack_size      TEXT,
  units_per_pack INTEGER NOT NULL DEFAULT 1,
  -- What one unit is worth on the shelf: a strip, a bottle, a pack, whatever
  -- this medicine is counted in. Only an administrator sets it, and the stock
  -- register values the shelf by it. Zero means nobody has set one yet.
  unit_rate      REAL NOT NULL DEFAULT 0,
  reorder_level  REAL NOT NULL DEFAULT 10,
  schedule_type  TEXT,          -- H, H1, OTC ...
  barcode        TEXT,          -- the EAN/UPC printed on the pack
  active         INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_drugs_name ON drugs(name);

CREATE TABLE IF NOT EXISTS drug_batches (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  drug_id        INTEGER NOT NULL REFERENCES drugs(id) ON DELETE CASCADE,
  batch_no       TEXT NOT NULL,
  expiry_date    TEXT NOT NULL,
  qty_received   REAL NOT NULL DEFAULT 0,
  qty_available  REAL NOT NULL DEFAULT 0,
  mrp            REAL NOT NULL DEFAULT 0,
  purchase_price REAL NOT NULL DEFAULT 0,
  supplier       TEXT,
  barcode        TEXT,          -- label printed by the clinic for this batch
  received_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (drug_id, batch_no)
);
CREATE INDEX IF NOT EXISTS idx_batches_expiry ON drug_batches(expiry_date);

CREATE TABLE IF NOT EXISTS pharmacy_sales (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_no      TEXT NOT NULL UNIQUE,
  -- 'prescription' is dispensed against a clinic visit; 'counter' is a
  -- walk-in buying over the counter, who need not be our patient at all.
  sale_type    TEXT NOT NULL DEFAULT 'prescription'
                 CHECK (sale_type IN ('prescription','counter')),
  customer_name  TEXT,
  customer_phone TEXT,
  -- The outside doctor's prescription, required for Schedule H at the counter.
  rx_reference   TEXT,
  paid_amount    REAL NOT NULL DEFAULT 0,
  payment_mode   TEXT,
  payment_reference TEXT,
  patient_id   INTEGER REFERENCES patients(id),
  visit_id     INTEGER REFERENCES visits(id),
  admission_id INTEGER REFERENCES admissions(id),
  invoice_id   INTEGER REFERENCES invoices(id),
  gross        REAL NOT NULL DEFAULT 0,
  discount     REAL NOT NULL DEFAULT 0,
  tax          REAL NOT NULL DEFAULT 0,
  net          REAL NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'billed'
                 CHECK (status IN ('billed','returned','cancelled')),
  created_by   INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pharmacy_sale_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id      INTEGER NOT NULL REFERENCES pharmacy_sales(id) ON DELETE CASCADE,
  prescription_id INTEGER REFERENCES prescriptions(id),
  drug_id      INTEGER NOT NULL REFERENCES drugs(id),
  batch_id     INTEGER REFERENCES drug_batches(id),
  drug_name    TEXT NOT NULL,
  batch_no     TEXT,
  expiry_date  TEXT,
  qty          REAL NOT NULL,
  unit         TEXT,
  mrp          REAL NOT NULL,
  tax_pct      REAL NOT NULL DEFAULT 0,
  amount       REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS pharmacy_held_sales (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  hold_no        TEXT NOT NULL UNIQUE,
  customer_name  TEXT,
  customer_phone TEXT,
  rx_reference   TEXT,
  discount_mode  TEXT NOT NULL DEFAULT 'amount',
  discount_value REAL NOT NULL DEFAULT 0,
  note           TEXT,
  items_json     TEXT NOT NULL,
  item_count     INTEGER NOT NULL DEFAULT 0,
  total_estimate REAL NOT NULL DEFAULT 0,
  branch_id      INTEGER REFERENCES branches(id),
  created_by     INTEGER REFERENCES users(id),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ph_held_branch ON pharmacy_held_sales(branch_id, id);

CREATE TABLE IF NOT EXISTS held_drafts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  kind           TEXT NOT NULL,
  hold_no        TEXT NOT NULL UNIQUE,
  reference      TEXT NOT NULL,
  patient_id     INTEGER REFERENCES patients(id),
  payload_json   TEXT NOT NULL,
  item_count     INTEGER NOT NULL DEFAULT 0,
  total_estimate REAL NOT NULL DEFAULT 0,
  branch_id      INTEGER REFERENCES branches(id),
  created_by     INTEGER REFERENCES users(id),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_held_drafts_kind_branch ON held_drafts(kind, branch_id, id);

CREATE TABLE IF NOT EXISTS stock_ledger (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  drug_id       INTEGER NOT NULL REFERENCES drugs(id),
  batch_id      INTEGER REFERENCES drug_batches(id),
  txn_type      TEXT NOT NULL CHECK (txn_type IN ('purchase','sale','return','adjustment','expiry','ip_issue')),
  qty_delta     REAL NOT NULL,
  balance_after REAL NOT NULL,
  ref_type      TEXT,
  ref_id        INTEGER,
  notes         TEXT,
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_drug ON stock_ledger(drug_id, created_at);

-- ---------------------------------------------------------- billing / payment
CREATE TABLE IF NOT EXISTS services (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  code     TEXT NOT NULL UNIQUE,
  name     TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other'
             CHECK (category IN ('consultation','procedure','lab','radiology','room','nursing','pharmacy','other')),
  price    REAL NOT NULL DEFAULT 0,
  tax_pct  REAL NOT NULL DEFAULT 0,
  active   INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS invoices (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no         TEXT NOT NULL UNIQUE,
  patient_id         INTEGER NOT NULL REFERENCES patients(id),
  visit_id           INTEGER REFERENCES visits(id),
  admission_id       INTEGER REFERENCES admissions(id),
  kind               TEXT NOT NULL DEFAULT 'opd'
                       CHECK (kind IN ('opd','ipd','pharmacy','lab','other')),
  status             TEXT NOT NULL DEFAULT 'unpaid'
                       CHECK (status IN ('draft','unpaid','partial','paid','cancelled','written_off')),
  gross              REAL NOT NULL DEFAULT 0,
  discount           REAL NOT NULL DEFAULT 0,
  sliding_discount   REAL NOT NULL DEFAULT 0,
  assistance_covered REAL NOT NULL DEFAULT 0,
  insurance_covered  REAL NOT NULL DEFAULT 0,
  tax                REAL NOT NULL DEFAULT 0,
  net                REAL NOT NULL DEFAULT 0,
  paid               REAL NOT NULL DEFAULT 0,
  balance            REAL NOT NULL DEFAULT 0,
  notes              TEXT,
  created_by         INTEGER REFERENCES users(id),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at          TEXT
);
CREATE INDEX IF NOT EXISTS idx_invoices_patient ON invoices(patient_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);

CREATE TABLE IF NOT EXISTS invoice_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  ref_type    TEXT,          -- consultation | lab | pharmacy | room | service
  ref_id      INTEGER,
  description TEXT NOT NULL,
  qty         REAL NOT NULL DEFAULT 1,
  unit_price  REAL NOT NULL DEFAULT 0,
  discount    REAL NOT NULL DEFAULT 0,
  tax_pct     REAL NOT NULL DEFAULT 0,
  amount      REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_no  TEXT NOT NULL UNIQUE,
  invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  patient_id  INTEGER NOT NULL REFERENCES patients(id),
  amount      REAL NOT NULL,
  mode        TEXT NOT NULL CHECK (mode IN
                ('cash','card','upi','netbanking','cheque','insurance','assistance','wallet')),
  reference   TEXT,
  notes       TEXT,
  received_by INTEGER REFERENCES users(id),
  paid_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- "Payment Plan Agreement Form" branch of the workflow
CREATE TABLE IF NOT EXISTS payment_plans (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  agreement_no       TEXT NOT NULL UNIQUE,
  invoice_id         INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  patient_id         INTEGER NOT NULL REFERENCES patients(id),
  total_amount       REAL NOT NULL,
  down_payment       REAL NOT NULL DEFAULT 0,
  installments       INTEGER NOT NULL,
  installment_amount REAL NOT NULL,
  frequency          TEXT NOT NULL DEFAULT 'monthly'
                       CHECK (frequency IN ('weekly','fortnightly','monthly')),
  start_date         TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'active'
                       CHECK (status IN ('active','completed','defaulted','cancelled')),
  notes              TEXT,
  agreed_by          INTEGER REFERENCES users(id),
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_plan_installments (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id   INTEGER NOT NULL REFERENCES payment_plans(id) ON DELETE CASCADE,
  seq       INTEGER NOT NULL,
  due_date  TEXT NOT NULL,
  amount    REAL NOT NULL,
  paid      REAL NOT NULL DEFAULT 0,
  status    TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due','paid','overdue','waived'))
);

-- "Document Payment Exception" branch of the workflow
CREATE TABLE IF NOT EXISTS payment_exceptions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  patient_id  INTEGER NOT NULL REFERENCES patients(id),
  amount      REAL NOT NULL,
  reason      TEXT NOT NULL,
  approved_by INTEGER REFERENCES users(id),
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------- IPD / wards
CREATE TABLE IF NOT EXISTS wards (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  code   TEXT NOT NULL UNIQUE,
  name   TEXT NOT NULL,
  kind   TEXT NOT NULL DEFAULT 'general'
           CHECK (kind IN ('general','semi_private','private','deluxe','icu','maternity','daycare','nicu')),
  floor  TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS beds (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ward_id         INTEGER NOT NULL REFERENCES wards(id) ON DELETE CASCADE,
  bed_no          TEXT NOT NULL,
  tariff_per_day  REAL NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'vacant'
                    CHECK (status IN ('vacant','occupied','blocked','cleaning')),
  active          INTEGER NOT NULL DEFAULT 1,
  UNIQUE (ward_id, bed_no)
);

CREATE TABLE IF NOT EXISTS admissions (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_no                 TEXT NOT NULL UNIQUE,
  patient_id            INTEGER NOT NULL REFERENCES patients(id),
  visit_id              INTEGER REFERENCES visits(id),
  doctor_id             INTEGER NOT NULL REFERENCES users(id),
  ward_id               INTEGER NOT NULL REFERENCES wards(id),
  bed_id                INTEGER NOT NULL REFERENCES beds(id),
  admission_type        TEXT NOT NULL DEFAULT 'planned'
                          CHECK (admission_type IN ('planned','emergency','daycare','maternity','observation')),
  admitted_at           TEXT NOT NULL DEFAULT (datetime('now')),
  reason                TEXT,
  provisional_diagnosis TEXT,
  attendant_name        TEXT,
  attendant_phone       TEXT,
  status                TEXT NOT NULL DEFAULT 'admitted'
                          CHECK (status IN ('admitted','discharged','lama','transferred','expired')),
  discharged_at         TEXT,
  discharge_type        TEXT CHECK (discharge_type IN ('recovered','referred','lama','absconded','expired','transferred')),
  final_diagnosis       TEXT,
  course_in_hospital    TEXT,
  discharge_advice      TEXT,
  discharge_medication  TEXT,
  follow_up_date        TEXT,
  discharged_by         INTEGER REFERENCES users(id),
  invoice_id            INTEGER REFERENCES invoices(id),
  created_by            INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_admissions_status ON admissions(status);

CREATE TABLE IF NOT EXISTS bed_transfers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  admission_id   INTEGER NOT NULL REFERENCES admissions(id) ON DELETE CASCADE,
  from_bed_id    INTEGER REFERENCES beds(id),
  to_bed_id      INTEGER NOT NULL REFERENCES beds(id),
  reason         TEXT,
  transferred_at TEXT NOT NULL DEFAULT (datetime('now')),
  transferred_by INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS ip_notes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  admission_id INTEGER NOT NULL REFERENCES admissions(id) ON DELETE CASCADE,
  note_type    TEXT NOT NULL DEFAULT 'doctor_round'
                 CHECK (note_type IN ('doctor_round','nursing','procedure','diet','physio','handover')),
  note         TEXT NOT NULL,
  created_by   INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ipnotes_admission ON ip_notes(admission_id);

CREATE TABLE IF NOT EXISTS ip_medication_orders (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  admission_id INTEGER NOT NULL REFERENCES admissions(id) ON DELETE CASCADE,
  drug_id      INTEGER REFERENCES drugs(id),
  drug_name    TEXT NOT NULL,
  dose         TEXT,
  frequency    TEXT,
  route        TEXT DEFAULT 'oral',
  start_date   TEXT NOT NULL,
  end_date     TEXT,
  status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active','stopped','completed')),
  ordered_by   INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ip_medication_admin (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id        INTEGER NOT NULL REFERENCES ip_medication_orders(id) ON DELETE CASCADE,
  admission_id    INTEGER NOT NULL REFERENCES admissions(id) ON DELETE CASCADE,
  due_at          TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'due'
                    CHECK (status IN ('due','given','missed','held','refused')),
  administered_at TEXT,
  administered_by INTEGER REFERENCES users(id),
  notes           TEXT
);

CREATE TABLE IF NOT EXISTS ip_charges (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  admission_id INTEGER NOT NULL REFERENCES admissions(id) ON DELETE CASCADE,
  service_id   INTEGER REFERENCES services(id),
  description  TEXT NOT NULL,
  qty          REAL NOT NULL DEFAULT 1,
  unit_price   REAL NOT NULL DEFAULT 0,
  amount       REAL NOT NULL DEFAULT 0,
  charge_date  TEXT NOT NULL DEFAULT (date('now')),
  billed       INTEGER NOT NULL DEFAULT 0,
  created_by   INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ------------------------------------------------- WhatsApp / communications
CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  wa_number       TEXT NOT NULL UNIQUE,
  patient_id      INTEGER REFERENCES patients(id),
  state           TEXT NOT NULL DEFAULT 'idle',
  context         TEXT NOT NULL DEFAULT '{}',   -- JSON
  preferred_lang  TEXT,
  last_message_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at      TEXT
);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  wa_number           TEXT NOT NULL,
  direction           TEXT NOT NULL CHECK (direction IN ('in','out')),
  body                TEXT,
  message_type        TEXT NOT NULL DEFAULT 'text',
  payload             TEXT,
  provider_message_id TEXT,
  status              TEXT NOT NULL DEFAULT 'received'
                        CHECK (status IN ('received','queued','sent','delivered','read','failed')),
  error               TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_wa_msgs_number ON whatsapp_messages(wa_number, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  channel      TEXT NOT NULL DEFAULT 'whatsapp'
                 CHECK (channel IN ('whatsapp','sms','email')),
  to_addr      TEXT NOT NULL,
  template     TEXT,
  body         TEXT NOT NULL,
  ref_type     TEXT,
  ref_id       INTEGER,
  status       TEXT NOT NULL DEFAULT 'queued'
                 CHECK (status IN ('queued','sent','failed','cancelled')),
  attempts     INTEGER NOT NULL DEFAULT 0,
  error        TEXT,
  scheduled_at TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at      TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_status ON notifications(status, scheduled_at);

-- ------------------------------------------------------------ audit / config
CREATE TABLE IF NOT EXISTS audit_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id),
  actor      TEXT,
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  INTEGER,
  details    TEXT,
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS counters (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL DEFAULT 0
);

-- =============================================================================
-- Insurance / TPA: policies, pre-authorisation and claims
-- =============================================================================

CREATE TABLE IF NOT EXISTS insurers (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  code              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  kind              TEXT NOT NULL DEFAULT 'insurer'
                      CHECK (kind IN ('insurer','tpa','government_scheme','corporate')),
  -- The TPA that administers claims for this insurer, when they differ.
  administered_by   INTEGER REFERENCES insurers(id),
  contact_person    TEXT,
  phone             TEXT,
  email             TEXT,
  claim_email       TEXT,
  portal_url        TEXT,
  address           TEXT,
  cashless          INTEGER NOT NULL DEFAULT 1,
  preauth_tat_hours INTEGER NOT NULL DEFAULT 24,
  settlement_days   INTEGER NOT NULL DEFAULT 30,
  tariff_discount_pct REAL NOT NULL DEFAULT 0,
  notes             TEXT,
  active            INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS patient_policies (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id      INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  insurer_id      INTEGER NOT NULL REFERENCES insurers(id),
  policy_no       TEXT NOT NULL,
  member_id       TEXT,
  card_number     TEXT,
  scheme          TEXT DEFAULT 'retail'
                    CHECK (scheme IN ('retail','corporate','group','government','esic','cghs')),
  policy_holder   TEXT,
  relationship    TEXT DEFAULT 'self',
  sum_insured     REAL NOT NULL DEFAULT 0,
  sum_utilised    REAL NOT NULL DEFAULT 0,
  copay_pct       REAL NOT NULL DEFAULT 0,
  room_rent_limit REAL,                 -- per-day cap; excess triggers proportionate deduction
  valid_from      TEXT,
  valid_to        TEXT,
  waiting_till    TEXT,                 -- initial waiting period for planned procedures
  status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','expired','suspended','exhausted')),
  verified_at     TEXT,
  verified_by     INTEGER REFERENCES users(id),
  notes           TEXT,
  created_by      INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (patient_id, insurer_id, policy_no)
);
CREATE INDEX IF NOT EXISTS idx_policies_patient ON patient_policies(patient_id);

-- ------------------------------------------------------- pre-authorisation
CREATE TABLE IF NOT EXISTS preauths (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  preauth_no       TEXT NOT NULL UNIQUE,
  patient_id       INTEGER NOT NULL REFERENCES patients(id),
  policy_id        INTEGER NOT NULL REFERENCES patient_policies(id),
  insurer_id       INTEGER NOT NULL REFERENCES insurers(id),
  admission_id     INTEGER REFERENCES admissions(id),
  visit_id         INTEGER REFERENCES visits(id),
  doctor_id        INTEGER REFERENCES users(id),
  kind             TEXT NOT NULL DEFAULT 'planned'
                     CHECK (kind IN ('planned','emergency','enhancement','daycare')),
  parent_id        INTEGER REFERENCES preauths(id),   -- set on an enhancement
  status           TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft','submitted','query_raised','approved',
                                       'partially_approved','rejected','withdrawn','expired','cancelled')),
  icd_code         TEXT,
  diagnosis        TEXT,
  procedure_name   TEXT,
  treatment_plan   TEXT,
  clinical_notes   TEXT,
  past_history     TEXT,
  estimated_stay_days INTEGER,
  room_category    TEXT,
  requested_amount REAL NOT NULL DEFAULT 0,
  approved_amount  REAL NOT NULL DEFAULT 0,
  copay_amount     REAL NOT NULL DEFAULT 0,
  approval_no      TEXT,
  valid_till       TEXT,
  submitted_at     TEXT,
  decision_at      TEXT,
  reference_no     TEXT,                              -- the insurer's own reference
  rejection_reason TEXT,
  remarks          TEXT,
  created_by       INTEGER REFERENCES users(id),
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_preauth_status ON preauths(status);
CREATE INDEX IF NOT EXISTS idx_preauth_patient ON preauths(patient_id);

CREATE TABLE IF NOT EXISTS preauth_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  preauth_id INTEGER NOT NULL REFERENCES preauths(id) ON DELETE CASCADE,
  event      TEXT NOT NULL,
  detail     TEXT,
  amount     REAL,
  actor_id   INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------- claims
CREATE TABLE IF NOT EXISTS claims (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_no          TEXT NOT NULL UNIQUE,
  patient_id        INTEGER NOT NULL REFERENCES patients(id),
  policy_id         INTEGER NOT NULL REFERENCES patient_policies(id),
  insurer_id        INTEGER NOT NULL REFERENCES insurers(id),
  invoice_id        INTEGER REFERENCES invoices(id),
  admission_id      INTEGER REFERENCES admissions(id),
  visit_id          INTEGER REFERENCES visits(id),
  preauth_id        INTEGER REFERENCES preauths(id),
  claim_type        TEXT NOT NULL DEFAULT 'cashless'
                      CHECK (claim_type IN ('cashless','reimbursement')),
  status            TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','submitted','query_raised','under_process',
                                        'approved','settled','partially_settled','rejected','closed','cancelled')),
  billed_amount     REAL NOT NULL DEFAULT 0,
  claimed_amount    REAL NOT NULL DEFAULT 0,
  approved_amount   REAL NOT NULL DEFAULT 0,
  disallowed_amount REAL NOT NULL DEFAULT 0,
  copay_amount      REAL NOT NULL DEFAULT 0,
  tds_amount        REAL NOT NULL DEFAULT 0,
  settled_amount    REAL NOT NULL DEFAULT 0,
  disallow_reason   TEXT,
  rejection_reason  TEXT,
  utr_no            TEXT,
  submitted_at      TEXT,
  decision_at       TEXT,
  settled_at        TEXT,
  due_at            TEXT,                 -- expected settlement date, from the insurer's TAT
  remarks           TEXT,
  created_by        INTEGER REFERENCES users(id),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_patient ON claims(patient_id);

CREATE TABLE IF NOT EXISTS claim_items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id        INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  invoice_item_id INTEGER REFERENCES invoice_items(id),
  description     TEXT NOT NULL,
  category        TEXT,
  billed          REAL NOT NULL DEFAULT 0,
  claimed         REAL NOT NULL DEFAULT 0,
  approved        REAL NOT NULL DEFAULT 0,
  disallowed      REAL NOT NULL DEFAULT 0,
  disallow_reason TEXT,
  admissible      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS claim_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id   INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  event      TEXT NOT NULL,
  detail     TEXT,
  amount     REAL,
  actor_id   INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Checklist of papers the insurer wants; tracked as metadata, not file storage.
CREATE TABLE IF NOT EXISTS insurance_documents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  preauth_id  INTEGER REFERENCES preauths(id) ON DELETE CASCADE,
  claim_id    INTEGER REFERENCES claims(id) ON DELETE CASCADE,
  doc_type    TEXT NOT NULL,
  reference   TEXT,
  provided    INTEGER NOT NULL DEFAULT 0,
  notes       TEXT,
  recorded_by INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- =============================================================================
-- Account recovery
-- =============================================================================

CREATE TABLE IF NOT EXISTS password_resets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Only the hash is stored; the raw token exists solely in the emailed link.
  token_hash  TEXT NOT NULL UNIQUE,
  requested_by TEXT,               -- what the user typed, for the audit trail
  ip          TEXT,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_resets_user ON password_resets(user_id);

CREATE TABLE IF NOT EXISTS backups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  filename   TEXT NOT NULL UNIQUE,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  kind       TEXT NOT NULL DEFAULT 'manual' CHECK (kind IN ('manual','scheduled')),
  emailed_to TEXT,
  status     TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','failed')),
  error      TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- =============================================================================
-- Pharmacy stock register: suppliers, goods received, barcodes, stock takes
-- =============================================================================

CREATE TABLE IF NOT EXISTS suppliers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  contact_person TEXT,
  phone        TEXT,
  email        TEXT,
  address      TEXT,
  gstin        TEXT,
  dl_number    TEXT,            -- drug licence number
  credit_days  INTEGER NOT NULL DEFAULT 0,
  notes        TEXT,
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Goods received note: one supplier invoice of medicines coming in.
CREATE TABLE IF NOT EXISTS stock_purchases (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  grn_no        TEXT NOT NULL UNIQUE,
  supplier_id   INTEGER NOT NULL REFERENCES suppliers(id),
  invoice_no    TEXT,
  invoice_date  TEXT,
  received_at   TEXT NOT NULL DEFAULT (datetime('now')),
  gross         REAL NOT NULL DEFAULT 0,
  discount      REAL NOT NULL DEFAULT 0,
  tax           REAL NOT NULL DEFAULT 0,
  net           REAL NOT NULL DEFAULT 0,
  paid          REAL NOT NULL DEFAULT 0,
  due_date      TEXT,
  status        TEXT NOT NULL DEFAULT 'received'
                  CHECK (status IN ('received','partially_paid','paid','cancelled')),
  notes         TEXT,
  created_by    INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_purchases_supplier ON stock_purchases(supplier_id);

CREATE TABLE IF NOT EXISTS stock_purchase_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_id    INTEGER NOT NULL REFERENCES stock_purchases(id) ON DELETE CASCADE,
  drug_id        INTEGER NOT NULL REFERENCES drugs(id),
  batch_id       INTEGER REFERENCES drug_batches(id),
  batch_no       TEXT NOT NULL,
  expiry_date    TEXT NOT NULL,
  qty            REAL NOT NULL,
  free_qty       REAL NOT NULL DEFAULT 0,
  purchase_price REAL NOT NULL DEFAULT 0,
  mrp            REAL NOT NULL DEFAULT 0,
  tax_pct        REAL NOT NULL DEFAULT 0,
  discount_pct   REAL NOT NULL DEFAULT 0,
  amount         REAL NOT NULL DEFAULT 0
);

-- A physical count, and what it reconciled against the book figure.
CREATE TABLE IF NOT EXISTS stock_takes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  reference   TEXT NOT NULL UNIQUE,
  counted_at  TEXT NOT NULL DEFAULT (datetime('now')),
  notes       TEXT,
  counted_by  INTEGER REFERENCES users(id),
  lines       INTEGER NOT NULL DEFAULT 0,
  variances   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock_take_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  take_id      INTEGER NOT NULL REFERENCES stock_takes(id) ON DELETE CASCADE,
  drug_id      INTEGER NOT NULL REFERENCES drugs(id),
  batch_id     INTEGER NOT NULL REFERENCES drug_batches(id),
  book_qty     REAL NOT NULL,
  counted_qty  REAL NOT NULL,
  variance     REAL NOT NULL,
  reason       TEXT
);

-- ------------------------------------------------- doctor visiting hours
-- Our consultants sit for two or three hours, on days the admin fixes rather
-- than a standing weekly rota. A row here is one visiting window on one date,
-- and any window on a date REPLACES the weekly `doctor_schedules` pattern for
-- that date — so the appointment screen offers exactly what admin entered.
CREATE TABLE IF NOT EXISTS doctor_availability (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  avail_date   TEXT NOT NULL,               -- 'YYYY-MM-DD'
  start_time   TEXT NOT NULL,               -- 'HH:MM'
  end_time     TEXT NOT NULL,
  slot_minutes INTEGER NOT NULL DEFAULT 15,
  max_tokens   INTEGER NOT NULL DEFAULT 0,  -- 0 = as many as the window holds
  note         TEXT,
  created_by   INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (doctor_id, avail_date, start_time)
);
CREATE INDEX IF NOT EXISTS idx_avail_doctor_date ON doctor_availability(doctor_id, avail_date);

-- --------------------------------------------------- staff (in-app) alerts
-- What the doctor sees on their phone the moment the front desk books someone
-- into their clinic. The WhatsApp copy goes out through `notifications`; this
-- table is the bell inside the ERP, and it is per staff member, not per patient.
CREATE TABLE IF NOT EXISTS staff_notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,                 -- appointment_booked, appointment_cancelled ...
  title      TEXT NOT NULL,
  body       TEXT,
  route      TEXT,                          -- where the bell should take them
  ref_type   TEXT,
  ref_id     INTEGER,
  read_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_staff_notif ON staff_notifications(user_id, read_at, id);

-- ------------------------------------------------------ prescription sheets
-- One sheet is one prescription as the patient receives it: the doctor, the
-- date, what was found, and the medicines. Individual medicine lines stay in
-- `prescriptions` so the pharmacy queue and dispensing are unchanged — a sheet
-- simply groups the lines that were written together and holds what the printed
-- page needs.
CREATE TABLE IF NOT EXISTS prescription_sheets (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  rx_no          TEXT NOT NULL UNIQUE,
  patient_id     INTEGER NOT NULL REFERENCES patients(id),
  doctor_id      INTEGER NOT NULL REFERENCES users(id),
  visit_id       INTEGER REFERENCES visits(id),
  appointment_id INTEGER REFERENCES appointments(id),
  complaints     TEXT,
  findings       TEXT,
  diagnosis      TEXT,
  advice         TEXT,
  follow_up_date TEXT,
  status         TEXT NOT NULL DEFAULT 'issued'
                   CHECK (status IN ('issued','cancelled')),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rx_sheet_doctor ON prescription_sheets(doctor_id, created_at);
CREATE INDEX IF NOT EXISTS idx_rx_sheet_patient ON prescription_sheets(patient_id);

-- ---------------------------------------------------------------- diagnoses
-- The diagnosis list a prescription carries, coded rather than written out.
--
-- A term in a doctor's own words cannot be counted, claimed against or looked
-- up later; a code can. So each diagnosis keeps both — the ICD-10 code and the
-- term it stands for — and the term is copied onto the sheet rather than
-- joined to the master, because the wording of a code can be revised and a
-- prescription already handed to a patient must not change afterwards.
-- The code master itself already exists above as icd_codes(code, title,
-- chapter); this only records which of them a prescription carries.
--
-- Ranked, because a bill and a claim both need to know which complaint the
-- visit was actually for. Exactly one diagnosis on a sheet is primary.
CREATE TABLE IF NOT EXISTS prescription_diagnoses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_id   INTEGER NOT NULL REFERENCES prescription_sheets(id) ON DELETE CASCADE,
  code       TEXT,
  title      TEXT NOT NULL,
  rank       TEXT NOT NULL DEFAULT 'secondary'
               CHECK (rank IN ('primary','secondary')),
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rx_dx_sheet ON prescription_diagnoses(sheet_id, sort_order);

-- ------------------------------------------------------- external referrals
-- MRI, CT, ultrasound, outside labs or specialist consultations where the
-- clinic sends the patient to an external centre and tracks the facility + study.
CREATE TABLE IF NOT EXISTS external_referrals (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id       INTEGER NOT NULL REFERENCES patients(id),
  visit_id         INTEGER REFERENCES visits(id),
  consultation_id  INTEGER REFERENCES consultations(id) ON DELETE CASCADE,
  sheet_id         INTEGER REFERENCES prescription_sheets(id) ON DELETE CASCADE,
  doctor_id        INTEGER REFERENCES users(id),
  modality         TEXT NOT NULL DEFAULT 'MRI',
  test_name        TEXT NOT NULL,
  facility_name    TEXT NOT NULL,
  priority         TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine','urgent')),
  clinical_notes   TEXT,
  facility_contact TEXT,
  referred_on      TEXT,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ext_ref_patient ON external_referrals(patient_id);
CREATE INDEX IF NOT EXISTS idx_ext_ref_consult ON external_referrals(consultation_id);
CREATE INDEX IF NOT EXISTS idx_ext_ref_sheet ON external_referrals(sheet_id);
CREATE INDEX IF NOT EXISTS idx_ext_ref_visit ON external_referrals(visit_id);

-- ------------------------------------------------------------------ cash book
-- What the clinic spends and what it takes in that no patient was billed for.
--
-- Kept apart from invoices and payments, which are the record of what a named
-- patient was charged and what they handed over. This is the other side of the
-- same question — the rent, the salaries, the electricity, a reagent delivery
-- paid in cash, a room let out — and none of it belongs to anybody's file.
--
-- Money already collected through billing is NOT re-entered here. It is
-- counted from the invoices and the pharmacy counter where it already sits,
-- because a clinic that types its takings in twice will eventually report them
-- twice, and the second figure is the one somebody acts on.
--
-- An entry is never deleted, only voided with a reason. A cash book that can
-- lose a line is not a cash book, and "it was entered by mistake" is itself
-- something the clinic may need to see a year later.
CREATE TABLE IF NOT EXISTS cash_book (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ref_no      TEXT NOT NULL UNIQUE,
  direction   TEXT NOT NULL CHECK (direction IN ('in','out')),
  category    TEXT NOT NULL,
  amount      REAL NOT NULL CHECK (amount > 0),
  -- The day the money actually moved, which is not always the day it was typed.
  entry_date  TEXT NOT NULL,
  mode        TEXT NOT NULL DEFAULT 'cash'
                CHECK (mode IN ('cash','card','upi','netbanking','cheque','other')),
  payee       TEXT,
  reference   TEXT,
  notes       TEXT,
  supplier_id INTEGER REFERENCES suppliers(id),
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  voided_at   TEXT,
  voided_by   INTEGER REFERENCES users(id),
  void_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_cash_book_date ON cash_book(entry_date);
CREATE INDEX IF NOT EXISTS idx_cash_book_dir ON cash_book(direction, entry_date);

-- -------------------------------------------------------------- asset register
-- Every machine, instrument and piece of furniture the clinic owns: what it is,
-- where it stands, what it cost, who supplied it, and — for the ones it matters
-- on — when its calibration runs out.
--
-- Calibration is the reason this table earns its keep. A biochemistry analyser
-- or an X-ray unit past its calibration date is not a maintenance nuisance, it
-- is a machine reporting numbers nobody should act on, and the clinic finds out
-- on inspection rather than in advance. So the due date is a column of its own,
-- the screen sorts by it, and anything expired or close to it is flagged.
--
-- Almost every field is optional on purpose. An asset is entered the day it
-- arrives, from a delivery note that says little more than a name and a model;
-- the serial number, the location and the calibration dates follow as they
-- become known. Demanding them up front just means they are invented.
CREATE TABLE IF NOT EXISTS assets (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_no        TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  category        TEXT,
  make            TEXT,
  model           TEXT,
  serial_no       TEXT,
  quantity        INTEGER NOT NULL DEFAULT 1,
  location        TEXT,
  department_id   INTEGER REFERENCES departments(id),
  status          TEXT NOT NULL DEFAULT 'in_use'
                    CHECK (status IN ('in_use','standby','under_repair','condemned','disposed')),
  -- Where it came from.
  supplier        TEXT,
  po_no           TEXT,
  invoice_no      TEXT,
  purchase_date   TEXT,
  unit_cost       REAL,
  warranty_until  TEXT,
  amc_until       TEXT,
  -- Calibration. `calibration_months` is how often it is due; the clinic sets
  -- the dates themselves as certificates come in.
  needs_calibration  INTEGER NOT NULL DEFAULT 0,
  calibration_months INTEGER,
  last_calibrated    TEXT,
  calibration_due    TEXT,
  calibration_by     TEXT,
  certificate_no     TEXT,
  notes           TEXT,
  active          INTEGER NOT NULL DEFAULT 1,
  created_by      INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_assets_due ON assets(calibration_due);
CREATE INDEX IF NOT EXISTS idx_assets_cat ON assets(category);

-- What was done to an asset and when: a calibration, a service, a repair, a
-- move. Kept as its own log because "when was this last calibrated" is a
-- question with a history, not a single date — and the certificate that
-- answers it is a document an inspector asks to see.
CREATE TABLE IF NOT EXISTS asset_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id    INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL
                CHECK (kind IN ('calibration','service','repair','moved','status','note')),
  happened_on TEXT NOT NULL,
  detail      TEXT,
  done_by     TEXT,
  reference   TEXT,
  cost        REAL,
  next_due    TEXT,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_asset_events ON asset_events(asset_id, happened_on);

-- ---------------------------------------------------------------- the budget
-- What the owner expected each line to come to, month by month.
--
-- A budget cannot be derived from anything the clinic records — it is a
-- decision, not a measurement — so it is the one part of the commercial
-- analysis that has to be typed in. One row per line per month; a line with
-- no row is reported as "not budgeted" rather than as zero, because a blank
-- budget and a budget of nothing mean very different things when the variance
-- column is read.
CREATE TABLE IF NOT EXISTS budgets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  period     TEXT NOT NULL,              -- YYYY-MM
  line       TEXT NOT NULL,              -- a key from COMPARISON_LINES
  amount     REAL NOT NULL DEFAULT 0,
  note       TEXT,
  set_by     INTEGER REFERENCES users(id),
  set_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (period, line)
);
CREATE INDEX IF NOT EXISTS idx_budgets_period ON budgets(period);

-- ------------------------------------------------------- what is being done
-- A margin that moved is a question, not a finding. This is where the answer
-- goes: what was seen, what is being done, who is doing it and by when.
-- Without the last two a review meeting produces observations and no change.
CREATE TABLE IF NOT EXISTS owner_actions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  period      TEXT,                      -- YYYY-MM this came out of
  area        TEXT,                      -- a department key, or a line
  finding     TEXT NOT NULL,             -- what the numbers showed
  cause       TEXT,                      -- volume | price | discount | mix | purchase_cost | wastage | other
  action      TEXT NOT NULL,             -- what is being done about it
  responsible TEXT NOT NULL,             -- who is doing it
  due_date    TEXT,
  status      TEXT NOT NULL DEFAULT 'open'
                CHECK (status IN ('open','in_progress','done','dropped')),
  outcome     TEXT,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_owner_actions ON owner_actions(status, due_date);

-- ===================================================== what was not recorded
-- Seven of the owner's reports had no data behind them at all. These are the
-- books that make them real. Each is deliberately small: the clinic will only
-- keep a register it can fill in during a working day, and a form with thirty
-- boxes gets filled in with nothing.

-- Who was in, for how long, and whether the shift was covered. Doctors have
-- schedules and leave already; everybody else had nothing, so overtime and a
-- short-staffed shift were invisible until the payroll came in.
CREATE TABLE IF NOT EXISTS staff_attendance (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  on_date     TEXT NOT NULL,
  shift       TEXT NOT NULL DEFAULT 'general'
                CHECK (shift IN ('general','morning','evening','night','on_call')),
  status      TEXT NOT NULL DEFAULT 'present'
                CHECK (status IN ('present','absent','leave','week_off','holiday','half_day')),
  in_at       TEXT,
  out_at      TEXT,
  -- Hours, not a clock time: a night shift's out_at is the next morning and
  -- subtracting two times across midnight is where attendance systems go wrong.
  worked_hours    REAL,
  overtime_hours  REAL NOT NULL DEFAULT 0,
  notes       TEXT,
  recorded_by INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, on_date, shift)
);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON staff_attendance(on_date);

-- What a patient or family said went wrong, and what was done. Kept apart
-- from safety incidents on purpose: a complaint is somebody's experience and
-- is answered; an incident is a thing that happened to a patient and is
-- investigated. Running them in one register buries the second in the first.
CREATE TABLE IF NOT EXISTS complaints (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref_no        TEXT NOT NULL UNIQUE,
  patient_id    INTEGER REFERENCES patients(id),
  complainant   TEXT,
  contact       TEXT,
  received_on   TEXT NOT NULL DEFAULT (date('now')),
  channel       TEXT NOT NULL DEFAULT 'in_person'
                  CHECK (channel IN ('in_person','phone','whatsapp','email','letter','online','box')),
  category      TEXT NOT NULL DEFAULT 'other'
                  CHECK (category IN ('waiting_time','staff_conduct','clinical_care','billing',
                                      'cleanliness','facilities','pharmacy','diagnostics','other')),
  department_id INTEGER REFERENCES departments(id),
  severity      TEXT NOT NULL DEFAULT 'minor'
                  CHECK (severity IN ('minor','moderate','serious')),
  detail        TEXT NOT NULL,
  action_taken  TEXT,
  owner_name    TEXT,
  due_date      TEXT,
  status        TEXT NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open','investigating','resolved','closed','withdrawn')),
  resolved_on   TEXT,
  resolution    TEXT,
  satisfied     INTEGER,
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_complaints ON complaints(status, received_on);

-- Something that reached a patient, or very nearly did. The near miss matters
-- as much as the harm: it is the same failure with better luck, and a clinic
-- that only records harm learns nothing until somebody is hurt.
CREATE TABLE IF NOT EXISTS safety_incidents (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref_no        TEXT NOT NULL UNIQUE,
  happened_on   TEXT NOT NULL DEFAULT (date('now')),
  happened_at   TEXT,
  patient_id    INTEGER REFERENCES patients(id),
  department_id INTEGER REFERENCES departments(id),
  location      TEXT,
  kind          TEXT NOT NULL DEFAULT 'other'
                  CHECK (kind IN ('medication','fall','identification','procedure','specimen',
                                  'equipment','infection','documentation','delay','other')),
  harm          TEXT NOT NULL DEFAULT 'near_miss'
                  CHECK (harm IN ('near_miss','no_harm','minor','moderate','severe','death')),
  detail        TEXT NOT NULL,
  immediate_action TEXT,
  root_cause    TEXT,
  corrective_action TEXT,
  owner_name    TEXT,
  due_date      TEXT,
  status        TEXT NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open','investigating','action_agreed','closed')),
  closed_on     TEXT,
  reported_by   INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_incidents ON safety_incidents(status, happened_on);

-- The cleaning round and the infection-control check, as a signed-off log.
-- An area that was never checked and an area that failed its check are
-- different problems, so a missing round is counted rather than assumed clean.
CREATE TABLE IF NOT EXISTS hygiene_rounds (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  on_date       TEXT NOT NULL DEFAULT (date('now')),
  shift         TEXT NOT NULL DEFAULT 'morning'
                  CHECK (shift IN ('morning','afternoon','evening','night')),
  area          TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'housekeeping'
                  CHECK (kind IN ('housekeeping','disinfection','biomedical_waste',
                                  'hand_hygiene_audit','sterilisation','water_quality','pest_control')),
  score         REAL,                   -- out of 100, where the check is scored
  passed        INTEGER,
  issues        TEXT,
  action_taken  TEXT,
  done_by       TEXT,
  verified_by   INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hygiene ON hygiene_rounds(on_date, area);

-- Everything that expires and would stop the clinic if it lapsed: the
-- pharmacy licence, the biomedical-waste authorisation, the AERB registration
-- for the X-ray, the fire NOC, the indemnity policy. The asset register
-- already carries calibration and AMC; this is the paperwork, not the kit.
CREATE TABLE IF NOT EXISTS compliance_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'licence'
                  CHECK (kind IN ('licence','registration','insurance','contract','certification','tax','other')),
  authority     TEXT,
  reference_no  TEXT,
  issued_on     TEXT,
  valid_till    TEXT,
  renewal_notice_days INTEGER NOT NULL DEFAULT 60,
  owner_name    TEXT,
  cost          REAL,
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','applied','lapsed','not_required','superseded')),
  notes         TEXT,
  active        INTEGER NOT NULL DEFAULT 1,
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_compliance ON compliance_items(valid_till);

-- What each person was actually paid, month by month. The cash book has the
-- total that left the bank; this is the only thing that can say whether one
-- department's wage bill is growing, or who the overtime is going to.
CREATE TABLE IF NOT EXISTS payroll_lines (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  period        TEXT NOT NULL,               -- YYYY-MM
  user_id       INTEGER REFERENCES users(id),
  person        TEXT NOT NULL,               -- kept as text too: people leave, the record stays
  role          TEXT,
  department_id INTEGER REFERENCES departments(id),
  -- A consultant's share is not a salary and is reported separately, but it
  -- is paid through the same run and belongs in the same book.
  kind          TEXT NOT NULL DEFAULT 'salary'
                  CHECK (kind IN ('salary','doctor_payout','contract','stipend')),
  basic         REAL NOT NULL DEFAULT 0,
  allowances    REAL NOT NULL DEFAULT 0,
  overtime      REAL NOT NULL DEFAULT 0,
  deductions    REAL NOT NULL DEFAULT 0,
  net_pay       REAL NOT NULL DEFAULT 0,
  paid_on       TEXT,
  mode          TEXT,
  notes         TEXT,
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (period, person, kind)
);
CREATE INDEX IF NOT EXISTS idx_payroll ON payroll_lines(period);

-- The parts of a balance sheet that cannot be computed from trading.
--
-- Everything else on the owner's board is derived from what the clinic
-- recorded. A balance sheet cannot be: what the bank holds, what the owner
-- put in, what is still owed on a loan and what the assets were already worn
-- down by on the day this system started are facts from outside it. They are
-- entered as a dated position, and the statement carries the date it was
-- last trued up — a balance sheet resting on a year-old opening figure is
-- worth knowing about before anybody acts on it.
CREATE TABLE IF NOT EXISTS ledger_positions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  as_on       TEXT NOT NULL,
  line        TEXT NOT NULL,
  amount      REAL NOT NULL DEFAULT 0,
  note        TEXT,
  set_by      INTEGER REFERENCES users(id),
  set_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (as_on, line)
);
CREATE INDEX IF NOT EXISTS idx_positions ON ledger_positions(as_on);

-- ------------------------------------------------------------ sent documents
-- A bill sent to a patient's phone instead of handed to them on paper.
--
-- The file is kept, not rebuilt on demand. WhatsApp fetches the link once to
-- attach the document, but the patient keeps the link and may open it months
-- later, and what they see then has to be the bill that was sent — not the
-- bill as the system would draw it today. A tax invoice that quietly changes
-- after it has gone out is worse than no copy at all.
--
-- The token is the only thing guarding it, so it is long and random, and the
-- row carries an expiry: a link that outlives the clinic's interest in it is
-- a patient's medical spending sitting on the open internet forever.
CREATE TABLE IF NOT EXISTS document_shares (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  token         TEXT NOT NULL UNIQUE,
  kind          TEXT NOT NULL CHECK (kind IN ('invoice','pharmacy_sale','lab_report')),
  ref_id        INTEGER NOT NULL,
  doc_no        TEXT,
  filename      TEXT NOT NULL,
  -- Emptied once the link expires: the record of the send is worth keeping,
  -- the patient's bill sitting in the database afterwards is not.
  content       BLOB,
  bytes         INTEGER NOT NULL DEFAULT 0,
  wa_number     TEXT,
  channel       TEXT NOT NULL DEFAULT 'whatsapp'
                  CHECK (channel IN ('whatsapp','link')),
  message_id    INTEGER REFERENCES whatsapp_messages(id),
  sent_by       INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at    TEXT,
  downloads     INTEGER NOT NULL DEFAULT 0,
  last_seen_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_doc_shares_ref ON document_shares(kind, ref_id);
CREATE INDEX IF NOT EXISTS idx_doc_shares_made ON document_shares(created_at);

-- ----------------------------------------------------------- the expense book
-- What the clinic spends, under the headings the accounts office asked for.
--
-- The cash book next door records money moving. This records a cost being
-- incurred, which is not the same event: a supplier's invoice dated the 3rd
-- and paid on the 28th is one cost in this month and one payment in it, and a
-- clinic that only writes down payments cannot answer "what did October
-- actually cost" until every bill happens to be settled.
--
-- So an expense is the invoice, and payments hang off it. Each payment writes
-- the cash book entry it always would have — linked both ways — so the money
-- appears exactly once wherever money is counted, and the cost appears
-- exactly once wherever costs are counted.
CREATE TABLE IF NOT EXISTS expense_departments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  dept_key   TEXT NOT NULL UNIQUE,
  label      TEXT NOT NULL,
  commercial TEXT,
  seeded     INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_exp_dept_sort ON expense_departments(active, sort_order);

CREATE TABLE IF NOT EXISTS expense_categories (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  -- Never changes once it has been used: the reports key on it. The name
  -- above it is the clinic's to reword.
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  cost_group    TEXT NOT NULL DEFAULT 'operating'
                  CHECK (cost_group IN ('setup','operating','finance','schedule')),
  -- Whether this is a cost of the month at all. See src/db/expenseBook.js.
  nature        TEXT NOT NULL DEFAULT 'operating'
                  CHECK (nature IN ('operating','capital','stock','finance',
                                    'financing_capital','deposit','advance')),
  -- The row of the owner's monthly comparison this adds to, if any.
  report_line   TEXT,
  default_department TEXT NOT NULL DEFAULT 'common',
  -- Which cash book heading a payment under this one writes itself as, so
  -- the money appears in the cash flow and on the owner's board under a
  -- name that means something there too.
  cash_category TEXT,
  is_direct     INTEGER NOT NULL DEFAULT 0,
  is_fixed      INTEGER NOT NULL DEFAULT 0,
  note          TEXT,
  -- Shipped with the system, so the report that totals by it can rely on it
  -- being there. A seeded heading may be reworded and switched off, never
  -- deleted; one the clinic added itself may be.
  seeded        INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_exp_cat_group ON expense_categories(cost_group, sort_order);

CREATE TABLE IF NOT EXISTS expense_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES expense_categories(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  seeded      INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (category_id, name)
);
CREATE INDEX IF NOT EXISTS idx_exp_item_cat ON expense_items(category_id, sort_order);

CREATE TABLE IF NOT EXISTS expenses (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref_no        TEXT NOT NULL UNIQUE,
  category_id   INTEGER NOT NULL REFERENCES expense_categories(id),
  item_id       INTEGER REFERENCES expense_items(id),
  department    TEXT NOT NULL DEFAULT 'common',
  supplier_id   INTEGER REFERENCES suppliers(id),
  -- A supplier the clinic has no account with — the hardware shop down the
  -- road — is a name, not a record. Forcing one would stop the entry.
  supplier_name TEXT,
  description   TEXT,
  invoice_no    TEXT,
  invoice_date  TEXT NOT NULL,
  -- What the charge is for, where that is a stretch of time: a month's rent,
  -- a quarter's AMC. Without it a yearly licence read as one costly month.
  period_from   TEXT,
  period_to     TEXT,
  taxable       REAL NOT NULL DEFAULT 0,
  tax           REAL NOT NULL DEFAULT 0,
  total         REAL NOT NULL CHECK (total > 0),
  due_date      TEXT,
  -- Kept in step with the payments by the service that writes them; never
  -- typed in. 'void' is the only way a line leaves the totals.
  status        TEXT NOT NULL DEFAULT 'unpaid'
                  CHECK (status IN ('unpaid','part_paid','paid','void')),
  paid          REAL NOT NULL DEFAULT 0,
  approved_by   INTEGER REFERENCES users(id),
  approved_at   TEXT,
  approval_note TEXT,
  notes         TEXT,
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  voided_at     TEXT,
  voided_by     INTEGER REFERENCES users(id),
  void_reason   TEXT
);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(invoice_date);
CREATE INDEX IF NOT EXISTS idx_expenses_cat ON expenses(category_id, invoice_date);
CREATE INDEX IF NOT EXISTS idx_expenses_dept ON expenses(department, invoice_date);
CREATE INDEX IF NOT EXISTS idx_expenses_due ON expenses(status, due_date);

CREATE TABLE IF NOT EXISTS expense_payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  amount      REAL NOT NULL CHECK (amount > 0),
  paid_on     TEXT NOT NULL,
  mode        TEXT NOT NULL DEFAULT 'cash'
                CHECK (mode IN ('cash','card','upi','netbanking','cheque','other')),
  reference   TEXT,
  -- The cash book line this payment wrote. One rupee, one place it is counted.
  cash_book_id INTEGER REFERENCES cash_book(id),
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_exp_pay ON expense_payments(expense_id);

-- The invoice or receipt itself, and whatever approval came with it.
--
-- Held in the database rather than on disk because the container this runs in
-- is rebuilt on every deploy and anything written beside the code goes with
-- it. A bill nobody can produce afterwards is a bill that was never filed.
CREATE TABLE IF NOT EXISTS expense_attachments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL DEFAULT 'invoice'
                CHECK (kind IN ('invoice','receipt','approval','other')),
  filename    TEXT NOT NULL,
  mime        TEXT NOT NULL,
  bytes       INTEGER NOT NULL DEFAULT 0,
  content     BLOB NOT NULL,
  uploaded_by INTEGER REFERENCES users(id),
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_exp_att ON expense_attachments(expense_id);

-- --------------------------------------------------- stock, as it stood then
-- The shelf written down at the close of a day, batch by batch.
--
-- Without this a stock reconciliation cannot do the one thing it exists for.
-- Opening stock worked out by rolling today's shelf backwards through the
-- movements is the same arithmetic as the statement itself, so the two sides
-- always agree — including on the day somebody edits a quantity by hand or a
-- bug loses a movement. The difference line reads zero and means nothing.
--
-- A snapshot is an independent record: this many packs, at this cost, on this
-- date. From the next period onwards the statement can be wrong, which is
-- what makes it worth reading.
CREATE TABLE IF NOT EXISTS stock_snapshots (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  as_on     TEXT NOT NULL UNIQUE,     -- the close of this day
  units     REAL NOT NULL DEFAULT 0,
  value     REAL NOT NULL DEFAULT 0,
  batches   INTEGER NOT NULL DEFAULT 0,
  unpriced  INTEGER NOT NULL DEFAULT 0,
  notes     TEXT,
  taken_by  INTEGER REFERENCES users(id),
  taken_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_snapshot_lines (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL REFERENCES stock_snapshots(id) ON DELETE CASCADE,
  batch_id    INTEGER NOT NULL REFERENCES drug_batches(id),
  drug_id     INTEGER NOT NULL REFERENCES drugs(id),
  qty         REAL NOT NULL DEFAULT 0,
  cost        REAL NOT NULL DEFAULT 0,
  value       REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_snap_lines ON stock_snapshot_lines(snapshot_id);

-- ------------------------------------------------------- the consumables store
-- Every glove, swab, cannula and bin liner the clinic keeps.
--
-- Deliberately not the pharmacy. A medicine is bought in a batch with an
-- expiry and an MRP, sold to a named patient and taxed; a box of gauze is
-- received, put on a shelf and used until it runs out. Running them through
-- the same screens would mean asking a nurse for a batch number and a GST
-- rate before she could write down that she had taken two rolls of
-- micropore, and the honest outcome of that is a store nobody updates.
--
-- What is on the shelf is never stored as a number. It is the sum of the
-- movements, every one of which says who and when — because a figure that
-- can be typed over is a figure nobody can account for, and "the system
-- says 40 and there are 12" is the conversation this exists to prevent.
CREATE TABLE IF NOT EXISTS consumable_areas (
  code       TEXT PRIMARY KEY,
  label      TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS consumables (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT,
  area        TEXT NOT NULL REFERENCES consumable_areas(code),
  -- "Box of 100", "Pkt of 50", "Roll". The only thing that makes a count
  -- mean anything: twelve of something is twelve boxes or twelve pieces,
  -- and the difference is a thousand swabs.
  unit        TEXT NOT NULL DEFAULT 'No.',
  -- What the purchase order was raised for: the level the store is expected
  -- to hold, which is not a count of what is on the shelf.
  indent_qty  REAL NOT NULL DEFAULT 0,
  -- Below this, the screen asks for it to be re-ordered. Defaults from the
  -- indent until somebody who knows the usage sets it.
  reorder_at  REAL,
  seeded      INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_consumables_area ON consumables(area, sort_order);

CREATE TABLE IF NOT EXISTS consumable_movements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id      INTEGER NOT NULL REFERENCES consumables(id) ON DELETE CASCADE,
  -- 'opening'  what was on the shelf when the store was first written down
  -- 'receipt'  a delivery taken in
  -- 'issue'    given out to a room, a ward or a department
  -- 'wastage'  damaged, expired or spoiled
  -- 'return'   sent back to the supplier
  -- 'count'    a physical count correcting the book, either way
  kind         TEXT NOT NULL CHECK (kind IN ('opening','receipt','issue','wastage','return','count')),
  -- Signed: what it does to the shelf. A receipt is positive, an issue is
  -- negative, a count can be either.
  qty          REAL NOT NULL,
  moved_on     TEXT NOT NULL,
  supplier     TEXT,
  invoice_no   TEXT,
  -- What it cost, where anybody knows. Left empty rather than guessed: a
  -- store valued on invented prices is worse than one not valued at all.
  unit_cost    REAL,
  issued_to    TEXT,
  reason       TEXT,
  notes        TEXT,
  created_by   INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cons_moves ON consumable_movements(item_id, moved_on);
CREATE INDEX IF NOT EXISTS idx_cons_moves_when ON consumable_movements(moved_on);

-- ===========================================================================
-- The queue: categories, consulting rooms, and the tokens handed out
-- ===========================================================================

/*
 * The clinic's own category list, as it issued it.
 *
 * Twenty categories, each with a two-digit code, and a token is that code
 * and a sequence: 08-001 is the first Paediatrics patient of the day,
 * 08-002 the next, and 12-001 is the first at the laboratory. The code is
 * what makes a number spoken in a waiting room mean something — two
 * counters calling "number 7" tells nobody anything, and 08-007 tells the
 * right person everything.
 *
 * It is a table rather than a list in the code because the clinic will
 * change it: ENT and Urology are on it before either has a department here,
 * Oncology is off it, and General and Internal Medicine share one code.
 * Those are the clinic's decisions about its own front desk.
 */
CREATE TABLE IF NOT EXISTS queue_categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  -- '01' .. '20'. Text, not a number, because the leading zero is part of
  -- what is printed and 1-001 is not the token the clinic issued.
  code       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  -- 'consult' categories are seen in a consulting room; 'service'
  -- categories are counters — the lab, the pharmacy, the injection room.
  kind       TEXT NOT NULL DEFAULT 'consult' CHECK (kind IN ('consult','service')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

/*
 * The consulting rooms: two on the ground floor, two on the first.
 *
 * Which specialties sit in a room is a separate table, because a room takes
 * several — four or more — and because it changes when the clinic moves a
 * clinic around. Nothing about the building is assumed here: the rooms are
 * entered, and what the patient is told afterwards is read back from them,
 * so the slip in their hand and the screen on the wall cannot disagree.
 *
 * `floor_order` is what the screens sort by, because "First Floor" comes
 * before "Ground Floor" in the alphabet and after it in the building.
 */
CREATE TABLE IF NOT EXISTS op_rooms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,                     -- 'OP 1', as painted on the door
  floor       TEXT NOT NULL,                     -- 'Ground Floor', as a patient says it
  floor_order INTEGER NOT NULL DEFAULT 0,
  note        TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (floor, name)
);

/* Which specialties sit in which room. Many per room, by design. */
CREATE TABLE IF NOT EXISTS op_room_categories (
  room_id     INTEGER NOT NULL REFERENCES op_rooms(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES queue_categories(id) ON DELETE CASCADE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, category_id)
);

/*
 * A token, as handed over.
 *
 * One row per token rather than a number stamped on the visit, because the
 * clinic's own rule is a separate token for each service a patient goes to:
 * a child seen in Paediatrics and sent for a blood test holds 08-004 and
 * then 12-011, and both are real queue positions in different rooms. A
 * column on the visit could hold one of those two.
 *
 * The sequence restarts each morning because it is counted within the issue
 * date, which means no nightly job can forget to reset it. Past 999 it
 * simply carries on to 1000, as the clinic's note says.
 *
 * `status` is the token's own life, kept here rather than on the visit so
 * that a service token — a laboratory token with no consultation behind it
 * — is as callable as any other.
 */
CREATE TABLE IF NOT EXISTS queue_tokens (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id  INTEGER NOT NULL REFERENCES queue_categories(id),
  issue_date   TEXT NOT NULL,                    -- 'YYYY-MM-DD'
  seq          INTEGER NOT NULL,                 -- 1, 2, 3 … within the category, that day
  label        TEXT NOT NULL,                    -- '08-001', as printed
  patient_id   INTEGER REFERENCES patients(id),
  visit_id     INTEGER REFERENCES visits(id),
  doctor_id    INTEGER REFERENCES users(id),
  room_id      INTEGER REFERENCES op_rooms(id),
  status       TEXT NOT NULL DEFAULT 'waiting'
                 CHECK (status IN ('waiting','called','serving','done','cancelled')),
  called_at    TEXT,
  called_by    INTEGER REFERENCES users(id),
  call_count   INTEGER NOT NULL DEFAULT 0,
  passed_at    TEXT,                             -- last time nobody answered
  serving_at   TEXT,
  done_at      TEXT,
  note         TEXT,
  issued_by    INTEGER REFERENCES users(id),
  -- Which waiting room called it. Each branch numbers its own day from 001,
  -- so the branch is part of what makes a token number unique.
  branch_id    INTEGER REFERENCES branches(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
/*
 * One 08-001 per branch per day — an index rather than a table constraint,
 * created in src/db/index.js once the branch column is certain to exist on
 * an install that predates it. See the note there.
 */
CREATE INDEX IF NOT EXISTS idx_queue_tokens_day ON queue_tokens(issue_date, category_id, seq);
CREATE INDEX IF NOT EXISTS idx_queue_tokens_room ON queue_tokens(issue_date, room_id, status);
CREATE INDEX IF NOT EXISTS idx_queue_tokens_visit ON queue_tokens(visit_id);

-- ===========================================================================
-- The asset register's own codes: the branch, the item, and the label
-- ===========================================================================

/*
 * The clinic's branches.
 *
 * An asset code carries the branch it belongs to — SHC-WHLCH-0326-MPM-001 is
 * the first wheelchair bought in March 2026 at Melapalayam — so the branch
 * has to be a list the clinic keeps rather than a word typed on each asset.
 * Opening at Cheranmahadevi is then adding a row here, and every code minted
 * afterwards carries CH without anybody editing the format.
 */
CREATE TABLE IF NOT EXISTS branches (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  -- Two or three letters, as they appear in the middle of an asset code.
  code       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  address    TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

/*
 * The short code for a kind of thing.
 *
 * The second part of an asset code says what the thing is — WHLCH for a
 * wheelchair, BPAPP for a BP apparatus — and the point of it is that every
 * wheelchair in the clinic carries the same five letters. That only holds if
 * the codes are a list rather than something each person shortens their own
 * way, so they are kept here and reused.
 *
 * The clinic adds to it as it buys things it has not bought before, which is
 * why a code can be created from the asset screen in the same breath as the
 * asset.
 */
CREATE TABLE IF NOT EXISTS asset_item_codes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  category   TEXT,
  active     INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_item_codes_name ON asset_item_codes(name);

/*
 * What plays beside the numbers on the waiting-room screen.
 *
 * Half the television is the queue and half is the clinic's own poster —
 * the Sunday package, the new scanner, the vaccination camp. That half is
 * the only reason anybody looks up at the screen when their number is not
 * near, so it is worth having, and it is the clinic's to change on a
 * Saturday night without anybody touching the ERP's code.
 *
 * The image lives in the database rather than beside the code, for the same
 * reason an expense bill does: this container is rebuilt on every deploy,
 * and a poster written to disk is gone by the next release.
 */
CREATE TABLE IF NOT EXISTS display_slides (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT,
  mime       TEXT NOT NULL,
  bytes      INTEGER NOT NULL,
  content    BLOB NOT NULL,
  -- How long it stays up before the next one, in seconds.
  seconds    INTEGER NOT NULL DEFAULT 12,
  -- NULL shows it on every floor's screen; a floor name pins it to one.
  floor      TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  uploaded_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_slides_order ON display_slides(active, sort_order);

CREATE TABLE IF NOT EXISTS homecare_visits (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  hc_no             TEXT NOT NULL UNIQUE,
  patient_id        INTEGER REFERENCES patients(id),
  patient_name      TEXT NOT NULL,
  contact_phone     TEXT NOT NULL,
  service_type      TEXT NOT NULL DEFAULT 'doctor_visit',
  service_id        INTEGER REFERENCES services(id),
  assigned_staff_id INTEGER REFERENCES users(id),
  scheduled_date    TEXT NOT NULL,
  time_slot         TEXT,
  address           TEXT NOT NULL,
  landmark          TEXT,
  notes             TEXT,
  visit_summary     TEXT,
  vitals_id         INTEGER REFERENCES vitals(id),
  invoice_id        INTEGER REFERENCES invoices(id),
  source            TEXT NOT NULL DEFAULT 'desk',
  status            TEXT NOT NULL DEFAULT 'requested',
  dispatched_at     TEXT,
  completed_at      TEXT,
  cancel_reason     TEXT,
  branch_id         INTEGER REFERENCES branches(id),
  created_by        INTEGER REFERENCES users(id),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hc_date ON homecare_visits(scheduled_date, status);
CREATE INDEX IF NOT EXISTS idx_hc_patient ON homecare_visits(patient_id);
CREATE INDEX IF NOT EXISTS idx_hc_staff ON homecare_visits(assigned_staff_id, scheduled_date);

CREATE TABLE IF NOT EXISTS clinical_templates (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id  INTEGER NOT NULL REFERENCES users(id),
  scope      TEXT NOT NULL CHECK (scope IN ('diagnosis','medication','full')),
  name       TEXT NOT NULL,
  payload    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (doctor_id, scope, name)
);
CREATE INDEX IF NOT EXISTS idx_clinical_tpl_doctor_scope ON clinical_templates(doctor_id, scope);
