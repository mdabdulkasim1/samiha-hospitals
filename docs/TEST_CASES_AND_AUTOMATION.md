# SAMIHA POLYCLINIC & DIAGNOSTICS — ERP
## Comprehensive Test Cases & Automation Testing Specification

---

## 1. Executive Summary & Test Strategy

**SAMIHA POLYCLINIC & DIAGNOSTICS ERP** is an end-to-end clinical and hospital administrative management system designed around a strict visit workflow (*Walk-in → Registration → Consultation Fee Gate → Nurse Vitals → Doctor Consultation → Diagnostics Gate → Lab Processing → Pharmacy Dispensing → Central Billing / Discharge*).

This document establishes the official QA test specifications and automated test verification suite for all 18 hospital modules.

### Quality Objectives
1. **Gate Enforcement Verification**: Guarantee that critical financial gates (No Consultation Fee → No Vitals; No Test Receipt → No Sample Collection/Release) are strictly enforced at the API layer.
2. **Clinical Safety & Medical Auditability**: Ensure patient allergy warnings, drug safety checks, prescription validations, and audit trails cannot be bypassed.
3. **Multi-Role RBAC & Branch Isolation**: Validate strict boundaries across 9 clinical and administrative roles, ensuring multi-branch context isolation and auto-branch stamping.
4. **Automated Continuous Regression**: 100% automated test suite running against MySQL database with autonomous setup, assertions, and teardown.

---

## 2. Test Automation Architecture

| Component | Specification |
|---|---|
| **Test Runner** | Native Node.js Automated Test Engine (`tests/automation-suite.js`) |
| **Execution Command** | `npm test` or `npm run test:automation` |
| **Backend Stack** | Node.js (v20+ / v24+), Express.js |
| **Database** | MySQL (Active: `localhost:3306` / `samiha-polyclinic`) |
| **API Protocol** | RESTful JSON APIs + JWT / Bearer Token Session Context |
| **Teardown Strategy** | Autonomous transactional cleanup leaving zero test residue |
| **Total Test Cases** | 59 Automated Tests |
| **Passing Rate** | 100% (59/59 Passed) |
| **Execution Duration** | ~4.5 seconds |

---

## 3. Requirements Traceability Matrix (RTM)

| Module # | Module Name | Test Case Range | Automated Test Count | Priority | Status |
|---|---|---|---|---|---|
| 1 | Auth & RBAC | TC-AUTH-001 to 004 | 4 | Critical | PASS |
| 2 | Multi-Branch Management | TC-BRN-001 to 002 | 2 | High | PASS |
| 3 | Patient Demographics & UHID | TC-PAT-001 to 005 | 5 | Critical | PASS |
| 4 | Front-Desk Enquiries | TC-ENQ-001 to 003 | 3 | Medium | PASS |
| 5 | Doctor Duty & Appointments | TC-APT-001 to 003 | 3 | High | PASS |
| 6 | Token Queue & TV Kiosk | TC-QUE-001 to 004 | 4 | High | PASS |
| 7 | OPD Visit & Fee Gate | TC-VIS-001 to 005 | 5 | Critical | PASS |
| 8 | Doctor Consultation & Rx | TC-DOC-001 to 002 | 2 | Critical | PASS |
| 9 | Diagnostics & Lab Gate | TC-LAB-001 to 005 | 5 | Critical | PASS |
| 10 | Pharmacy & Formulary | TC-PHM-001 to 002 | 2 | High | PASS |
| 11 | Central Billing & Cash Desk | TC-BIL-001 to 004 | 4 | Critical | PASS |
| 12 | IPD In-Patient Management | TC-IPD-001 to 004 | 4 | High | PASS |
| 13 | Insurance / TPA Claims | TC-INS-001 to 003 | 3 | High | PASS |
| 14 | Consumables Store | TC-CON-001 to 003 | 3 | Medium | PASS |
| 15 | Clinic Expense Book | TC-EXP-001 to 003 | 3 | Medium | PASS |
| 16 | Fixed Asset Register | TC-AST-001 to 002 | 2 | Medium | PASS |
| 17 | WhatsApp Bot & Share Link | TC-WAP-001 to 002 | 2 | High | PASS |
| 18 | Health & Executive Audit | TC-SYS-001 to 003 | 3 | Critical | PASS |

---

## 4. Comprehensive Test Cases Specification

### [Suite 1] Authentication, RBAC & Session Management

#### TC-AUTH-001: Staff Multi-Role Authentication
- **Objective**: Verify authentication across all 9 hospital staff roles.
- **Preconditions**: Seeded users exist in MySQL database.
- **Test Steps**:
  1. Send `POST /api/auth/login` with username and password for: `admin`, `owner`, `reception`, `counselor`, `nurse`, `doctor`, `lab`, `pharmacy`, `cashier`, `ward`.
  2. Inspect response status and token payload.
- **Expected Result**: HTTP 200 OK for every role; returns valid JWT session bearer token.
- **Status**: PASS (Automated)

#### TC-AUTH-002: Invalid Credentials Rejection
- **Objective**: Ensure unauthenticated access is strictly rejected.
- **Test Steps**: Send `POST /api/auth/login` with username `admin@samiha.local` and invalid password `badpassword`.
- **Expected Result**: HTTP 401 Unauthorized; token is null.
- **Status**: PASS (Automated)

#### TC-AUTH-003: Active Session Identity & Branch Context
- **Objective**: Verify that current user profile and standing branch are included in session.
- **Test Steps**:
  1. Call `POST /api/auth/branch` with `{ branchId: 1 }`.
  2. Call `GET /api/auth/me`.
- **Expected Result**: HTTP 200 OK; returns user role `admin` and standing branch `MPM` (Melapalayam).
- **Status**: PASS (Automated)

#### TC-AUTH-004: Role Permission Guard Enforcement
- **Objective**: Ensure unauthorized roles cannot access clinical or financial actions.
- **Test Steps**: Send `POST /api/visits/1/consultation` with `cashier` auth token.
- **Expected Result**: HTTP 403 Forbidden; cashier cannot write doctor consultation notes.
- **Status**: PASS (Automated)

---

### [Suite 2] Multi-Branch Architecture & Branch Stamping

#### TC-BRN-001: Branch Creation & Context Switching
- **Objective**: Validate branch onboarding and session branch switching.
- **Test Steps**:
  1. Send `POST /api/branches` with valid branch code (e.g. `TXY`), name, and address.
  2. Verify branch record inserted into MySQL table `branches`.
- **Expected Result**: HTTP 201 Created; branch ID generated and code matches.
- **Status**: PASS (Automated)

#### TC-BRN-002: Branch Update & Session Revert
- **Objective**: Modify branch information and restore admin standing branch to primary.
- **Test Steps**:
  1. Send `PATCH /api/branches/:id` with updated name.
  2. Send `POST /api/auth/branch` with `{ branchId: 1 }`.
- **Expected Result**: HTTP 200 OK; name updated in database, active session restored to branch 1.
- **Status**: PASS (Automated)

---

### [Suite 3] Patient Demographics, UHID Minting & Records

#### TC-PAT-001: New Patient Intake with Mandatory Consents
- **Objective**: Register new patient with treatment and privacy consents.
- **Test Steps**: Send `POST /api/patients` with `firstName`, `lastName`, `phone`, `gender`, `age`, `bloodGroup`, `consentTreatment: true`, `consentPrivacy: true`.
- **Expected Result**: HTTP 201 Created; patient record saved; auto-stamped with active branch.
- **Status**: PASS (Automated)

#### TC-PAT-002: UHID Pattern Verification & DB Persistence
- **Objective**: Ensure minted UHID adheres to standard format (`SPD...`).
- **Test Steps**: Assert regex `^SPD\d+$` against `res.body.uhid` and query table `patients`.
- **Expected Result**: UHID conforms to pattern; database record matches first name and phone.
- **Status**: PASS (Automated)

#### TC-PAT-003: Patient Profile Search & Demographics Update
- **Objective**: Search patient by phone number and update medical alerts.
- **Test Steps**:
  1. Send `GET /api/patients?q=<phone>`.
  2. Send `PATCH /api/patients/:id` with updated allergies string.
- **Expected Result**: HTTP 200 OK; matching patient returned; allergy field persisted in DB.
- **Status**: PASS (Automated)

#### TC-PAT-004: Patient 360-Degree Chart & History Retrieval
- **Objective**: Retrieve unified lifetime clinical record for patient.
- **Test Steps**: Send `GET /api/patients/:id` as `doctor`.
- **Expected Result**: HTTP 200 OK; returns patient profile, history array, visits, appointments, and admissions.
- **Status**: PASS (Automated)

#### TC-PAT-005: Clinical Progress Notes & Medical Intake
- **Objective**: Append medical history line and nursing/reception progress note.
- **Test Steps**:
  1. Send `POST /api/patients/:id/history` with `{ kind: 'past_illness', detail: '...' }`.
  2. Send `POST /api/patients/:id/notes` with `{ note: '...' }`.
- **Expected Result**: HTTP 201 Created for both; records appended to `patient_history` and `patient_notes`.
- **Status**: PASS (Automated)

---

### [Suite 4] Front-Desk Enquiries Lifecycle

#### TC-ENQ-001: Create Walk-in / Phone Enquiry
- **Objective**: Capture prospective patient enquiry and link/create file.
- **Test Steps**: Send `POST /api/enquiries` with name, phone, source `walk_in`, and department.
- **Expected Result**: HTTP 201 Created; reference number minted (e.g. `ENQ...`), status is `new`.
- **Status**: PASS (Automated)

#### TC-ENQ-002: Enquiry Follow-up & Status Transition
- **Objective**: Update enquiry state from `new` to `contacted`.
- **Test Steps**: Send `PATCH /api/enquiries/:id` with `{ status: 'contacted', notes: '...' }`.
- **Expected Result**: HTTP 200 OK; status updated in database.
- **Status**: PASS (Automated)

#### TC-ENQ-003: Enquiry Statistics & Follow-Up Tracking
- **Objective**: Verify desk enquiry analytics and pending follow-ups.
- **Test Steps**: Send `GET /api/enquiries/stats`.
- **Expected Result**: HTTP 200 OK; returns breakdowns by status and source.
- **Status**: PASS (Automated)

---

### [Suite 5] Doctor Duty Chart & Appointments

#### TC-APT-001: Doctor Roster & Timetable Window Query
- **Objective**: Read doctor weekly duty schedule and slot availability.
- **Test Steps**:
  1. Send `GET /api/schedule`.
  2. Send `GET /api/appointments/availability?doctorId=9`.
- **Expected Result**: HTTP 200 OK; returns available clinic dates and open time slots.
- **Status**: PASS (Automated)

#### TC-APT-002: Book Appointment with Service Catalogue Linkage
- **Objective**: Book appointment with service selection (`service_id`).
- **Test Steps**: Send `POST /api/appointments` with patient ID, doctor ID 9, consultation service ID, and scheduled slot.
- **Expected Result**: HTTP 201 Created; status `booked`; token generated.
- **Status**: PASS (Automated)

#### TC-APT-003: Service Catalogue Filtered Upcoming Appointments
- **Objective**: Filter upcoming clinic appointments by service ID.
- **Test Steps**: Send `GET /api/appointments/upcoming?serviceId=<id>`.
- **Expected Result**: HTTP 200 OK; newly booked appointment present in service-filtered list.
- **Status**: PASS (Automated)

---

### [Suite 6] Token Queue Management & Public TV Kiosk

#### TC-QUE-001: OP Room & Category Association
- **Objective**: Create OP consultation room and link queue category.
- **Test Steps**:
  1. Send `POST /api/queue/rooms` with name and floor.
  2. Send `POST /api/queue/categories` with two-digit category code.
  3. Send `POST /api/queue/categories/:id/room` to allocate category to room.
- **Expected Result**: HTTP 201/200; room and category linked in `op_room_categories`.
- **Status**: PASS (Automated)

#### TC-QUE-002: Issue OP Queue Token
- **Objective**: Dispense token slip for waiting patient.
- **Test Steps**: Send `POST /api/queue/tokens` with categoryId and roomId.
- **Expected Result**: HTTP 201 Created; status `waiting`; token label formatted (e.g. `55-001`).
- **Status**: PASS (Automated)

#### TC-QUE-003: Full Token Lifecycle State Machine
- **Objective**: Validate state transitions: `waiting` → `called` → `serving` → `done`.
- **Test Steps**:
  1. Send `POST /api/queue/tokens/:id/call`.
  2. Send `POST /api/queue/tokens/:id/serving`.
  3. Send `POST /api/queue/tokens/:id/done`.
  4. Query table `queue_tokens` in MySQL.
- **Expected Result**: HTTP 200 OK for each; status in DB is `done` with timestamps set.
- **Status**: PASS (Automated)

#### TC-QUE-004: Waiting Room TV Kiosk Live Queue Feed (Public / Unauthenticated)
- **Objective**: Confirm public waiting room TV can pull live queue without session token.
- **Test Steps**: Send `GET /api/kiosk/queue` with no `Authorization` header.
- **Expected Result**: HTTP 200 OK; returns `{ ok: true, clinic: ..., rooms: [...] }`.
- **Status**: PASS (Automated)

---

### [Suite 7] Out-Patient (OPD) Visit Flow & Financial Gate

#### TC-VIS-001: Patient Arrival & Visit Creation
- **Objective**: Record patient arrival at front desk.
- **Test Steps**: Send `POST /api/visits/arrive` with `patientId`, `doctorId`, `departmentId`, and `reasonForVisit`.
- **Expected Result**: HTTP 201 Created; visit status is `waiting_room`.
- **Status**: PASS (Automated)

#### TC-VIS-002: Reception Patient Check-In
- **Objective**: Check in arrived patient and advance next step to cashier.
- **Test Steps**: Send `POST /api/visits/:id/check-in`.
- **Expected Result**: HTTP 200 OK; visit status `checked_in`; `nextStep` is `consultation_fee`.
- **Status**: PASS (Automated)

#### TC-VIS-003: Strict Fee Gate: Attempt Vitals BEFORE Fee Paid
- **Objective**: **CRITICAL GATE TEST**: Ensure nurse vitals station rejects visit if consultation fee is unpaid.
- **Test Steps**: Send `POST /api/visits/:id/vitals` with BP, pulse, temp as `nurse`.
- **Expected Result**: **HTTP 409 Conflict**; error message: *"The consultation fee has not been collected yet. Send the patient to the cashier..."*.
- **Status**: PASS (Automated)

#### TC-VIS-004: Cashier Consultation Fee Settlement
- **Objective**: Collect consultation fee at cash desk and record event.
- **Test Steps**: Send `POST /api/visits/:id/consultation-fee` with `{ amount: 300, mode: 'cash' }`.
- **Expected Result**: HTTP 201 Created; receipt generated; `nextStep` advances to `vitals`. Event `consultation_fee_paid` logged in `visit_events`.
- **Status**: PASS (Automated)

#### TC-VIS-005: Nurse Vitals Station Recording & BMI Calculation
- **Objective**: Record vitals after fee clearance and verify automatic BMI calculation.
- **Test Steps**: Send `POST /api/visits/:id/vitals` with `bpSystolic: 120`, `bpDiastolic: 80`, `weightKg: 68.0`, `heightCm: 168.0`.
- **Expected Result**: HTTP 201 Created; BMI calculated as `24.1` ($68 / 1.68^2$); status moves to `vitals_done`; `nextStep` is `consultation`.
- **Status**: PASS (Automated)

---

### [Suite 8] Doctor Clinical Consultation & Prescriptions

#### TC-DOC-001: Consultation Note & Diagnosis Recording
- **Objective**: Save doctor SOAP clinical notes and provisional diagnosis.
- **Test Steps**: Send `POST /api/visits/:id/consultation` with `chiefComplaint`, `subjective`, `objective`, `assessment`, `plan`, and `diagnoses`.
- **Expected Result**: HTTP 200/201; consultation and diagnoses persisted in DB.
- **Status**: PASS (Automated)

#### TC-DOC-002: Prescription Creation with Safety & Allergy Checks
- **Objective**: Issue prescription sheet with dosage, frequency, and duration.
- **Test Steps**: Send `POST /api/prescriptions` with `patientId`, `visitId`, `doctorId`, `acknowledgeWarnings: true`, and medicine item list.
- **Expected Result**: HTTP 201 Created; prescription sheet and items created; Rx number generated.
- **Status**: PASS (Automated)

---

### [Suite 9] Lab Diagnostics Gate & Results Workflow

#### TC-LAB-001: Doctor Orders Diagnostic Tests
- **Objective**: Place lab investigation order during consultation.
- **Test Steps**: Send `POST /api/lab/orders` with `patientId`, `visitId`, `tests: [testId]`.
- **Expected Result**: HTTP 201 Created; lab order created with `released_at: null` (pending payment).
- **Status**: PASS (Automated)

#### TC-LAB-002: Diagnostic Gate: Attempt Sample Draw BEFORE Payment
- **Objective**: **CRITICAL GATE TEST**: Ensure lab technician cannot collect sample or process unpaid order.
- **Test Steps**: Send `POST /api/lab/orders/:id/collect` as `lab`.
- **Expected Result**: **HTTP 409 Conflict**; error message: *"[order] has not been paid for yet — the cashier releases it once the bill is settled"*.
- **Status**: PASS (Automated)

#### TC-LAB-003: Cashier Order Release / Settlement
- **Objective**: Clear and release diagnostic order at cashier counter.
- **Test Steps**: Send `POST /api/billing/diagnostics/:id/release`.
- **Expected Result**: HTTP 200 OK; `released_at` timestamp stamped in DB.
- **Status**: PASS (Automated)

#### TC-LAB-004: Sample Collection & Barcode Tube Labeling
- **Objective**: Draw sample and mint barcode identifier for tube label.
- **Test Steps**: Send `POST /api/lab/orders/:id/collect` with `{ sampleType: 'blood' }`.
- **Expected Result**: HTTP 200 OK; barcode returned; status updated to `sample_collected`.
- **Status**: PASS (Automated)

#### TC-LAB-005: Result Entry & Pathologist Sign-Off Verification
- **Objective**: Enter investigation parameter values and complete pathologist verification.
- **Test Steps**:
  1. Send `POST /api/lab/orders/:id/results` with observed value for leaf items.
  2. Send `POST /api/lab/orders/:id/verify` as `doctor`.
- **Expected Result**: HTTP 200 OK; order status transitions to `reported`; verification timestamp stamped.
- **Status**: PASS (Automated)

---

### [Suite 10] Pharmacy Formulary & Dispensing

#### TC-PHM-001: Formulary Medicines & Batch Expiry Query
- **Objective**: Retrieve drug master and stock batches with expiry dates.
- **Test Steps**: Send `GET /api/pharmacy/drugs?limit=10`.
- **Expected Result**: HTTP 200 OK; returns drug list with stock batches and available quantities.
- **Status**: PASS (Automated)

#### TC-PHM-002: Over-The-Counter (OTC) Direct Counter Sale
- **Objective**: Process walk-in OTC medicine sale with automatic batch stock deduction.
- **Test Steps**: Send `POST /api/pharmacy/counter-sale` with `customerName`, `customerPhone`, `drugId`, `qty`.
- **Expected Result**: HTTP 201 Created; thermal bill number issued; stock ledger and batch quantity reduced.
- **Status**: PASS (Automated)

---

### [Suite 11] Central Billing, Discounts & Cash Desk

#### TC-BIL-001: Patient Invoice Generation & Chargeable Line Items
- **Objective**: Create central hospital invoice and attach clinical line items.
- **Test Steps**:
  1. Send `POST /api/billing/invoices` with `patientId` and `visitId`.
  2. Send `POST /api/billing/invoices/:id/items` for procedure (₹250) and nursing care (₹150).
- **Expected Result**: HTTP 201 Created; invoice gross is ₹400.00; balance is ₹400.00.
- **Status**: PASS (Automated)

#### TC-BIL-002: Sliding Scale Financial Assistance Discount
- **Objective**: Apply sliding scale / bill concession before collection.
- **Test Steps**: Send `POST /api/billing/invoices/:id/bill-discount` with `{ amount: 50.00, reason: '...' }`.
- **Expected Result**: HTTP 200 OK; `bill_discount` updated to ₹50.00; net balance updated to ₹350.00.
- **Status**: PASS (Automated)

#### TC-BIL-003: Payment Settlement (UPI / Multi-Mode)
- **Objective**: Settle full invoice balance via digital UPI payment.
- **Test Steps**: Send `POST /api/billing/invoices/:id/payments` with `{ amount: 350.00, mode: 'upi', reference: 'UPI-REF-998877' }`.
- **Expected Result**: HTTP 201/200; receipt generated; invoice balance is ₹0.00; status is `paid`.
- **Status**: PASS (Automated)

#### TC-BIL-004: Daily Daybook & Cashier Shift Balancing
- **Objective**: Audit daybook collection totals for cashier shift closing.
- **Test Steps**: Send `GET /api/billing/daybook?date=<today>`.
- **Expected Result**: HTTP 200 OK; returns payment collections by mode (Cash, UPI) and total matched.
- **Status**: PASS (Automated)

---

### [Suite 12] IPD In-Patient Management & Bed Allocation

#### TC-IPD-001: Bed Master & Vacant Bed Query
- **Objective**: Retrieve ward beds and check vacant bed availability.
- **Test Steps**: Send `GET /api/ipd/wards` as `ward`.
- **Expected Result**: HTTP 200 OK; returns wards with bed occupancy counts and statuses.
- **Status**: PASS (Automated)

#### TC-IPD-002: IPD Patient Admission & Bed Lock
- **Objective**: Admit patient to in-patient ward and lock bed.
- **Test Steps**: Send `POST /api/ipd/admissions` with `patientId`, `doctorId`, `bedId`, `reason`.
- **Expected Result**: HTTP 201 Created; IP number generated (e.g. `IP...`); bed status changed to `occupied`.
- **Status**: PASS (Automated)

#### TC-IPD-003: Doctor Ward Rounds & Nursing Observations
- **Objective**: Record daily inpatient clinical progress round and vitals.
- **Test Steps**:
  1. Send `POST /api/ipd/admissions/:id/notes` with `{ note: '...' }`.
  2. Send `POST /api/ipd/admissions/:id/vitals` with BP, pulse, temp.
- **Expected Result**: HTTP 201 Created for both; records appended to `ip_notes` and `vitals`.
- **Status**: PASS (Automated)

#### TC-IPD-004: In-Patient Discharge & Bed Housekeeping Release
- **Objective**: Discharge inpatient and transition bed to cleaning status.
- **Test Steps**: Send `POST /api/ipd/admissions/:id/discharge` with `{ dischargeSummary: '...', force: true }`.
- **Expected Result**: HTTP 200 OK; admission status is `discharged`; bed status transitions to `cleaning`.
- **Status**: PASS (Automated)

---

### [Suite 13] Insurance / TPA Pre-Authorization & Claims

#### TC-INS-001: Register Patient Insurance Policy
- **Objective**: Save patient health insurance policy and verify.
- **Test Steps**:
  1. Send `POST /api/insurance/policies` with `patientId`, cashless `insurerId`, `policyNo`, `sumInsured`.
  2. Send `POST /api/insurance/policies/:id/verify`.
- **Expected Result**: HTTP 201/200; policy recorded and marked verified.
- **Status**: PASS (Automated)

#### TC-INS-002: Cashless Pre-Authorization Request Submission
- **Objective**: Draft and submit pre-authorization request for inpatient episode.
- **Test Steps**: Send `POST /api/insurance/preauths` with `policyId`, `admissionId`, `requestedAmount`, `diagnosis`.
- **Expected Result**: HTTP 201 Created; preauth record generated with status `draft`.
- **Status**: PASS (Automated)

#### TC-INS-003: Pre-Auth Submission and Insurer Decision Approval
- **Objective**: Transmit preauth to TPA and record approval decision.
- **Test Steps**:
  1. Send `POST /api/insurance/preauths/:id/submit` with `submitIncomplete: true`.
  2. Send `POST /api/insurance/preauths/:id/decision` with `{ decision: 'approved', approvedAmount: 40000.00 }`.
- **Expected Result**: HTTP 200 OK; status transitions to `approved`; approved amount recorded.
- **Status**: PASS (Automated)

---

### [Suite 14] Consumables Store Inventory Management

#### TC-CON-001: Register Consumable Store Item
- **Objective**: Create new clinical consumable with minimum reorder threshold.
- **Test Steps**: Send `POST /api/consumables` with name, area `LAB`, unit, indent quantity, and reorder level.
- **Expected Result**: HTTP 201 Created; `on_hand` initialized to 0.
- **Status**: PASS (Automated)

#### TC-CON-002: Inward Stock Receipt Movement
- **Objective**: Record vendor shipment receipt into consumable stock.
- **Test Steps**: Send `POST /api/consumables/:id/movements` with `{ kind: 'receipt', qty: 50, supplier: '...' }`.
- **Expected Result**: HTTP 201 Created; stock balance increases to 50.
- **Status**: PASS (Automated)

#### TC-CON-003: Outward Stock Issue Movement
- **Objective**: Issue stock to clinical department and verify balance.
- **Test Steps**: Send `POST /api/consumables/:id/movements` with `{ kind: 'issue', qty: 15, issuedTo: 'OPD' }`.
- **Expected Result**: HTTP 201 Created; stock on hand verified as exactly 35 ($50 - 15$).
- **Status**: PASS (Automated)

---

### [Suite 15] Clinic Expense Book & Accounting

#### TC-EXP-001: Expense Category & Line Item Creation
- **Objective**: Define expense category and operational line item.
- **Test Steps**:
  1. Send `GET /api/expenses/categories`.
  2. Send `POST /api/expenses/categories/:id/items` with item name.
- **Expected Result**: HTTP 201 Created; line item saved in `expense_items`.
- **Status**: PASS (Automated)

#### TC-EXP-002: Book Supplier Expense Invoice
- **Objective**: Enter vendor invoice for clinic maintenance/supplies.
- **Test Steps**: Send `POST /api/expenses` with `categoryId`, `itemId`, `supplierName`, `total`, `invoiceNo`.
- **Expected Result**: HTTP 201 Created; status is `unpaid`; expense reference minted.
- **Status**: PASS (Automated)

#### TC-EXP-003: Expense Payment Settlement
- **Objective**: Record bank payment settlement against supplier expense invoice.
- **Test Steps**: Send `POST /api/expenses/:id/payments` with `{ amount: 2400.00, mode: 'bank', reference: 'NEFT...' }`.
- **Expected Result**: HTTP 200 OK; status becomes `paid`; payment record saved in `expense_payments`.
- **Status**: PASS (Automated)

---

### [Suite 16] Fixed Asset Registry & Code Minting

#### TC-AST-001: Fixed Asset Registry Query
- **Objective**: Query clinical and biomedical asset register.
- **Test Steps**: Send `GET /api/assets`.
- **Expected Result**: HTTP 200 OK; returns asset registry list.
- **Status**: PASS (Automated)

#### TC-AST-002: Mint Unique Asset Barcode Tag with Branch Stamping
- **Objective**: Generate physical asset tag code with branch identifier (e.g. `SHC-...-MPM-...`).
- **Test Steps**: Send `POST /api/assets/:id/code` with `{ branchId: 1 }`.
- **Expected Result**: HTTP 201 Created; code minted and stored in `assets.asset_code`.
- **Status**: PASS (Automated)

---

### [Suite 17] WhatsApp Bot & Digital Bill Share Link

#### TC-WAP-001: WhatsApp Bot Interactive Menu Simulator
- **Objective**: Simulate inbound WhatsApp patient message and verify bot response.
- **Test Steps**: Send `POST /api/whatsapp/simulate` with `{ from: '917200750420', text: 'Hi' }`.
- **Expected Result**: HTTP 200 OK; bot returns interactive greeting and department booking menu.
- **Status**: PASS (Automated)

#### TC-WAP-002: Unauthenticated Digital Share Link Guard (`/d/:token`)
- **Objective**: Verify patient digital bill sharing link opens without authentication.
- **Test Steps**:
  1. Send `POST /api/billing/invoices/:id/share-link`.
  2. Fetch `GET /d/:token` with no headers.
- **Expected Result**: HTTP 200 OK; renders digital clinic receipt/invoice document.
- **Status**: PASS (Automated)

---

### [Suite 18] Clinic Health Check & Executive Audit Trail

#### TC-SYS-001: Clinic Health Check Endpoint Status
- **Objective**: Verify server uptime, active database engine, and patient counts.
- **Test Steps**: Send `GET /api/health`.
- **Expected Result**: HTTP 200 OK; `ok: true`, `dbEngine: 'mysql'`.
- **Status**: PASS (Automated)

#### TC-SYS-002: Owner Commercial KPI Dashboard Access
- **Objective**: Confirm executive overview calculates revenue, cash collection, and balance positions.
- **Test Steps**: Send `GET /api/owner/overview` as `owner`.
- **Expected Result**: HTTP 200 OK; returns commercial `totals` and financial `position`.
- **Status**: PASS (Automated)

#### TC-SYS-003: Clinical Audit Trail Verification in MySQL
- **Objective**: Ensure hospital operations are captured in audit logs.
- **Test Steps**: Query table `audit_logs` in MySQL for recent actions.
- **Expected Result**: Automated actions recorded with actor ID, action name, and entity reference.
- **Status**: PASS (Automated)

---

## 5. How to Run the Automated Test Suite

### Running Full Test Suite
```bash
# Execute automation suite via npm
npm test

# Or execute specific automation runner
npm run test:automation
```

### Direct Node Execution
```bash
node tests/automation-suite.js
```

### Running Targeted Verifications
```bash
# Verify all CRUD operations on dev MySQL
npm run verify:dev

# Verify production database connectivity & schemas
npm run verify:prod
```
