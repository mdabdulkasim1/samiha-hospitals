# SAMIHA POLYCLINIC & DIAGNOSTICS ERP
## Automated Test Execution & Transaction-by-Transaction Report

**Execution Date:** 2026-11-26T12:55:49.739Z  
**Environment:** Node.js v24.12.0 | Database: MySQL (76.13.243.217 / `samihahospitals_app_db`) | Base URL: `http://localhost:3020`  
**Execution Duration:** 81.91s  
**Overall Result:** **100% PASSED** (59/59 Test Cases Passed, 84 Total Transactions)  

---

## 1. Executive Summary & Module Scorecard

| Module / Test Suite | Tests | Passed | Failed | Transactions | Avg Latency | Status |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Authentication, RBAC & Session Management** | 4 | 4 | 0 | 14 | 538ms | ✔ PASS |
| **Multi-Branch Architecture & Branch Stamping** | 2 | 2 | 0 | 3 | 490ms | ✔ PASS |
| **Patient Registration, UHID Minting & Records** | 5 | 5 | 0 | 6 | 481ms | ✔ PASS |
| **Front-Desk Enquiries Lifecycle** | 3 | 3 | 0 | 3 | 434ms | ✔ PASS |
| **Doctor Duty Chart & Appointments** | 3 | 3 | 0 | 4 | 1688ms | ✔ PASS |
| **Token Queue Management & Public TV Kiosk** | 4 | 4 | 0 | 8 | 642ms | ✔ PASS |
| **OPD Visit Flow & Strict Fee Gate Enforcement** | 5 | 5 | 0 | 5 | 1189ms | ✔ PASS |
| **Doctor Clinical Consultation & Orders** | 2 | 2 | 0 | 2 | 1130ms | ✔ PASS |
| **Lab Diagnostics Gate & Results Workflow** | 5 | 5 | 0 | 6 | 2491ms | ✔ PASS |
| **Pharmacy Formulary & Stock Dispensing** | 2 | 2 | 0 | 2 | 1039ms | ✔ PASS |
| **Central Billing, Discounts & Cash Desk** | 4 | 4 | 0 | 6 | 960ms | ✔ PASS |
| **IPD In-Patient Management & Bed Allocation** | 4 | 4 | 0 | 5 | 882ms | ✔ PASS |
| **Insurance / TPA Pre-Authorization & Claims** | 3 | 3 | 0 | 5 | 1064ms | ✔ PASS |
| **Consumables Store Inventory & Stock Movements** | 3 | 3 | 0 | 5 | 458ms | ✔ PASS |
| **Clinic Expense Book & Settlement** | 3 | 3 | 0 | 4 | 678ms | ✔ PASS |
| **Fixed Asset Registry & Code Minting** | 2 | 2 | 0 | 2 | 667ms | ✔ PASS |
| **WhatsApp Bot & Digital Bill Share Verification** | 2 | 2 | 0 | 2 | 899ms | ✔ PASS |
| **Health Check & Executive Audit Trail** | 3 | 3 | 0 | 2 | 1187ms | ✔ PASS |

---

## 2. Granular Transaction Log by Module

### [Suite 1] Authentication, RBAC & Session Management
*Tests in suite: 4 | Transactions logged: 14*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-001` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 917ms | `PASS` |
| `TXN-002` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 602ms | `PASS` |
| `TXN-003` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 591ms | `PASS` |
| `TXN-004` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 614ms | `PASS` |
| `TXN-005` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 616ms | `PASS` |
| `TXN-006` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 610ms | `PASS` |
| `TXN-007` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 568ms | `PASS` |
| `TXN-008` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 591ms | `PASS` |
| `TXN-009` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 614ms | `PASS` |
| `TXN-010` | TC-AUTH-001 | `POST` | `/api/auth/login` | `admin` | `200` | 597ms | `PASS` |
| `TXN-011` | TC-AUTH-002 | `POST` | `/api/auth/login` | `admin` | `401` | 284ms | `PASS` |
| `TXN-012` | TC-AUTH-003 | `POST` | `/api/auth/branch` | `admin` | `200` | 394ms | `PASS` |
| `TXN-013` | TC-AUTH-003 | `GET` | `/api/auth/me` | `admin` | `200` | 401ms | `PASS` |
| `TXN-014` | TC-AUTH-004 | `POST` | `/api/visits/1/consultation` | `cashier` | `403` | 136ms | `PASS` |

**Critical Gate Enforcement & Security Verifications:**
- **`TXN-011` - TC-AUTH-002: Invalid credentials rejection (401 Unauthorized)**
  - **Call:** `POST /api/auth/login` (Role: `admin`) → HTTP `401`
  - **Payload:** `{"username":"admin@samiha.local","password":"badpassword"}`
  - **Response:** `{"error":"Invalid credentials"}`
- **`TXN-014` - TC-AUTH-004: Role Permission Guard Enforcement (Cashier blocked from Doctor consultation)**
  - **Call:** `POST /api/visits/1/consultation` (Role: `cashier`) → HTTP `403`
  - **Payload:** `{"notes":"Hack"}`
  - **Response:** `{"error":"This action is restricted to: doctor"}`

### [Suite 2] Multi-Branch Architecture & Branch Stamping
*Tests in suite: 2 | Transactions logged: 3*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-015` | TC-BRN-001 | `POST` | `/api/branches` | `admin` | `201` | 528ms | `PASS` |
| `TXN-016` | TC-BRN-002 | `PATCH` | `/api/branches/41` | `admin` | `200` | 540ms | `PASS` |
| `TXN-017` | TC-BRN-002 | `POST` | `/api/auth/branch` | `admin` | `200` | 403ms | `PASS` |

**Critical Gate Enforcement & Security Verifications:**
- **`TXN-015` - TC-BRN-001: Create and Switch Branch Context**
  - **Call:** `POST /api/branches` (Role: `admin`) → HTTP `201`
  - **Payload:** `{"code":"TZE","name":"Automation Test Branch","address":"100 Automated Way, TN","isDefault":false}`
  - **Response:** `{"id":41,"code":"TZE","name":"Automation Test Branch","address":"100 Automated Way, TN","is_default":0,"active":1}`
  - **Database Verification:** Verified branch ID 41 inserted with code "TZE" in table branches

### [Suite 3] Patient Registration, UHID Minting & Records
*Tests in suite: 5 | Transactions logged: 6*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-018` | TC-PAT-001 | `POST` | `/api/patients` | `reception` | `201` | 611ms | `PASS` |
| `TXN-019` | TC-PAT-003 | `GET` | `/api/patients?q=9851571488` | `reception` | `200` | 335ms | `PASS` |
| `TXN-020` | TC-PAT-003 | `PATCH` | `/api/patients/42` | `reception` | `200` | 396ms | `PASS` |
| `TXN-021` | TC-PAT-004 | `GET` | `/api/patients/42` | `doctor` | `200` | 873ms | `PASS` |
| `TXN-022` | TC-PAT-005 | `POST` | `/api/patients/42/history` | `nurse` | `201` | 264ms | `PASS` |
| `TXN-023` | TC-PAT-005 | `POST` | `/api/patients/42/notes` | `reception` | `201` | 404ms | `PASS` |

**Critical Gate Enforcement & Security Verifications:**
- **`TXN-018` - TC-PAT-001: Register New Patient with Consents**
  - **Call:** `POST /api/patients` (Role: `reception`) → HTTP `201`
  - **Payload:** `{"firstName":"Fathima","lastName":"Beevi","phone":"9851571488","gender":"female","age":38,"bloodGroup":"O+","address":"44 Bazaar Street, Melapalayam","allergies":"None","consentTreatment":true,"consentPrivacy":true}`
  - **Response:** `{"id":42,"uhid":"SPD26000115","title":null,"first_name":"Fathima","last_name":"Beevi","dob":null,"age_years":38,"gender"...`
  - **Database Verification:** Verified UHID "SPD26000115" correctly minted and stored in table patients for ID 42

### [Suite 4] Front-Desk Enquiries Lifecycle
*Tests in suite: 3 | Transactions logged: 3*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-024` | TC-ENQ-001 | `POST` | `/api/enquiries` | `reception` | `201` | 552ms | `PASS` |
| `TXN-025` | TC-ENQ-002 | `PATCH` | `/api/enquiries/26` | `reception` | `200` | 419ms | `PASS` |
| `TXN-026` | TC-ENQ-003 | `GET` | `/api/enquiries/stats` | `reception` | `200` | 330ms | `PASS` |

### [Suite 5] Doctor Duty Chart & Appointments
*Tests in suite: 3 | Transactions logged: 4*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-027` | TC-APT-001 | `GET` | `/api/schedule` | `admin` | `200` | 1171ms | `PASS` |
| `TXN-028` | TC-APT-001 | `GET` | `/api/appointments/availability?doctorId=31` | `reception` | `200` | 3473ms | `PASS` |
| `TXN-029` | TC-APT-002 | `POST` | `/api/appointments` | `reception` | `201` | 1554ms | `PASS` |
| `TXN-030` | TC-APT-003 | `GET` | `/api/appointments/upcoming?serviceId=1` | `reception` | `200` | 552ms | `PASS` |

### [Suite 6] Token Queue Management & Public TV Kiosk
*Tests in suite: 4 | Transactions logged: 8*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-031` | TC-QUE-001 | `POST` | `/api/queue/rooms` | `admin` | `201` | 531ms | `PASS` |
| `TXN-032` | TC-QUE-001 | `POST` | `/api/queue/categories` | `admin` | `201` | 402ms | `PASS` |
| `TXN-033` | TC-QUE-001 | `POST` | `/api/queue/categories/45/room` | `admin` | `200` | 1220ms | `PASS` |
| `TXN-034` | TC-QUE-002 | `POST` | `/api/queue/tokens` | `reception` | `201` | 950ms | `PASS` |
| `TXN-035` | TC-QUE-003 | `POST` | `/api/queue/tokens/33/call` | `nurse` | `200` | 948ms | `PASS` |
| `TXN-036` | TC-QUE-003 | `POST` | `/api/queue/tokens/33/serving` | `nurse` | `200` | 341ms | `PASS` |
| `TXN-037` | TC-QUE-003 | `POST` | `/api/queue/tokens/33/done` | `nurse` | `200` | 571ms | `PASS` |
| `TXN-038` | TC-QUE-004 | `GET` | `/api/kiosk/queue` | `null` | `200` | 172ms | `PASS` |

**Critical Gate Enforcement & Security Verifications:**
- **`TXN-037` - TC-QUE-003: Token State Transitions (waiting → called → serving → done)**
  - **Call:** `POST /api/queue/tokens/33/done` (Role: `nurse`) → HTTP `200`
  - **Payload:** `{}`
  - **Response:** `{"id":33,"category_id":45,"issue_date":"2026-11-26","seq":1,"label":"55-001","patient_id":null,"visit_id":null,"doctor_i...`
  - **Database Verification:** Verified token ID 33 transitioned to status "done" with timestamps in table queue_tokens

### [Suite 7] OPD Visit Flow & Strict Fee Gate Enforcement
*Tests in suite: 5 | Transactions logged: 5*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-039` | TC-VIS-001 | `POST` | `/api/visits/arrive` | `reception` | `201` | 1565ms | `PASS` |
| `TXN-040` | TC-VIS-002 | `POST` | `/api/visits/32/check-in` | `reception` | `200` | 641ms | `PASS` |
| `TXN-041` | TC-VIS-003 | `POST` | `/api/visits/32/vitals` | `nurse` | `409` | 275ms | `PASS` |
| `TXN-042` | TC-VIS-004 | `POST` | `/api/visits/32/consultation-fee` | `cashier` | `201` | 2582ms | `PASS` |
| `TXN-043` | TC-VIS-005 | `POST` | `/api/visits/32/vitals` | `nurse` | `201` | 883ms | `PASS` |

**Critical Gate Enforcement & Security Verifications:**
- **`TXN-041` - TC-VIS-003: Strict Fee Gate: Vitals Attempted BEFORE Fee Settlement MUST FAIL (409 Conflict)**
  - **Call:** `POST /api/visits/32/vitals` (Role: `nurse`) → HTTP `409`
  - **Payload:** `{"bpSystolic":120,"bpDiastolic":80,"pulse":72,"tempC":37}`
  - **Response:** `{"error":"The consultation fee has not been collected yet. Send the patient to the cashier — the nurse station is after ...`
  - **Database Verification:** Gate Enforced: Vitals recording blocked (HTTP 409) because stage "consultation_fee_paid" is absent in visit_events
- **`TXN-042` - TC-VIS-004: Cashier Consultation Fee Collection & Clearance**
  - **Call:** `POST /api/visits/32/consultation-fee` (Role: `cashier`) → HTTP `201`
  - **Payload:** `{"amount":300,"mode":"cash","reference":"CASH-OP-CONSULT"}`
  - **Response:** `{"receiptNo":"RCP261100032","fee":150,"collected":150,"invoice":{"id":22,"invoice_no":"INV261100049","patient_id":42,"vi...`
  - **Database Verification:** Verified consultation_fee_paid event logged in table visit_events for visit 32
- **`TXN-043` - TC-VIS-005: Nurse Vitals Station Recording & BMI Calculation**
  - **Call:** `POST /api/visits/32/vitals` (Role: `nurse`) → HTTP `201`
  - **Payload:** `{"bpSystolic":120,"bpDiastolic":80,"pulse":74,"respRate":18,"tempC":36.8,"weightKg":68,"heightCm":168,"spo2":99,"notes":"Patient alert and oriented"}`
  - **Response:** `{"vitals":{"id":24,"visit_id":32,"admission_id":null,"patient_id":42,"height_cm":168,"weight_kg":68,"bmi":24.1,"temp_c":...`
  - **Database Verification:** Verified vitals persisted in table vitals and BMI automatically computed as 24.1 (68kg / 1.68m^2)

### [Suite 8] Doctor Clinical Consultation & Orders
*Tests in suite: 2 | Transactions logged: 2*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-044` | TC-DOC-001 | `POST` | `/api/visits/32/consultation` | `doctor` | `201` | 1059ms | `PASS` |
| `TXN-045` | TC-DOC-002 | `POST` | `/api/prescriptions` | `doctor` | `201` | 1200ms | `PASS` |

### [Suite 9] Lab Diagnostics Gate & Results Workflow
*Tests in suite: 5 | Transactions logged: 6*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-046` | TC-LAB-001 | `POST` | `/api/lab/orders` | `doctor` | `201` | 7206ms | `PASS` |
| `TXN-047` | TC-LAB-002 | `POST` | `/api/lab/orders/11/collect` | `lab` | `409` | 205ms | `PASS` |
| `TXN-048` | TC-LAB-003 | `POST` | `/api/billing/diagnostics/11/release` | `cashier` | `200` | 387ms | `PASS` |
| `TXN-049` | TC-LAB-004 | `POST` | `/api/lab/orders/11/collect` | `lab` | `200` | 669ms | `PASS` |
| `TXN-050` | TC-LAB-005 | `POST` | `/api/lab/orders/11/results` | `lab` | `200` | 5289ms | `PASS` |
| `TXN-051` | TC-LAB-005 | `POST` | `/api/lab/orders/11/verify` | `doctor` | `200` | 1188ms | `PASS` |

**Critical Gate Enforcement & Security Verifications:**
- **`TXN-047` - TC-LAB-002: Diagnostic Gate: Unpaid Test Sample Collection MUST FAIL (409 Conflict)**
  - **Call:** `POST /api/lab/orders/11/collect` (Role: `lab`) → HTTP `409`
  - **Payload:** `{"sampleType":"blood"}`
  - **Response:** `{"error":"LAB261100042 has not been paid for yet — the cashier releases it once the bill is settled."}`
  - **Database Verification:** Gate Enforced: Sample draw rejected (HTTP 409) because lab order released_at is NULL (bill unpaid)
- **`TXN-048` - TC-LAB-003: Cashier Releases Diagnostic Order**
  - **Call:** `POST /api/billing/diagnostics/11/release` (Role: `cashier`) → HTTP `200`
  - **Payload:** `{"reason":"Paid at desk counter"}`
  - **Response:** `{"id":11,"order_no":"LAB261100042","visit_id":32,"admission_id":null,"patient_id":42,"doctor_id":31,"priority":"routine"...`
  - **Database Verification:** Verified cashier settlement stamped released_at timestamp in table lab_orders for order 11
- **`TXN-051` - TC-LAB-005: Result Entry & Pathologist Verification**
  - **Call:** `POST /api/lab/orders/11/verify` (Role: `doctor`) → HTTP `200`
  - **Payload:** `{"notes":"Results verified by Duty Pathologist"}`
  - **Response:** `{"ok":true,"order":{"id":11,"order_no":"LAB261100042","visit_id":32,"admission_id":null,"patient_id":42,"doctor_id":31,"...`
  - **Database Verification:** Verified lab test values recorded and order status updated to "reported" in table lab_orders

### [Suite 10] Pharmacy Formulary & Stock Dispensing
*Tests in suite: 2 | Transactions logged: 2*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-052` | TC-PHM-001 | `GET` | `/api/pharmacy/drugs?limit=10` | `pharmacy` | `200` | 838ms | `PASS` |
| `TXN-053` | TC-PHM-002 | `POST` | `/api/pharmacy/counter-sale` | `pharmacy` | `201` | 1240ms | `PASS` |

### [Suite 11] Central Billing, Discounts & Cash Desk
*Tests in suite: 4 | Transactions logged: 6*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-054` | TC-BIL-001 | `POST` | `/api/billing/invoices` | `cashier` | `201` | 793ms | `PASS` |
| `TXN-055` | TC-BIL-001 | `POST` | `/api/billing/invoices/23/items` | `cashier` | `201` | 990ms | `PASS` |
| `TXN-056` | TC-BIL-001 | `POST` | `/api/billing/invoices/23/items` | `cashier` | `201` | 1171ms | `PASS` |
| `TXN-057` | TC-BIL-002 | `POST` | `/api/billing/invoices/23/bill-discount` | `cashier` | `200` | 967ms | `PASS` |
| `TXN-058` | TC-BIL-003 | `POST` | `/api/billing/invoices/23/payments` | `cashier` | `201` | 1451ms | `PASS` |
| `TXN-059` | TC-BIL-004 | `GET` | `/api/billing/daybook?date=2026-11-26` | `cashier` | `200` | 390ms | `PASS` |

### [Suite 12] IPD In-Patient Management & Bed Allocation
*Tests in suite: 4 | Transactions logged: 5*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-060` | TC-IPD-001 | `GET` | `/api/ipd/wards` | `ward` | `200` | 587ms | `PASS` |
| `TXN-061` | TC-IPD-002 | `POST` | `/api/ipd/admissions` | `ward` | `201` | 1572ms | `PASS` |
| `TXN-062` | TC-IPD-003 | `POST` | `/api/ipd/admissions/7/notes` | `doctor` | `201` | 335ms | `PASS` |
| `TXN-063` | TC-IPD-003 | `POST` | `/api/ipd/admissions/7/vitals` | `ward` | `201` | 345ms | `PASS` |
| `TXN-064` | TC-IPD-004 | `POST` | `/api/ipd/admissions/7/discharge` | `doctor` | `200` | 1572ms | `PASS` |

**Critical Gate Enforcement & Security Verifications:**
- **`TXN-061` - TC-IPD-002: IPD Patient Admission & Bed Lock**
  - **Call:** `POST /api/ipd/admissions` (Role: `ward`) → HTTP `201`
  - **Payload:** `{"patientId":42,"doctorId":31,"bedId":1,"reason":"Severe gastroenteritis requiring IV rehydration","provisionalDiagnosis":"Acute Gastroenteritis with moderate dehydration"}`
  - **Response:** `{"id":7,"ip_no":"IP26110008","patient_id":42,"visit_id":null,"doctor_id":31,"ward_id":1,"bed_id":1,"admission_type":"pla...`
  - **Database Verification:** Verified bed ID 1 locked with status "occupied" in table beds on patient admission
- **`TXN-064` - TC-IPD-004: In-Patient Discharge & Bed Release**
  - **Call:** `POST /api/ipd/admissions/7/discharge` (Role: `doctor`) → HTTP `200`
  - **Payload:** `{"dischargeSummary":"Recovered completely from gastroenteritis. Advised light diet.","force":true}`
  - **Response:** `{"admission":{"id":7,"ip_no":"IP26110008","patient_id":42,"visit_id":null,"doctor_id":31,"ward_id":1,"bed_id":1,"admissi...`
  - **Database Verification:** Verified bed ID 1 transitioned to "cleaning" for housekeeping upon patient discharge in table beds

### [Suite 13] Insurance / TPA Pre-Authorization & Claims
*Tests in suite: 3 | Transactions logged: 5*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-065` | TC-INS-001 | `POST` | `/api/insurance/policies` | `cashier` | `201` | 643ms | `PASS` |
| `TXN-066` | TC-INS-001 | `POST` | `/api/insurance/policies/5/verify` | `cashier` | `200` | 330ms | `PASS` |
| `TXN-067` | TC-INS-002 | `POST` | `/api/insurance/preauths` | `cashier` | `201` | 1633ms | `PASS` |
| `TXN-068` | TC-INS-003 | `POST` | `/api/insurance/preauths/5/submit` | `cashier` | `200` | 730ms | `PASS` |
| `TXN-069` | TC-INS-003 | `POST` | `/api/insurance/preauths/5/decision` | `cashier` | `200` | 1985ms | `PASS` |

### [Suite 14] Consumables Store Inventory & Stock Movements
*Tests in suite: 3 | Transactions logged: 5*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-070` | TC-CON-001 | `POST` | `/api/consumables` | `admin` | `201` | 601ms | `PASS` |
| `TXN-071` | TC-CON-002 | `POST` | `/api/consumables/357/movements` | `admin` | `201` | 477ms | `PASS` |
| `TXN-072` | TC-CON-002 | `GET` | `/api/consumables/357` | `admin` | `200` | 480ms | `PASS` |
| `TXN-073` | TC-CON-003 | `POST` | `/api/consumables/357/movements` | `admin` | `201` | 467ms | `PASS` |
| `TXN-074` | TC-CON-003 | `GET` | `/api/consumables/357` | `admin` | `200` | 267ms | `PASS` |

### [Suite 15] Clinic Expense Book & Settlement
*Tests in suite: 3 | Transactions logged: 4*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-075` | TC-EXP-001 | `GET` | `/api/expenses/categories` | `admin` | `200` | 272ms | `PASS` |
| `TXN-076` | TC-EXP-001 | `POST` | `/api/expenses/categories/1/items` | `admin` | `201` | 544ms | `PASS` |
| `TXN-077` | TC-EXP-002 | `POST` | `/api/expenses` | `admin` | `201` | 898ms | `PASS` |
| `TXN-078` | TC-EXP-003 | `POST` | `/api/expenses/11/payments` | `admin` | `200` | 996ms | `PASS` |

### [Suite 16] Fixed Asset Registry & Code Minting
*Tests in suite: 2 | Transactions logged: 2*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-079` | TC-AST-001 | `GET` | `/api/assets` | `admin` | `200` | 342ms | `PASS` |
| `TXN-080` | TC-AST-002 | `POST` | `/api/assets/13/code` | `admin` | `201` | 992ms | `PASS` |

### [Suite 17] WhatsApp Bot & Digital Bill Share Verification
*Tests in suite: 2 | Transactions logged: 2*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-081` | TC-WAP-001 | `POST` | `/api/whatsapp/simulate` | `admin` | `200` | 1002ms | `PASS` |
| `TXN-082` | TC-WAP-002 | `POST` | `/api/billing/invoices/23/share-link` | `cashier` | `200` | 796ms | `PASS` |

### [Suite 18] Health Check & Executive Audit Trail
*Tests in suite: 3 | Transactions logged: 2*

| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |
|---|---|:---:|---|:---:|:---:|:---:|:---:|
| `TXN-083` | TC-SYS-001 | `GET` | `/api/health` | `admin` | `200` | 199ms | `PASS` |
| `TXN-084` | TC-SYS-002 | `GET` | `/api/owner/overview` | `owner` | `200` | 2175ms | `PASS` |

**Critical Gate Enforcement & Security Verifications:**
- **`TXN-084` - TC-SYS-002: Owner Commercial Dashboard Access**
  - **Call:** `GET /api/owner/overview` (Role: `owner`) → HTTP `200`
  - **Response:** `{"from":"2025-11-27","to":"2026-11-26","by":"month","points":[{"at":"2026-11-01","billed":500,"counter":4,"otherIncome":...`
  - **Database Verification:** Verified MySQL table audit_logs actively recording clinic events (recent actor ID: system, entity: record)

---

## 3. Complete Transaction Index

<details>
<summary><b>Click to expand all transaction records (84 transactions)</b></summary>

#### [TXN-001] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 917ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "admin@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "989bfbe1bfd03bab8a3164f770d5d52c99b5005b5aa108923189c50acb80055a",
  "expiresAt": "2026-11-27T00:55:50.808Z",
  "user": {
    "id": 1,
    "name": "System Administrator",
    "role": "admin",
    "staffCode": "ADMIN01",
    "email": "admin@samiha.local",
    "departmentId": null
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-002] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 602ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "owner@samiha.local",
  "password": "Samiha#2026"
}
```
- **Response Body:**
```json
{
  "token": "010a8024cd20abb32a02cb20bee4f433d22a51b94e4f87b2adec9723c8c7a3b7",
  "expiresAt": "2026-11-27T00:55:51.428Z",
  "user": {
    "id": 18,
    "name": "A.B Mohamed Abdul Kasim",
    "role": "owner",
    "staffCode": "EMP0003",
    "email": "owner@samiha.local",
    "departmentId": null
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-003] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 591ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "reception@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "b95c064b6a7b71a2a3c7496aa373917d9cee12d154ed55398cb6d2dba17b8a46",
  "expiresAt": "2026-11-27T00:55:52.023Z",
  "user": {
    "id": 2,
    "name": "Fathima Reception",
    "role": "reception",
    "staffCode": "REC01",
    "email": "reception@samiha.local",
    "departmentId": null
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-004] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 614ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "counselor@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "8b9f540db0859c5294ced715f8db81bf56ab3cbc6627fef32157ef5d18bcebf9",
  "expiresAt": "2026-11-27T00:55:52.636Z",
  "user": {
    "id": 3,
    "name": "Anita Counselor",
    "role": "counselor",
    "staffCode": "CNS01",
    "email": "counselor@samiha.local",
    "departmentId": null
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-005] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 616ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "nurse@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "d882f1bc24fb974cb184be778a2264fc44d5233d5a47c0f318b9e05695f58e53",
  "expiresAt": "2026-11-27T00:55:53.251Z",
  "user": {
    "id": 4,
    "name": "Sister Mary (M.A.)",
    "role": "nurse",
    "staffCode": "NUR01",
    "email": "nurse@samiha.local",
    "departmentId": null
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-006] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 610ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "mangayarkarasi@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "d3da4b161345d109e0b3cbc549adedd689fbf2be41041bad859da0fd32e833a8",
  "expiresAt": "2026-11-27T00:55:53.865Z",
  "user": {
    "id": 31,
    "name": "Dr. S Mangayar Karasi",
    "role": "doctor",
    "staffCode": "DOC01",
    "email": "mangayarkarasi@samiha.local",
    "departmentId": 20
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-007] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 568ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "lab@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "ba059fba235be4cecba33af75151aec8c90124c244024de6314c41ebc2097b60",
  "expiresAt": "2026-11-27T00:55:54.415Z",
  "user": {
    "id": 5,
    "name": "Ravi Lab Technician",
    "role": "lab",
    "staffCode": "LAB01",
    "email": "lab@samiha.local",
    "departmentId": 12
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-008] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 591ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "pharmacy@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "fab75e04146017506c090d30a5cfef84c7dff93a64763119fa0666ab9ba9776b",
  "expiresAt": "2026-11-27T00:55:55.022Z",
  "user": {
    "id": 6,
    "name": "Suresh Pharmacist",
    "role": "pharmacy",
    "staffCode": "PHR01",
    "email": "pharmacy@samiha.local",
    "departmentId": 13
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-009] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 614ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "cashier@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "a9f0babcb9da544c1fe6f2c7fb3708eb7dd788f5ba6d47b792490364429b2ae4",
  "expiresAt": "2026-11-27T00:55:55.628Z",
  "user": {
    "id": 7,
    "name": "Kavitha Cashier",
    "role": "cashier",
    "staffCode": "CSH01",
    "email": "cashier@samiha.local",
    "departmentId": null
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-010] POST /api/auth/login (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-001: Staff Login across 9 distinct roles
- **Actor Role:** `admin` | **Latency:** 597ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "ward@samiha.local",
  "password": "samiha@123"
}
```
- **Response Body:**
```json
{
  "token": "28423cf5fde76cac81bec8447adea7d11d8d1ddeaf30c9fbe499a5a9b48a2954",
  "expiresAt": "2026-11-27T00:55:56.235Z",
  "user": {
    "id": 8,
    "name": "Ward Sister Leela",
    "role": "ward",
    "staffCode": "WRD01",
    "email": "ward@samiha.local",
    "departmentId": 14
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-011] POST /api/auth/login (HTTP 401)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-002: Invalid credentials rejection (401 Unauthorized)
- **Actor Role:** `admin` | **Latency:** 284ms | **Result:** PASS
- **Request Payload:**
```json
{
  "username": "admin@samiha.local",
  "password": "badpassword"
}
```
- **Response Body:**
```json
{
  "error": "Invalid credentials"
}
```

#### [TXN-012] POST /api/auth/branch (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-003: Session Identity & Current Branch Context
- **Actor Role:** `admin` | **Latency:** 394ms | **Result:** PASS
- **Request Payload:**
```json
{
  "branchId": 1
}
```
- **Response Body:**
```json
{
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  }
}
```

#### [TXN-013] GET /api/auth/me (HTTP 200)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-003: Session Identity & Current Branch Context
- **Actor Role:** `admin` | **Latency:** 401ms | **Result:** PASS
- **Response Body:**
```json
{
  "user": {
    "id": 1,
    "name": "System Administrator",
    "role": "admin",
    "staffCode": "ADMIN01",
    "email": "admin@samiha.local",
    "departmentId": null,
    "departmentName": null
  },
  "clinic": {
    "name": "SAMIHA POLYCLINIC & DIAGNOSTICS",
    "address": "Nethaji Road, Melapalayam – 627 005",
    "phone": "+91 72007 50420",
    "email": "care@samihapolyclinic.com",
    "gstin": "",
    "whatsappNumber": "+91 72007 50420",
    "currency": "INR",
    "currencySymbol": "₹",
    "code": "SPC",
    "state": "Tamil Nadu",
    "stateCode": "33",
    "upiId": "",
    "upiName": "SAMIHA POLYCLINIC & DIAGNOSTICS"
  },
  "whatsappProvider": "meta",
  "hiddenScreens": [],
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  },
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    }
  ],
  "needsBranch": false
}
```

#### [TXN-014] POST /api/visits/1/consultation (HTTP 403)
- **Module:** Authentication, RBAC & Session Management
- **Test Case:** TC-AUTH-004: Role Permission Guard Enforcement (Cashier blocked from Doctor consultation)
- **Actor Role:** `cashier` | **Latency:** 136ms | **Result:** PASS
- **Request Payload:**
```json
{
  "notes": "Hack"
}
```
- **Response Body:**
```json
{
  "error": "This action is restricted to: doctor"
}
```

#### [TXN-015] POST /api/branches (HTTP 201)
- **Module:** Multi-Branch Architecture & Branch Stamping
- **Test Case:** TC-BRN-001: Create and Switch Branch Context
- **Actor Role:** `admin` | **Latency:** 528ms | **Result:** PASS
- **Request Payload:**
```json
{
  "code": "TZE",
  "name": "Automation Test Branch",
  "address": "100 Automated Way, TN",
  "isDefault": false
}
```
- **Response Body:**
```json
{
  "id": 41,
  "code": "TZE",
  "name": "Automation Test Branch",
  "address": "100 Automated Way, TN",
  "is_default": 0,
  "active": 1
}
```
- **Database Verification:** Verified branch ID 41 inserted with code "TZE" in table branches

#### [TXN-016] PATCH /api/branches/41 (HTTP 200)
- **Module:** Multi-Branch Architecture & Branch Stamping
- **Test Case:** TC-BRN-002: Update branch details & revert active session
- **Actor Role:** `admin` | **Latency:** 540ms | **Result:** PASS
- **Request Payload:**
```json
{
  "name": "Automation Test Branch Updated"
}
```
- **Response Body:**
```json
{
  "id": 41,
  "code": "TZE",
  "name": "Automation Test Branch Updated",
  "address": "100 Automated Way, TN",
  "is_default": 0,
  "active": 1
}
```

#### [TXN-017] POST /api/auth/branch (HTTP 200)
- **Module:** Multi-Branch Architecture & Branch Stamping
- **Test Case:** TC-BRN-002: Update branch details & revert active session
- **Actor Role:** `admin` | **Latency:** 403ms | **Result:** PASS
- **Request Payload:**
```json
{
  "branchId": 1
}
```
- **Response Body:**
```json
{
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1
  }
}
```

#### [TXN-018] POST /api/patients (HTTP 201)
- **Module:** Patient Registration, UHID Minting & Records
- **Test Case:** TC-PAT-001: Register New Patient with Consents
- **Actor Role:** `reception` | **Latency:** 611ms | **Result:** PASS
- **Request Payload:**
```json
{
  "firstName": "Fathima",
  "lastName": "Beevi",
  "phone": "9851571488",
  "gender": "female",
  "age": 38,
  "bloodGroup": "O+",
  "address": "44 Bazaar Street, Melapalayam",
  "allergies": "None",
  "consentTreatment": true,
  "consentPrivacy": true
}
```
- **Response Body:**
```json
{
  "id": 42,
  "uhid": "SPD26000115",
  "title": null,
  "first_name": "Fathima",
  "last_name": "Beevi",
  "dob": null,
  "age_years": 38,
  "gender": "female",
  "phone": "919851571488",
  "whatsapp": "919851571488",
  "email": null,
  "address": "44 Bazaar Street, Melapalayam",
  "city": null,
  "state": null,
  "pincode": null,
  "blood_group": "O+",
  "marital_status": null,
  "occupation": null,
  "emergency_name": null,
  "emergency_phone": null,
  "emergency_relation": null,
  "id_type": null,
  "id_number": null,
  "sex_at_birth": null,
  "billing_address": "44 Bazaar Street, Melapalayam",
  "smoking_status": null,
  "alcohol_use": null,
  "current_medications": null,
  "immunisations": null,
  "presenting_complaint": null,
  "consent_treatment": 1,
  "consent_privacy": 1,
  "consent_contact": 0,
  "consent_signed_at": "2026-11-26 12:55:59",
  "consent_signed_by": "Fathima",
  "consent_taken_by": 2,
  "is_uninsured": 1,
  "insurance_provider": null,
  "insurance_policy_no": null,
  "insurance_valid_till": null,
  "sliding_scale_band": null,
  "assistance_program_id": null,
  "allergies": "None",
  "chronic_conditions": null,
  "last_screening_date": null,
  "pharmacy_name": null,
  "pharmacy_phone": null,
  "pharmacy_address": null,
  "notes": null,
  "active": 1,
  "stage": "registered",
  "enquiry_at": null,
  "registered_at": null,
  "created_by": 2,
  "relationship_to_primary": null,
  "aadhaar_number": null,
  "branch_id": 1,
  "guardian_name": null,
  "guardian_relation": null,
  "baselineVitalsRecorded": false
}
```
- **Database Verification:** Verified UHID "SPD26000115" correctly minted and stored in table patients for ID 42

#### [TXN-019] GET /api/patients?q=9851571488 (HTTP 200)
- **Module:** Patient Registration, UHID Minting & Records
- **Test Case:** TC-PAT-003: Patient Profile Search & Demographics Update
- **Actor Role:** `reception` | **Latency:** 335ms | **Result:** PASS
- **Response Body:**
```json
{
  "rows": [
    {
      "id": 42,
      "uhid": "SPD26000115",
      "title": null,
      "first_name": "Fathima",
      "last_name": "Beevi",
      "gender": "female",
      "age_years": 38,
      "dob": null,
      "phone": "919851571488",
      "whatsapp": "919851571488",
      "city": null,
      "blood_group": "O+",
      "is_uninsured": 1,
      "sliding_scale_band": null,
      "allergies": "None",
      "stage": "registered",
      "enquiry_at": null,
      "registered_at": null,
      "visit_count": 0,
      "enquiry_ref": null,
      "enquiry_source": null
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 25,
  "counts": {
    "enquiry": 1,
    "registered": 1
  }
}
```

#### [TXN-020] PATCH /api/patients/42 (HTTP 200)
- **Module:** Patient Registration, UHID Minting & Records
- **Test Case:** TC-PAT-003: Patient Profile Search & Demographics Update
- **Actor Role:** `reception` | **Latency:** 396ms | **Result:** PASS
- **Request Payload:**
```json
{
  "allergies": "Mild dust allergy"
}
```
- **Response Body:**
```json
{
  "id": 42,
  "uhid": "SPD26000115",
  "title": null,
  "first_name": "Fathima",
  "last_name": "Beevi",
  "dob": null,
  "age_years": 38,
  "gender": "female",
  "phone": "919851571488",
  "whatsapp": "919851571488",
  "email": null,
  "address": "44 Bazaar Street, Melapalayam",
  "city": null,
  "state": null,
  "pincode": null,
  "blood_group": "O+",
  "marital_status": null,
  "occupation": null,
  "emergency_name": null,
  "emergency_phone": null,
  "emergency_relation": null,
  "id_type": null,
  "id_number": null,
  "sex_at_birth": null,
  "billing_address": "44 Bazaar Street, Melapalayam",
  "smoking_status": null,
  "alcohol_use": null,
  "current_medications": null,
  "immunisations": null,
  "presenting_complaint": null,
  "consent_treatment": 1,
  "consent_privacy": 1,
  "consent_contact": 0,
  "consent_signed_at": "2026-11-26 12:55:59",
  "consent_signed_by": "Fathima",
  "consent_taken_by": 2,
  "is_uninsured": 1,
  "insurance_provider": null,
  "insurance_policy_no": null,
  "insurance_valid_till": null,
  "sliding_scale_band": null,
  "assistance_program_id": null,
  "allergies": "Mild dust allergy",
  "chronic_conditions": null,
  "last_screening_date": null,
  "pharmacy_name": null,
  "pharmacy_phone": null,
  "pharmacy_address": null,
  "notes": null,
  "active": 1,
  "stage": "registered",
  "enquiry_at": null,
  "registered_at": null,
  "created_by": 2,
  "relationship_to_primary": null,
  "aadhaar_number": null,
  "branch_id": 1,
  "guardian_name": null,
  "guardian_relation": null
}
```

#### [TXN-021] GET /api/patients/42 (HTTP 200)
- **Module:** Patient Registration, UHID Minting & Records
- **Test Case:** TC-PAT-004: Patient 360-Degree Chart & History (GET /api/patients/:id)
- **Actor Role:** `doctor` | **Latency:** 873ms | **Result:** PASS
- **Response Body:**
```json
{
  "id": 42,
  "uhid": "SPD26000115",
  "title": null,
  "first_name": "Fathima",
  "last_name": "Beevi",
  "dob": null,
  "age_years": 38,
  "gender": "female",
  "phone": "919851571488",
  "whatsapp": "919851571488",
  "email": null,
  "address": "44 Bazaar Street, Melapalayam",
  "city": null,
  "state": null,
  "pincode": null,
  "blood_group": "O+",
  "marital_status": null,
  "occupation": null,
  "emergency_name": null,
  "emergency_phone": null,
  "emergency_relation": null,
  "id_type": null,
  "id_number": null,
  "sex_at_birth": null,
  "billing_address": "44 Bazaar Street, Melapalayam",
  "smoking_status": null,
  "alcohol_use": null,
  "current_medications": null,
  "immunisations": null,
  "presenting_complaint": null,
  "consent_treatment": 1,
  "consent_privacy": 1,
  "consent_contact": 0,
  "consent_signed_at": "2026-11-26 12:55:59",
  "consent_signed_by": "Fathima",
  "consent_taken_by": 2,
  "is_uninsured": 1,
  "insurance_provider": null,
  "insurance_policy_no": null,
  "insurance_valid_till": null,
  "sliding_scale_band": null,
  "assistance_program_id": null,
  "allergies": "Mild dust allergy",
  "chronic_conditions": null,
  "last_screening_date": null,
  "pharmacy_name": null,
  "pharmacy_phone": null,
  "pharmacy_address": null,
  "notes": [],
  "active": 1,
  "stage": "registered",
  "enquiry_at": null,
  "registered_at": null,
  "created_by": 2,
  "relationship_to_primary": null,
  "aadhaar_number": null,
  "branch_id": 1,
  "guardian_name": null,
  "guardian_relation": null,
  "name": "Fathima Beevi",
  "history": [
    {
      "id": 12,
      "patient_id": 42,
      "kind": "allergy",
      "detail": "None",
      "since": null,
      "recorded_by": 2,
      "recorded_at": null
    }
  ],
  "visits": [],
  "appointments": [],
  "admissions": [],
  "vitals": [],
  "consultations": [],
  "prescriptions": [],
  "labOrders": [],
  "labTrends": [],
  "screenings": [],
  "invoices": null,
  "outstanding": null
}
```

#### [TXN-022] POST /api/patients/42/history (HTTP 201)
- **Module:** Patient Registration, UHID Minting & Records
- **Test Case:** TC-PAT-005: Clinical Notes & Medical Intake History
- **Actor Role:** `nurse` | **Latency:** 264ms | **Result:** PASS
- **Request Payload:**
```json
{
  "kind": "past_illness",
  "detail": "Diagnosed with mild hypertension 3 years ago",
  "since": "2023"
}
```
- **Response Body:**
```json
{
  "id": 13,
  "patient_id": 42,
  "kind": "past_illness",
  "detail": "Diagnosed with mild hypertension 3 years ago",
  "since": "2023",
  "recorded_by": 4,
  "recorded_at": null
}
```

#### [TXN-023] POST /api/patients/42/notes (HTTP 201)
- **Module:** Patient Registration, UHID Minting & Records
- **Test Case:** TC-PAT-005: Clinical Notes & Medical Intake History
- **Actor Role:** `reception` | **Latency:** 404ms | **Result:** PASS
- **Request Payload:**
```json
{
  "note": "Patient accompanied by family member. Advised hydration and regular checkups."
}
```
- **Response Body:**
```json
{
  "id": 5,
  "patient_id": 42,
  "visit_id": null,
  "appointment_id": null,
  "note": "Patient accompanied by family member. Advised hydration and regular checkups.",
  "created_by": 2,
  "created_at": null,
  "by_name": "Fathima Reception"
}
```

#### [TXN-024] POST /api/enquiries (HTTP 201)
- **Module:** Front-Desk Enquiries Lifecycle
- **Test Case:** TC-ENQ-001: Create Walk-in / Phone Enquiry
- **Actor Role:** `reception` | **Latency:** 552ms | **Result:** PASS
- **Request Payload:**
```json
{
  "name": "Syed Ibrahim",
  "phone": "9840112345",
  "source": "walk_in",
  "subject": "General Physician Consultation",
  "notes": "Enquiring about physician availability today afternoon",
  "departmentId": 1
}
```
- **Response Body:**
```json
{
  "id": 26,
  "ref_no": "ENQ26110041",
  "source": "walk_in",
  "name": "Syed Ibrahim",
  "phone": "919840112345",
  "patient_id": 38,
  "department_id": 1,
  "doctor_id": null,
  "subject": "General Physician Consultation",
  "notes": "Enquiring about physician availability today afternoon",
  "status": "new",
  "assigned_to": 2,
  "follow_up_at": null,
  "appointment_id": null,
  "created_by": 2,
  "created_at": "2026-11-26 12:56:01",
  "closed_at": null,
  "branch_id": 1,
  "patient": {
    "id": 38,
    "uhid": "SPD26000111",
    "title": null,
    "first_name": "Syed",
    "last_name": "Ibrahim",
    "dob": null,
    "age_years": null,
    "gender": null,
    "phone": "919840112345",
    "whatsapp": "919840112345",
    "email": null,
    "address": null,
    "city": null,
    "state": null,
    "pincode": null,
    "blood_group": null,
    "marital_status": null,
    "occupation": null,
    "emergency_name": null,
    "emergency_phone": null,
    "emergency_relation": null,
    "id_type": null,
    "id_number": null,
    "sex_at_birth": null,
    "billing_address": null,
    "smoking_status": null,
    "alcohol_use": null,
    "current_medications": null,
    "immunisations": null,
    "presenting_complaint": null,
    "consent_treatment": 0,
    "consent_privacy": 0,
    "consent_contact": 0,
    "consent_signed_at": null,
    "consent_signed_by": null,
    "consent_taken_by": null,
    "is_uninsured": 0,
    "insurance_provider": null,
    "insurance_policy_no": null,
    "insurance_valid_till": null,
    "sliding_scale_band": null,
    "assistance_program_id": null,
    "allergies": null,
    "chronic_conditions": null,
    "last_screening_date": null,
    "pharmacy_name": null,
    "pharmacy_phone": null,
    "pharmacy_address": null,
    "notes": null,
    "active": 1,
    "stage": "enquiry",
    "enquiry_at": "2026-11-26 12:48:36",
    "registered_at": null,
    "created_by": 2,
    "relationship_to_primary": null,
    "aadhaar_number": null,
    "branch_id": 1,
    "guardian_name": null,
    "guardian_relation": null
  },
  "patientStage": "enquiry"
}
```

#### [TXN-025] PATCH /api/enquiries/26 (HTTP 200)
- **Module:** Front-Desk Enquiries Lifecycle
- **Test Case:** TC-ENQ-002: Enquiry Status Transition and Follow-Up
- **Actor Role:** `reception` | **Latency:** 419ms | **Result:** PASS
- **Request Payload:**
```json
{
  "status": "contacted",
  "notes": "Followed up via phone, patient will arrive tomorrow morning"
}
```
- **Response Body:**
```json
{
  "id": 26,
  "ref_no": "ENQ26110041",
  "source": "walk_in",
  "name": "Syed Ibrahim",
  "phone": "919840112345",
  "patient_id": 38,
  "department_id": 1,
  "doctor_id": null,
  "subject": "General Physician Consultation",
  "notes": "Followed up via phone, patient will arrive tomorrow morning",
  "status": "contacted",
  "assigned_to": 2,
  "follow_up_at": null,
  "appointment_id": null,
  "created_by": 2,
  "created_at": "2026-11-26 12:56:01",
  "closed_at": null,
  "branch_id": 1
}
```

#### [TXN-026] GET /api/enquiries/stats (HTTP 200)
- **Module:** Front-Desk Enquiries Lifecycle
- **Test Case:** TC-ENQ-003: Enquiry Statistics & Follow-Up Tracking
- **Actor Role:** `reception` | **Latency:** 330ms | **Result:** PASS
- **Response Body:**
```json
{
  "byStatus": [
    {
      "status": "contacted",
      "c": 1
    }
  ],
  "bySource": [
    {
      "source": "walk_in",
      "c": 1
    }
  ],
  "dueFollowUps": 0
}
```

#### [TXN-027] GET /api/schedule (HTTP 200)
- **Module:** Doctor Duty Chart & Appointments
- **Test Case:** TC-APT-001: Doctor Duty Schedule Read & Availability Query
- **Actor Role:** `admin` | **Latency:** 1171ms | **Result:** PASS
- **Response Body:**
```json
{
  "days": [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday"
  ],
  "short": [
    "Sun",
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
    "Sat"
  ],
  "dayStart": "07:00",
  "dayEnd": "22:00",
  "doctors": [
    {
      "id": 31,
      "name": "Dr. S Mangayar Karasi",
      "department_id": 20,
      "op_room_id": 1,
      "department_name": "Urology",
      "queue_category_id": 4,
      "category_code": "04",
      "category_name": "Urology",
      "room_name": "OP-1",
      "room_floor": "Ground Floor",
      "floor_order": 1,
      "qualification": "M.S., M.Ch.",
      "specialization": "Urology",
      "slot_minutes": 15,
      "days": [
        [],
        [
          {
            "id": 502,
            "weekday": 1,
            "start_time": "14:00",
            "end_time": "16:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 1,
            "note": "Routine afternoon OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 503,
            "weekday": 2,
            "start_time": "14:00",
            "end_time": "16:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 1,
            "note": "Routine afternoon OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 504,
            "weekday": 3,
            "start_time": "14:00",
            "end_time": "16:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 1,
            "note": "Routine afternoon OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 505,
            "weekday": 4,
            "start_time": "14:00",
            "end_time": "16:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 1,
            "note": "Routine afternoon OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 506,
            "weekday": 5,
            "start_time": "14:00",
            "end_time": "16:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 1,
            "note": "Routine afternoon OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 507,
            "weekday": 6,
            "start_time": "14:00",
            "end_time": "16:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 1,
            "note": "Routine afternoon OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ]
      ],
      "room": {
        "name": "OP-1",
        "floor": "Ground Floor"
      },
      "hours": 6
    },
    {
      "id": 32,
      "name": "Dr. S. Dominic M.B.B.S",
      "department_id": 2,
      "op_room_id": 1,
      "department_name": "Internal Medicine",
      "queue_category_id": 5,
      "category_code": "05",
      "category_name": "General / Internal Medicine",
      "room_name": "OP-1",
      "room_floor": "Ground Floor",
      "floor_order": 1,
      "qualification": "M.B.B.S",
      "specialization": "General / Internal Medicine",
      "slot_minutes": 15,
      "days": [
        [],
        [
          {
            "id": 508,
            "weekday": 1,
            "start_time": "17:00",
            "end_time": "22:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 1,
            "note": "Evening General OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 509,
            "weekday": 2,
            "start_time": "17:00",
            "end_time": "22:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 1,
            "note": "Evening General OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 510,
            "weekday": 3,
            "start_time": "17:00",
            "end_time": "22:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 1,
            "note": "Evening General OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 511,
            "weekday": 4,
            "start_time": "17:00",
            "end_time": "22:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 1,
            "note": "Evening General OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 512,
            "weekday": 5,
            "start_time": "17:00",
            "end_time": "22:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 1,
            "note": "Evening General OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 513,
            "weekday": 6,
            "start_time": "17:00",
            "end_time": "22:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 1,
            "note": "Evening General OPD",
            "room_name": "OP-1",
            "room_floor": "Ground Floor"
          }
        ]
      ],
      "room": {
        "name": "OP-1",
        "floor": "Ground Floor"
      },
      "hours": 6
    },
    {
      "id": 33,
      "name": "Dr. S. Sivanupandian",
      "department_id": 11,
      "op_room_id": 2,
      "department_name": "General Surgeon",
      "queue_category_id": 6,
      "category_code": "06",
      "category_name": "General Surgery",
      "room_name": "OP-2",
      "room_floor": "Ground Floor",
      "floor_order": 1,
      "qualification": "MS (Gen. Surgeon)",
      "specialization": "General Surgery",
      "slot_minutes": 15,
      "days": [
        [],
        [],
        [
          {
            "id": 514,
            "weekday": 2,
            "start_time": "14:00",
            "end_time": "16:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 2,
            "note": "Surgical OPD",
            "room_name": "OP-2",
            "room_floor": "Ground Floor"
          }
        ],
        [],
        [],
        [
          {
            "id": 515,
            "weekday": 5,
            "start_time": "14:00",
            "end_time": "16:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 2,
            "note": "Surgical OPD",
            "room_name": "OP-2",
            "room_floor": "Ground Floor"
          }
        ],
        []
      ],
      "room": {
        "name": "OP-2",
        "floor": "Ground Floor"
      },
      "hours": 2
    },
    {
      "id": 34,
      "name": "Dr.M.S.K. Nayagi, M.B.B.S., M.S.(OG)",
      "department_id": 4,
      "op_room_id": 2,
      "department_name": "Gynecology",
      "queue_category_id": 7,
      "category_code": "07",
      "category_name": "Obstetrics & Gynaecology",
      "room_name": "OP-2",
      "room_floor": "Ground Floor",
      "floor_order": 1,
      "qualification": "M.B.B.S., M.S.(OG)",
      "specialization": "Obstetrics & Gynaecology",
      "slot_minutes": 15,
      "days": [
        [],
        [
          {
            "id": 516,
            "weekday": 1,
            "start_time": "19:00",
            "end_time": "21:30",
            "slot_minutes": 15,
            "max_tokens": 10,
            "op_room_id": 2,
            "note": "OBG Evening Clinic",
            "room_name": "OP-2",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 517,
            "weekday": 2,
            "start_time": "19:00",
            "end_time": "21:30",
            "slot_minutes": 15,
            "max_tokens": 10,
            "op_room_id": 2,
            "note": "OBG Evening Clinic",
            "room_name": "OP-2",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 518,
            "weekday": 3,
            "start_time": "19:00",
            "end_time": "21:30",
            "slot_minutes": 15,
            "max_tokens": 10,
            "op_room_id": 2,
            "note": "OBG Evening Clinic",
            "room_name": "OP-2",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 521,
            "weekday": 4,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 2,
            "note": "OBG Thursday Clinic",
            "room_name": "OP-2",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 519,
            "weekday": 5,
            "start_time": "19:00",
            "end_time": "21:30",
            "slot_minutes": 15,
            "max_tokens": 10,
            "op_room_id": 2,
            "note": "OBG Evening Clinic",
            "room_name": "OP-2",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 520,
            "weekday": 6,
            "start_time": "19:00",
            "end_time": "21:30",
            "slot_minutes": 15,
            "max_tokens": 10,
            "op_room_id": 2,
            "note": "OBG Evening Clinic",
            "room_name": "OP-2",
            "room_floor": "Ground Floor"
          }
        ]
      ],
      "room": {
        "name": "OP-2",
        "floor": "Ground Floor"
      },
      "hours": 6
    },
    {
      "id": 36,
      "name": "Dr. Pradeepa B.D.S",
      "department_id": 6,
      "op_room_id": 3,
      "department_name": "Dentist",
      "queue_category_id": 10,
      "category_code": "10",
      "category_name": "Dental Care",
      "room_name": "OP-3",
      "room_floor": "First Floor",
      "floor_order": 2,
      "qualification": "B.D.S",
      "specialization": "Dental Care",
      "slot_minutes": 30,
      "days": [
        [],
        [],
        [],
        [],
        [],
        [],
        []
      ],
      "room": {
        "name": "OP-3",
        "floor": "First Floor"
      },
      "hours": 0
    },
    {
      "id": 37,
      "name": "Dr.SENTHIL KUMARAN M.D (Pediatrics)",
      "department_id": 3,
      "op_room_id": 3,
      "department_name": "Pediatrics",
      "queue_category_id": 8,
      "category_code": "08",
      "category_name": "Paediatrics",
      "room_name": "OP-3",
      "room_floor": "First Floor",
      "floor_order": 2,
      "qualification": "M.D (Pediatrics)",
      "specialization": "Paediatrics",
      "slot_minutes": 15,
      "days": [
        [],
        [
          {
            "id": 528,
            "weekday": 1,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 3,
            "note": "Pediatric Evening OPD",
            "room_name": "OP-3",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 529,
            "weekday": 2,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 3,
            "note": "Pediatric Evening OPD",
            "room_name": "OP-3",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 530,
            "weekday": 3,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 3,
            "note": "Pediatric Evening OPD",
            "room_name": "OP-3",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 531,
            "weekday": 4,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 3,
            "note": "Pediatric Evening OPD",
            "room_name": "OP-3",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 532,
            "weekday": 5,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 3,
            "note": "Pediatric Evening OPD",
            "room_name": "OP-3",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 533,
            "weekday": 6,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 3,
            "note": "Pediatric Evening OPD",
            "room_name": "OP-3",
            "room_floor": "First Floor"
          }
        ]
      ],
      "room": {
        "name": "OP-3",
        "floor": "First Floor"
      },
      "hours": 6
    },
    {
      "id": 38,
      "name": "Dr. A. Thomas Edwin Raj",
      "department_id": 10,
      "op_room_id": 4,
      "department_name": "Neurology",
      "queue_category_id": 1,
      "category_code": "01",
      "category_name": "Neurology",
      "room_name": "OP-4",
      "room_floor": "First Floor",
      "floor_order": 2,
      "qualification": "MD., DM.",
      "specialization": "Neurology",
      "slot_minutes": 15,
      "days": [
        [],
        [],
        [],
        [
          {
            "id": 534,
            "weekday": 3,
            "start_time": "19:00",
            "end_time": "20:30",
            "slot_minutes": 15,
            "max_tokens": 6,
            "op_room_id": 4,
            "note": "Neurology Specialist Clinic",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [],
        [],
        []
      ],
      "room": {
        "name": "OP-4",
        "floor": "First Floor"
      },
      "hours": 1
    },
    {
      "id": 35,
      "name": "Dr. Balamurugan",
      "department_id": 8,
      "op_room_id": 4,
      "department_name": "Orthopedics",
      "queue_category_id": 9,
      "category_code": "09",
      "category_name": "Orthopaedics",
      "room_name": "OP-4",
      "room_floor": "First Floor",
      "floor_order": 2,
      "qualification": "MBBS, MS (Ortho)",
      "specialization": "Orthopaedics",
      "slot_minutes": 15,
      "days": [
        [],
        [
          {
            "id": 522,
            "weekday": 1,
            "start_time": "19:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 4,
            "op_room_id": 4,
            "note": "Orthopaedic Evening OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 523,
            "weekday": 2,
            "start_time": "19:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 4,
            "op_room_id": 4,
            "note": "Orthopaedic Evening OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 555,
            "weekday": 3,
            "start_time": "17:00",
            "end_time": "19:00",
            "slot_minutes": 15,
            "max_tokens": 0,
            "op_room_id": 4,
            "note": "Orthopaedic Evening OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 525,
            "weekday": 4,
            "start_time": "19:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 4,
            "op_room_id": 4,
            "note": "Orthopaedic Evening OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 526,
            "weekday": 5,
            "start_time": "19:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 4,
            "op_room_id": 4,
            "note": "Orthopaedic Evening OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 527,
            "weekday": 6,
            "start_time": "19:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 4,
            "op_room_id": 4,
            "note": "Orthopaedic Evening OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ]
      ],
      "room": {
        "name": "OP-4",
        "floor": "First Floor"
      },
      "hours": 6
    },
    {
      "id": 39,
      "name": "Dr. M. Paul Raj",
      "department_id": 21,
      "op_room_id": 4,
      "department_name": "Diabetology",
      "queue_category_id": 21,
      "category_code": "21",
      "category_name": "Diabetology",
      "room_name": "OP-4",
      "room_floor": "First Floor",
      "floor_order": 2,
      "qualification": "B.Sc., MD (AM)",
      "specialization": "Diabetology",
      "slot_minutes": 15,
      "days": [
        [],
        [
          {
            "id": 535,
            "weekday": 1,
            "start_time": "12:00",
            "end_time": "14:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 4,
            "note": "Diabetology OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 536,
            "weekday": 2,
            "start_time": "12:00",
            "end_time": "14:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 4,
            "note": "Diabetology OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 537,
            "weekday": 3,
            "start_time": "12:00",
            "end_time": "14:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 4,
            "note": "Diabetology OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 538,
            "weekday": 4,
            "start_time": "12:00",
            "end_time": "14:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 4,
            "note": "Diabetology OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 539,
            "weekday": 5,
            "start_time": "12:00",
            "end_time": "14:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 4,
            "note": "Diabetology OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 540,
            "weekday": 6,
            "start_time": "12:00",
            "end_time": "14:00",
            "slot_minutes": 15,
            "max_tokens": 8,
            "op_room_id": 4,
            "note": "Diabetology OPD",
            "room_name": "OP-4",
            "room_floor": "First Floor"
          }
        ]
      ],
      "room": {
        "name": "OP-4",
        "floor": "First Floor"
      },
      "hours": 6
    },
    {
      "id": 40,
      "name": "Dr. S. Satheesh Kumar MD., DNB",
      "department_id": 5,
      "op_room_id": 7,
      "department_name": "Cardiology",
      "queue_category_id": 2,
      "category_code": "02",
      "category_name": "Cardiology",
      "room_name": "OP-5",
      "room_floor": "First Floor",
      "floor_order": 2,
      "qualification": "MD., DNB",
      "specialization": "Cardiology",
      "slot_minutes": 15,
      "days": [
        [],
        [
          {
            "id": 550,
            "weekday": 1,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 0,
            "op_room_id": 7,
            "note": "Cardiology Specialist OPD",
            "room_name": "OP-5",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 549,
            "weekday": 2,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 0,
            "op_room_id": 7,
            "note": "Cardiology Specialist OPD",
            "room_name": "OP-5",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 551,
            "weekday": 3,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 0,
            "op_room_id": 7,
            "note": "Cardiology Specialist OPD",
            "room_name": "OP-5",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 552,
            "weekday": 4,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 0,
            "op_room_id": 7,
            "note": "Cardiology Specialist OPD",
            "room_name": "OP-5",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 553,
            "weekday": 5,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 0,
            "op_room_id": 7,
            "note": "Cardiology Specialist OPD",
            "room_name": "OP-5",
            "room_floor": "First Floor"
          }
        ],
        [
          {
            "id": 554,
            "weekday": 6,
            "start_time": "19:00",
            "end_time": "21:00",
            "slot_minutes": 15,
            "max_tokens": 0,
            "op_room_id": 7,
            "note": "Cardiology Specialist OPD",
            "room_name": "OP-5",
            "room_floor": "First Floor"
          }
        ]
      ],
      "room": {
        "name": "OP-5",
        "floor": "First Floor"
      },
      "hours": 6
    },
    {
      "id": 41,
      "name": "Dr. Fouzul Hithaya, M.D (RD)",
      "department_id": 22,
      "op_room_id": 5,
      "department_name": "Radiology",
      "queue_category_id": 22,
      "category_code": "22",
      "category_name": "Radiology",
      "room_name": "USG",
      "room_floor": "Ground Floor",
      "floor_order": 1,
      "qualification": "M.D (RD)",
      "specialization": "Radiology",
      "slot_minutes": 15,
      "days": [
        [],
        [
          {
            "id": 542,
            "weekday": 1,
            "start_time": "15:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 5,
            "note": "Ultrasound / Imaging Sessions",
            "room_name": "USG",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 543,
            "weekday": 2,
            "start_time": "15:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 5,
            "note": "Ultrasound / Imaging Sessions",
            "room_name": "USG",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 544,
            "weekday": 3,
            "start_time": "15:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 5,
            "note": "Ultrasound / Imaging Sessions",
            "room_name": "USG",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 545,
            "weekday": 4,
            "start_time": "15:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 5,
            "note": "Ultrasound / Imaging Sessions",
            "room_name": "USG",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 546,
            "weekday": 5,
            "start_time": "15:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 5,
            "note": "Ultrasound / Imaging Sessions",
            "room_name": "USG",
            "room_floor": "Ground Floor"
          }
        ],
        [
          {
            "id": 547,
            "weekday": 6,
            "start_time": "15:00",
            "end_time": "20:00",
            "slot_minutes": 15,
            "max_tokens": 20,
            "op_room_id": 5,
            "note": "Ultrasound / Imaging Sessions",
            "room_name": "USG",
            "room_floor": "Ground Floor"
          }
        ]
      ],
      "room": {
        "name": "USG",
        "floor": "Ground Floor"
      },
      "hours": 6
    }
  ],
  "awaiting": [
    {
      "id": 3,
      "code": "03",
      "name": "ENT",
      "departments": "ENT (Ear, Nose, Throat)"
    },
    {
      "id": 11,
      "code": "11",
      "name": "Dermatology",
      "departments": "Dermatology"
    }
  ],
  "rooms": [
    {
      "id": 1,
      "name": "OP-1",
      "floor": "Ground Floor",
      "floor_order": 1
    },
    {
      "id": 2,
      "name": "OP-2",
      "floor": "Ground Floor",
      "floor_order": 1
    },
    {
      "id": 5,
      "name": "USG",
      "floor": "Ground Floor",
      "floor_order": 1
    },
    {
      "id": 3,
      "name": "OP-3",
      "floor": "First Floor",
      "floor_order": 2
    },
    {
      "id": 4,
      "name": "OP-4",
      "floor": "First Floor",
      "floor_order": 2
    },
    {
      "id": 7,
      "name": "OP-5",
      "floor": "First Floor",
      "floor_order": 2
    },
    {
      "id": 6,
      "name": "X-Ray",
      "floor": "First Floor",
      "floor_order": 2
    }
  ],
  "clashes": []
}
```

#### [TXN-028] GET /api/appointments/availability?doctorId=31 (HTTP 200)
- **Module:** Doctor Duty Chart & Appointments
- **Test Case:** TC-APT-001: Doctor Duty Schedule Read & Availability Query
- **Actor Role:** `reception` | **Latency:** 3473ms | **Result:** PASS
- **Response Body:**
```json
{
  "dates": [
    {
      "date": "2026-11-27",
      "label": "Fri, 27 Nov (tomorrow)",
      "slots": 7,
      "hours": "2:00 PM – 4:00 PM"
    },
    {
      "date": "2026-11-28",
      "label": "Sat, 28 Nov",
      "slots": 8,
      "hours": "2:00 PM – 4:00 PM"
    },
    {
      "date": "2026-11-30",
      "label": "Mon, 30 Nov",
      "slots": 8,
      "hours": "2:00 PM – 4:00 PM"
    },
    {
      "date": "2026-12-01",
      "label": "Tue, 1 Dec",
      "slots": 8,
      "hours": "2:00 PM – 4:00 PM"
    },
    {
      "date": "2026-12-02",
      "label": "Wed, 2 Dec",
      "slots": 8,
      "hours": "2:00 PM – 4:00 PM"
    },
    {
      "date": "2026-12-03",
      "label": "Thu, 3 Dec",
      "slots": 8,
      "hours": "2:00 PM – 4:00 PM"
    },
    {
      "date": "2026-12-04",
      "label": "Fri, 4 Dec",
      "slots": 8,
      "hours": "2:00 PM – 4:00 PM"
    }
  ]
}
```

#### [TXN-029] POST /api/appointments (HTTP 201)
- **Module:** Doctor Duty Chart & Appointments
- **Test Case:** TC-APT-002: Book Appointment with Service Catalogue Linkage
- **Actor Role:** `reception` | **Latency:** 1554ms | **Result:** PASS
- **Request Payload:**
```json
{
  "patientId": 42,
  "doctorId": 31,
  "departmentId": 1,
  "serviceId": 1,
  "scheduledAt": "2026-11-27 14:15:00",
  "slotMinutes": 15,
  "reason": "Automated service linked appointment",
  "visitKind": "new"
}
```
- **Response Body:**
```json
{
  "id": 33,
  "appt_no": "APT26110046",
  "patient_id": 42,
  "guest_name": null,
  "guest_phone": null,
  "doctor_id": 31,
  "department_id": 1,
  "service_id": 1,
  "scheduled_at": "2026-11-27 14:15:00",
  "slot_minutes": 15,
  "token_no": 2,
  "visit_kind": "new",
  "source": "reception",
  "status": "booked",
  "reason": "Automated service linked appointment",
  "reminder_sent": 0,
  "cancel_reason": null,
  "created_by": 2,
  "created_at": "2026-11-26 12:56:10",
  "branch_id": 1
}
```

#### [TXN-030] GET /api/appointments/upcoming?serviceId=1 (HTTP 200)
- **Module:** Doctor Duty Chart & Appointments
- **Test Case:** TC-APT-003: Filter Upcoming Appointments by Service Catalogue
- **Actor Role:** `reception` | **Latency:** 552ms | **Result:** PASS
- **Response Body:**
```json
{
  "rows": [
    {
      "id": 31,
      "appt_no": "APT26110044",
      "patient_id": 39,
      "guest_name": null,
      "guest_phone": null,
      "doctor_id": 31,
      "department_id": 1,
      "service_id": 1,
      "scheduled_at": "2026-11-27 14:00:00",
      "slot_minutes": 15,
      "token_no": 1,
      "visit_kind": "new",
      "source": "reception",
      "status": "booked",
      "reason": "Automated service linked appointment",
      "reminder_sent": 0,
      "cancel_reason": null,
      "created_by": 2,
      "created_at": "2026-11-26 12:51:42",
      "branch_id": 1,
      "doctor_name": "Dr. S Mangayar Karasi",
      "department_name": "General Practitioner (GP)",
      "service_name": "Consultation — new patient",
      "service_code": "CONS-NEW",
      "service_price": 150,
      "service_category": "consultation",
      "uhid": null,
      "patient_name": null,
      "patient_phone": null,
      "visit_id": null,
      "display_name": "Unknown",
      "when": "Fri, 27 Nov (tomorrow) at 2:00 PM",
      "time": "14:00",
      "service_label": "Consultation — new patient"
    },
    {
      "id": 33,
      "appt_no": "APT26110046",
      "patient_id": 42,
      "guest_name": null,
      "guest_phone": null,
      "doctor_id": 31,
      "department_id": 1,
      "service_id": 1,
      "scheduled_at": "2026-11-27 14:15:00",
      "slot_minutes": 15,
      "token_no": 2,
      "visit_kind": "new",
      "source": "reception",
      "status": "booked",
      "reason": "Automated service linked appointment",
      "reminder_sent": 0,
      "cancel_reason": null,
      "created_by": 2,
      "created_at": "2026-11-26 12:56:10",
      "branch_id": 1,
      "doctor_name": "Dr. S Mangayar Karasi",
      "department_name": "General Practitioner (GP)",
      "service_name": "Consultation — new patient",
      "service_code": "CONS-NEW",
      "service_price": 150,
      "service_category": "consultation",
      "uhid": "SPD26000115",
      "patient_name": "Fathima Beevi",
      "patient_phone": "919851571488",
      "visit_id": null,
      "display_name": "Fathima Beevi",
      "when": "Fri, 27 Nov (tomorrow) at 2:15 PM",
      "time": "14:15",
      "service_label": "Consultation — new patient"
    }
  ],
  "services": [
    {
      "id": 2,
      "code": "CONS-FU",
      "name": "Consultation — follow-up",
      "category": "consultation",
      "bill_group": "Consultation",
      "price": 100
    },
    {
      "id": 1,
      "code": "CONS-NEW",
      "name": "Consultation — new patient",
      "category": "consultation",
      "bill_group": "Consultation",
      "price": 150
    },
    {
      "id": 8,
      "code": "CONS-DIET",
      "name": "Dietitian consultation",
      "category": "consultation",
      "bill_group": "Consultation",
      "price": 250
    },
    {
      "id": 3,
      "code": "CONS-EMG",
      "name": "Emergency consultation",
      "category": "consultation",
      "bill_group": "Consultation",
      "price": 300
    },
    {
      "id": 7,
      "code": "CONS-REV",
      "name": "Review within 7 days",
      "category": "consultation",
      "bill_group": "Consultation",
      "price": 50
    },
    {
      "id": 5,
      "code": "CONS-2OP",
      "name": "Second opinion",
      "category": "consultation",
      "bill_group": "Consultation",
      "price": 250
    },
    {
      "id": 4,
      "code": "CONS-SPEC",
      "name": "Specialist consultation",
      "category": "consultation",
      "bill_group": "Consultation",
      "price": 250
    },
    {
      "id": 6,
      "code": "CONS-TELE",
      "name": "Teleconsultation",
      "category": "consultation",
      "bill_group": "Consultation",
      "price": 100
    },
    {
      "id": 33,
      "code": "NURS-DAY",
      "name": "Nursing charges — per day",
      "category": "nursing",
      "bill_group": "Nursing & ward",
      "price": 300
    },
    {
      "id": 34,
      "code": "NURS-RMO",
      "name": "RMO / duty doctor — per day",
      "category": "nursing",
      "bill_group": "Nursing & ward",
      "price": 400
    },
    {
      "id": 45,
      "code": "AMB-OUT",
      "name": "Ambulance — outstation, per km",
      "category": "other",
      "bill_group": "Ambulance & other",
      "price": 25
    },
    {
      "id": 44,
      "code": "AMB-LOCAL",
      "name": "Ambulance — within town",
      "category": "other",
      "bill_group": "Ambulance & other",
      "price": 800
    },
    {
      "id": 41,
      "code": "REG-DUP",
      "name": "Duplicate report or record",
      "category": "other",
      "bill_group": "Ambulance & other",
      "price": 50
    },
    {
      "id": 43,
      "code": "CERT-FIT",
      "name": "Fitness certificate",
      "category": "other",
      "bill_group": "Ambulance & other",
      "price": 250
    },
    {
      "id": 42,
      "code": "CERT-MED",
      "name": "Medical certificate",
      "category": "other",
      "bill_group": "Ambulance & other",
      "price": 150
    },
    {
      "id": 40,
      "code": "REG-CARD",
      "name": "Registration / record card",
      "category": "other",
      "bill_group": "Ambulance & other",
      "price": 30
    },
    {
      "id": 19,
      "code": "PROC-ABS",
      "name": "Abscess incision & drainage",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 800
    },
    {
      "id": 26,
      "code": "PROC-BIOP",
      "name": "Biopsy — minor",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 2000
    },
    {
      "id": 31,
      "code": "PROC-BP",
      "name": "Blood pressure & vitals check",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 30
    },
    {
      "id": 32,
      "code": "PROC-TRANSF",
      "name": "Blood transfusion — administration",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 1000
    },
    {
      "id": 25,
      "code": "PROC-BURN",
      "name": "Burn dressing",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 400
    },
    {
      "id": 28,
      "code": "PROC-CIRC",
      "name": "Circumcision",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 4000
    },
    {
      "id": 21,
      "code": "PROC-EAR",
      "name": "Ear syringing / wax removal",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 250
    },
    {
      "id": 22,
      "code": "PROC-FB",
      "name": "Foreign body removal — minor",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 500
    },
    {
      "id": 30,
      "code": "PROC-IMMUN",
      "name": "Immunisation — administration",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 100
    },
    {
      "id": 11,
      "code": "PROC-INJ",
      "name": "Injection administration",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 60
    },
    {
      "id": 27,
      "code": "PROC-IUCD",
      "name": "IUCD insertion / removal",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 700
    },
    {
      "id": 12,
      "code": "PROC-IVCAN",
      "name": "IV cannulation",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 150
    },
    {
      "id": 13,
      "code": "PROC-IVFL",
      "name": "IV fluid administration (per pint)",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 250
    },
    {
      "id": 14,
      "code": "PROC-NEB",
      "name": "Nebulisation",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 120
    },
    {
      "id": 15,
      "code": "PROC-OXY",
      "name": "Oxygen — per hour",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 150
    },
    {
      "id": 29,
      "code": "PROC-PHYSIO",
      "name": "Physiotherapy — per session",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 250
    },
    {
      "id": 23,
      "code": "PROC-POP",
      "name": "Plaster / POP application",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 900
    },
    {
      "id": 24,
      "code": "PROC-POPR",
      "name": "Plaster removal",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 200
    },
    {
      "id": 18,
      "code": "PROC-SUTR",
      "name": "Suture removal",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 150
    },
    {
      "id": 17,
      "code": "PROC-SUTM",
      "name": "Suturing — major",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 1500
    },
    {
      "id": 16,
      "code": "PROC-SUT",
      "name": "Suturing — minor",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 600
    },
    {
      "id": 20,
      "code": "PROC-CATH",
      "name": "Urinary catheterisation",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 450
    },
    {
      "id": 10,
      "code": "PROC-DRESSL",
      "name": "Wound dressing — large",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 300
    },
    {
      "id": 9,
      "code": "PROC-DRESS",
      "name": "Wound dressing — small",
      "category": "procedure",
      "bill_group": "Procedures & treatment",
      "price": 150
    },
    {
      "id": 38,
      "code": "WARD-DAY",
      "name": "Day-care bed — per day",
      "category": "room",
      "bill_group": "Nursing & ward",
      "price": 500
    },
    {
      "id": 39,
      "code": "WARD-OBS",
      "name": "Observation — per hour",
      "category": "room",
      "bill_group": "Nursing & ward",
      "price": 150
    },
    {
      "id": 37,
      "code": "WARD-PVT",
      "name": "Room — private, per day",
      "category": "room",
      "bill_group": "Nursing & ward",
      "price": 1500
    },
    {
      "id": 35,
      "code": "WARD-GEN",
      "name": "Ward — general, per day",
      "category": "room",
      "bill_group": "Nursing & ward",
      "price": 500
    },
    {
      "id": 36,
      "code": "WARD-SEMI",
      "name": "Ward — semi-private, per day",
      "category": "room",
      "bill_group": "Nursing & ward",
      "price": 900
    }
  ],
  "departments": [
    {
      "id": 5,
      "code": "CAR",
      "name": "Cardiology",
      "kind": "specialist"
    },
    {
      "id": 14,
      "code": "DAY",
      "name": "Day Care / Ward",
      "kind": "diagnostic"
    },
    {
      "id": 6,
      "code": "DEN",
      "name": "Dentist",
      "kind": "specialist"
    },
    {
      "id": 7,
      "code": "DER",
      "name": "Dermatology",
      "kind": "specialist"
    },
    {
      "id": 21,
      "code": "DIA",
      "name": "Diabetology",
      "kind": "specialist"
    },
    {
      "id": 12,
      "code": "LAB",
      "name": "Diagnostics / Lab",
      "kind": "diagnostic"
    },
    {
      "id": 18,
      "code": "ENT",
      "name": "ENT (Ear, Nose, Throat)",
      "kind": "specialist"
    },
    {
      "id": 1,
      "code": "GP",
      "name": "General Practitioner (GP)",
      "kind": "specialist"
    },
    {
      "id": 11,
      "code": "SUR",
      "name": "General Surgeon",
      "kind": "specialist"
    },
    {
      "id": 17,
      "code": "GS",
      "name": "General Surgery",
      "kind": "specialist"
    },
    {
      "id": 4,
      "code": "GYN",
      "name": "Gynecology",
      "kind": "specialist"
    },
    {
      "id": 2,
      "code": "IM",
      "name": "Internal Medicine",
      "kind": "specialist"
    },
    {
      "id": 10,
      "code": "NEU",
      "name": "Neurology",
      "kind": "specialist"
    },
    {
      "id": 9,
      "code": "ONC",
      "name": "Oncology",
      "kind": "specialist"
    },
    {
      "id": 19,
      "code": "OPH",
      "name": "Ophthalmology",
      "kind": "specialist"
    },
    {
      "id": 8,
      "code": "ORT",
      "name": "Orthopedics",
      "kind": "specialist"
    },
    {
      "id": 3,
      "code": "PED",
      "name": "Pediatrics",
      "kind": "specialist"
    },
    {
      "id": 13,
      "code": "PHA",
      "name": "Pharmacy",
      "kind": "diagnostic"
    },
    {
      "id": 22,
      "code": "RAD",
      "name": "Radiology",
      "kind": "specialist"
    },
    {
      "id": 20,
      "code": "URO",
      "name": "Urology",
      "kind": "specialist"
    },
    {
      "id": 16,
      "code": "USG",
      "name": "USG (Ultrasound)",
      "kind": "diagnostic"
    },
    {
      "id": 15,
      "code": "XRY",
      "name": "X-Ray",
      "kind": "diagnostic"
    }
  ],
  "doctors": [
    {
      "id": 38,
      "name": "Dr. A. Thomas Edwin Raj",
      "department_name": "Neurology",
      "specialization": "Neurology",
      "room_no": "OP-4"
    },
    {
      "id": 35,
      "name": "Dr. Balamurugan",
      "department_name": "Orthopedics",
      "specialization": "Orthopaedics",
      "room_no": "OP-3"
    },
    {
      "id": 41,
      "name": "Dr. Fouzul Hithaya, M.D (RD)",
      "department_name": "Radiology",
      "specialization": "Radiology",
      "room_no": "USG"
    },
    {
      "id": 39,
      "name": "Dr. M. Paul Raj",
      "department_name": "Diabetology",
      "specialization": "Diabetology",
      "room_no": "OP-4"
    },
    {
      "id": 36,
      "name": "Dr. Pradeepa B.D.S",
      "department_name": "Dentist",
      "specialization": "Dental Care",
      "room_no": "OP-3"
    },
    {
      "id": 31,
      "name": "Dr. S Mangayar Karasi",
      "department_name": "Urology",
      "specialization": "Urology",
      "room_no": "OP-1"
    },
    {
      "id": 32,
      "name": "Dr. S. Dominic M.B.B.S",
      "department_name": "Internal Medicine",
      "specialization": "General / Internal Medicine",
      "room_no": "OP-1"
    },
    {
      "id": 40,
      "name": "Dr. S. Satheesh Kumar MD., DNB",
      "department_name": "Cardiology",
      "specialization": "Cardiology",
      "room_no": "OP-4"
    },
    {
      "id": 33,
      "name": "Dr. S. Sivanupandian",
      "department_name": "General Surgeon",
      "specialization": "General Surgery",
      "room_no": "OP-2"
    },
    {
      "id": 34,
      "name": "Dr.M.S.K. Nayagi, M.B.B.S., M.S.(OG)",
      "department_name": "Gynecology",
      "specialization": "Obstetrics & Gynaecology",
      "room_no": "OP-2"
    },
    {
      "id": 37,
      "name": "Dr.SENTHIL KUMARAN M.D (Pediatrics)",
      "department_name": "Pediatrics",
      "specialization": "Paediatrics",
      "room_no": "OP-3"
    }
  ],
  "summary": {
    "total": 2,
    "today": 0,
    "tomorrow": 2,
    "thisWeek": 2,
    "byService": {
      "Consultation — new patient": 2
    },
    "byDepartment": {
      "General Practitioner (GP)": 2
    }
  },
  "today": "2026-11-26",
  "page": 1,
  "limit": 100
}
```

#### [TXN-031] POST /api/queue/rooms (HTTP 201)
- **Module:** Token Queue Management & Public TV Kiosk
- **Test Case:** TC-QUE-001: Create OP Room & Category Association
- **Actor Role:** `admin` | **Latency:** 531ms | **Result:** PASS
- **Request Payload:**
```json
{
  "name": "Auto-Room-2963",
  "floor": "Ground Floor",
  "floorOrder": 1
}
```
- **Response Body:**
```json
{
  "id": 28,
  "name": "Auto-Room-2963",
  "floor": "Ground Floor",
  "floor_order": 1,
  "note": null,
  "active": 1,
  "created_at": "2026-11-26 12:56:12",
  "categories": [],
  "doctors": []
}
```

#### [TXN-032] POST /api/queue/categories (HTTP 201)
- **Module:** Token Queue Management & Public TV Kiosk
- **Test Case:** TC-QUE-001: Create OP Room & Category Association
- **Actor Role:** `admin` | **Latency:** 402ms | **Result:** PASS
- **Request Payload:**
```json
{
  "code": "55",
  "name": "Automation Queue Unit 55",
  "kind": "consult",
  "sortOrder": 10
}
```
- **Response Body:**
```json
{
  "id": 45,
  "code": "55",
  "name": "Automation Queue Unit 55",
  "kind": "consult",
  "location": null,
  "sort_order": 10,
  "active": 1,
  "created_at": "2026-11-26 12:56:12",
  "departments": null
}
```

#### [TXN-033] POST /api/queue/categories/45/room (HTTP 200)
- **Module:** Token Queue Management & Public TV Kiosk
- **Test Case:** TC-QUE-001: Create OP Room & Category Association
- **Actor Role:** `admin` | **Latency:** 1220ms | **Result:** PASS
- **Request Payload:**
```json
{
  "roomId": 28
}
```
- **Response Body:**
```json
{
  "category": {
    "id": 45,
    "code": "55",
    "name": "Automation Queue Unit 55",
    "kind": "consult",
    "location": null,
    "sort_order": 10,
    "active": 1,
    "created_at": "2026-11-26 12:56:12",
    "departments": null
  },
  "from": null,
  "to": {
    "id": 28,
    "name": "Auto-Room-2963",
    "floor": "Ground Floor",
    "floor_order": 1,
    "note": null,
    "active": 1,
    "created_at": "2026-11-26 12:56:12",
    "categories": [
      {
        "id": 45,
        "code": "55",
        "name": "Automation Queue Unit 55",
        "kind": "consult",
        "sort_order": 0
      }
    ],
    "doctors": []
  },
  "moved": 0
}
```

#### [TXN-034] POST /api/queue/tokens (HTTP 201)
- **Module:** Token Queue Management & Public TV Kiosk
- **Test Case:** TC-QUE-002: Issue OP Token & Verify Sequence
- **Actor Role:** `reception` | **Latency:** 950ms | **Result:** PASS
- **Request Payload:**
```json
{
  "categoryId": 45,
  "roomId": 28,
  "note": "Automated Queue Verification"
}
```
- **Response Body:**
```json
{
  "id": 33,
  "category_id": 45,
  "issue_date": "2026-11-26",
  "seq": 1,
  "label": "55-001",
  "patient_id": null,
  "visit_id": null,
  "doctor_id": null,
  "room_id": 28,
  "status": "waiting",
  "called_at": null,
  "call_count": 0,
  "passed_at": null,
  "serving_at": null,
  "done_at": null,
  "note": "Automated Queue Verification",
  "created_at": "2026-11-26 12:56:15",
  "category_code": "55",
  "category_name": "Automation Queue Unit 55",
  "category_kind": "consult",
  "category_location": null,
  "uhid": null,
  "patient_title": null,
  "first_name": null,
  "last_name": null,
  "patient_name": null,
  "age_years": null,
  "gender": null,
  "phone": null,
  "doctor_name": null,
  "called_by_name": null,
  "room_name": "Auto-Room-2963",
  "room_floor": "Ground Floor",
  "room_floor_order": 1,
  "visit_no": null,
  "visit_status": null,
  "arrived_at": null,
  "token_no": null,
  "consult_start_at": null,
  "consult_end_at": null,
  "reason_for_visit": null,
  "scheduled_at": null,
  "appt_no": null,
  "visit_kind": null
}
```

#### [TXN-035] POST /api/queue/tokens/33/call (HTTP 200)
- **Module:** Token Queue Management & Public TV Kiosk
- **Test Case:** TC-QUE-003: Token State Transitions (waiting → called → serving → done)
- **Actor Role:** `nurse` | **Latency:** 948ms | **Result:** PASS
- **Request Payload:**
```json
{}
```
- **Response Body:**
```json
{
  "token": {
    "id": 33,
    "category_id": 45,
    "issue_date": "2026-11-26",
    "seq": 1,
    "label": "55-001",
    "patient_id": null,
    "visit_id": null,
    "doctor_id": null,
    "room_id": 28,
    "status": "called",
    "called_at": "2026-11-26 12:56:16",
    "call_count": 1,
    "passed_at": null,
    "serving_at": null,
    "done_at": null,
    "note": "Automated Queue Verification",
    "created_at": "2026-11-26 12:56:15",
    "category_code": "55",
    "category_name": "Automation Queue Unit 55",
    "category_kind": "consult",
    "category_location": null,
    "uhid": null,
    "patient_title": null,
    "first_name": null,
    "last_name": null,
    "patient_name": null,
    "age_years": null,
    "gender": null,
    "phone": null,
    "doctor_name": null,
    "called_by_name": "Sister Mary (M.A.)",
    "room_name": "Auto-Room-2963",
    "room_floor": "Ground Floor",
    "room_floor_order": 1,
    "visit_no": null,
    "visit_status": null,
    "arrived_at": null,
    "token_no": null,
    "consult_start_at": null,
    "consult_end_at": null,
    "reason_for_visit": null,
    "scheduled_at": null,
    "appt_no": null,
    "visit_kind": null
  },
  "outOfTurn": false,
  "expected": null
}
```

#### [TXN-036] POST /api/queue/tokens/33/serving (HTTP 200)
- **Module:** Token Queue Management & Public TV Kiosk
- **Test Case:** TC-QUE-003: Token State Transitions (waiting → called → serving → done)
- **Actor Role:** `nurse` | **Latency:** 341ms | **Result:** PASS
- **Request Payload:**
```json
{}
```
- **Response Body:**
```json
{
  "id": 33,
  "category_id": 45,
  "issue_date": "2026-11-26",
  "seq": 1,
  "label": "55-001",
  "patient_id": null,
  "visit_id": null,
  "doctor_id": null,
  "room_id": 28,
  "status": "serving",
  "called_at": "2026-11-26 12:56:16",
  "call_count": 1,
  "passed_at": null,
  "serving_at": "2026-11-26 12:56:16",
  "done_at": null,
  "note": "Automated Queue Verification",
  "created_at": "2026-11-26 12:56:15",
  "category_code": "55",
  "category_name": "Automation Queue Unit 55",
  "category_kind": "consult",
  "category_location": null,
  "uhid": null,
  "patient_title": null,
  "first_name": null,
  "last_name": null,
  "patient_name": null,
  "age_years": null,
  "gender": null,
  "phone": null,
  "doctor_name": null,
  "called_by_name": "Sister Mary (M.A.)",
  "room_name": "Auto-Room-2963",
  "room_floor": "Ground Floor",
  "room_floor_order": 1,
  "visit_no": null,
  "visit_status": null,
  "arrived_at": null,
  "token_no": null,
  "consult_start_at": null,
  "consult_end_at": null,
  "reason_for_visit": null,
  "scheduled_at": null,
  "appt_no": null,
  "visit_kind": null
}
```

#### [TXN-037] POST /api/queue/tokens/33/done (HTTP 200)
- **Module:** Token Queue Management & Public TV Kiosk
- **Test Case:** TC-QUE-003: Token State Transitions (waiting → called → serving → done)
- **Actor Role:** `nurse` | **Latency:** 571ms | **Result:** PASS
- **Request Payload:**
```json
{}
```
- **Response Body:**
```json
{
  "id": 33,
  "category_id": 45,
  "issue_date": "2026-11-26",
  "seq": 1,
  "label": "55-001",
  "patient_id": null,
  "visit_id": null,
  "doctor_id": null,
  "room_id": 28,
  "status": "done",
  "called_at": "2026-11-26 12:56:16",
  "call_count": 1,
  "passed_at": null,
  "serving_at": "2026-11-26 12:56:16",
  "done_at": "2026-11-26 12:56:17",
  "note": "Automated Queue Verification",
  "created_at": "2026-11-26 12:56:15",
  "category_code": "55",
  "category_name": "Automation Queue Unit 55",
  "category_kind": "consult",
  "category_location": null,
  "uhid": null,
  "patient_title": null,
  "first_name": null,
  "last_name": null,
  "patient_name": null,
  "age_years": null,
  "gender": null,
  "phone": null,
  "doctor_name": null,
  "called_by_name": "Sister Mary (M.A.)",
  "room_name": "Auto-Room-2963",
  "room_floor": "Ground Floor",
  "room_floor_order": 1,
  "visit_no": null,
  "visit_status": null,
  "arrived_at": null,
  "token_no": null,
  "consult_start_at": null,
  "consult_end_at": null,
  "reason_for_visit": null,
  "scheduled_at": null,
  "appt_no": null,
  "visit_kind": null
}
```
- **Database Verification:** Verified token ID 33 transitioned to status "done" with timestamps in table queue_tokens

#### [TXN-038] GET /api/kiosk/queue (HTTP 200)
- **Module:** Token Queue Management & Public TV Kiosk
- **Test Case:** TC-QUE-004: Public TV Kiosk Live Queue Feed (Unauthenticated)
- **Actor Role:** `null` | **Latency:** 172ms | **Result:** PASS
- **Response Body:**
```json
{
  "ok": true,
  "clinic": {
    "name": "SAMIHA POLYCLINIC & DIAGNOSTICS",
    "phone": "+91 72007 50420",
    "whatsapp": "+91 72007 50420",
    "address": "Nethaji Road, Melapalayam – 627 005"
  },
  "date": "2026-11-26",
  "serverTime": "2026-11-26T12:56:18.169Z",
  "stats": {
    "totalServing": 0,
    "totalWaiting": 0,
    "totalCompleted": 0
  },
  "rooms": [
    {
      "doctorId": 31,
      "doctorName": "Dr. S Mangayar Karasi",
      "department": "Urology",
      "specialization": "Urology",
      "roomNo": "OP-1",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 32,
      "doctorName": "Dr. S. Dominic M.B.B.S",
      "department": "Internal Medicine",
      "specialization": "General / Internal Medicine",
      "roomNo": "OP-1",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 33,
      "doctorName": "Dr. S. Sivanupandian",
      "department": "General Surgeon",
      "specialization": "General Surgery",
      "roomNo": "OP-2",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 34,
      "doctorName": "Dr.M.S.K. Nayagi, M.B.B.S., M.S.(OG)",
      "department": "Gynecology",
      "specialization": "Obstetrics & Gynaecology",
      "roomNo": "OP-2",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 35,
      "doctorName": "Dr. Balamurugan",
      "department": "Orthopedics",
      "specialization": "Orthopaedics",
      "roomNo": "OP-3",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 36,
      "doctorName": "Dr. Pradeepa B.D.S",
      "department": "Dentist",
      "specialization": "Dental Care",
      "roomNo": "OP-3",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 37,
      "doctorName": "Dr.SENTHIL KUMARAN M.D (Pediatrics)",
      "department": "Pediatrics",
      "specialization": "Paediatrics",
      "roomNo": "OP-3",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 38,
      "doctorName": "Dr. A. Thomas Edwin Raj",
      "department": "Neurology",
      "specialization": "Neurology",
      "roomNo": "OP-4",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 39,
      "doctorName": "Dr. M. Paul Raj",
      "department": "Diabetology",
      "specialization": "Diabetology",
      "roomNo": "OP-4",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 40,
      "doctorName": "Dr. S. Satheesh Kumar MD., DNB",
      "department": "Cardiology",
      "specialization": "Cardiology",
      "roomNo": "OP-4",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    },
    {
      "doctorId": 41,
      "doctorName": "Dr. Fouzul Hithaya, M.D (RD)",
      "department": "Radiology",
      "specialization": "Radiology",
      "roomNo": "USG",
      "status": "idle",
      "nowServing": null,
      "waiting": [],
      "totalWaiting": 0,
      "totalCompleted": 0
    }
  ]
}
```

#### [TXN-039] POST /api/visits/arrive (HTTP 201)
- **Module:** OPD Visit Flow & Strict Fee Gate Enforcement
- **Test Case:** TC-VIS-001: Create OPD Patient Visit (Arrival)
- **Actor Role:** `reception` | **Latency:** 1565ms | **Result:** PASS
- **Request Payload:**
```json
{
  "patientId": 42,
  "doctorId": 31,
  "departmentId": 1,
  "reasonForVisit": "Mild fever and cough"
}
```
- **Response Body:**
```json
{
  "visit": {
    "id": 32,
    "visit_no": "OP261100039",
    "patient_id": 42,
    "appointment_id": null,
    "doctor_id": 31,
    "department_id": 1,
    "visit_type": "opd",
    "status": "waiting_room",
    "token_no": 1,
    "reason_for_visit": "Mild fever and cough",
    "is_new_patient": 1,
    "financial_changed": 0,
    "screening_due": 1,
    "arrived_at": "2026-11-26 12:56:17",
    "checked_in_at": null,
    "checked_in_by": null,
    "vitals_at": null,
    "consult_start_at": null,
    "consult_end_at": null,
    "billing_at": null,
    "checked_out_at": null,
    "checked_out_by": null,
    "exit_pass_no": null,
    "created_at": "2026-11-26 12:56:17",
    "branch_id": null
  },
  "queueToken": {
    "id": 34,
    "category_id": 5,
    "issue_date": "2026-11-26",
    "seq": 1,
    "label": "05-001",
    "patient_id": 42,
    "visit_id": 32,
    "doctor_id": 31,
    "room_id": 1,
    "status": "waiting",
    "called_at": null,
    "call_count": 0,
    "passed_at": null,
    "serving_at": null,
    "done_at": null,
    "note": null,
    "created_at": "2026-11-26 12:56:18",
    "category_code": "05",
    "category_name": "General / Internal Medicine",
    "category_kind": "consult",
    "category_location": null,
    "uhid": "SPD26000115",
    "patient_title": null,
    "first_name": "Fathima",
    "last_name": "Beevi",
    "patient_name": "Fathima Beevi",
    "age_years": 38,
    "gender": "female",
    "phone": "919851571488",
    "doctor_name": "Dr. S Mangayar Karasi",
    "called_by_name": null,
    "room_name": "OP-1",
    "room_floor": "Ground Floor",
    "room_floor_order": 1,
    "visit_no": "OP261100039",
    "visit_status": "waiting_room",
    "arrived_at": "2026-11-26 12:56:17",
    "token_no": 1,
    "consult_start_at": null,
    "consult_end_at": null,
    "reason_for_visit": "Mild fever and cough",
    "scheduled_at": null,
    "appt_no": null,
    "visit_kind": null
  },
  "queueNote": null,
  "nextStep": "check_in",
  "flags": {
    "isNewPatient": true,
    "needsPaperwork": true,
    "screeningDue": true,
    "mayNeedFinancialHelp": true
  }
}
```

#### [TXN-040] POST /api/visits/32/check-in (HTTP 200)
- **Module:** OPD Visit Flow & Strict Fee Gate Enforcement
- **Test Case:** TC-VIS-002: Reception Patient Check-In
- **Actor Role:** `reception` | **Latency:** 641ms | **Result:** PASS
- **Request Payload:**
```json
{}
```
- **Response Body:**
```json
{
  "visit": {
    "id": 32,
    "visit_no": "OP261100039",
    "patient_id": 42,
    "appointment_id": null,
    "doctor_id": 31,
    "department_id": 1,
    "visit_type": "opd",
    "status": "checked_in",
    "token_no": 1,
    "reason_for_visit": "Mild fever and cough",
    "is_new_patient": 1,
    "financial_changed": 0,
    "screening_due": 1,
    "arrived_at": "2026-11-26 12:56:17",
    "checked_in_at": "2026-11-26 12:56:19",
    "checked_in_by": 2,
    "vitals_at": null,
    "consult_start_at": null,
    "consult_end_at": null,
    "billing_at": null,
    "checked_out_at": null,
    "checked_out_by": null,
    "exit_pass_no": null,
    "created_at": "2026-11-26 12:56:17",
    "branch_id": null,
    "doctor_name": "Dr. S Mangayar Karasi",
    "whatsapp": "919851571488",
    "phone": "919851571488"
  },
  "nextStep": "consultation_fee"
}
```

#### [TXN-041] POST /api/visits/32/vitals (HTTP 409)
- **Module:** OPD Visit Flow & Strict Fee Gate Enforcement
- **Test Case:** TC-VIS-003: Strict Fee Gate: Vitals Attempted BEFORE Fee Settlement MUST FAIL (409 Conflict)
- **Actor Role:** `nurse` | **Latency:** 275ms | **Result:** PASS
- **Request Payload:**
```json
{
  "bpSystolic": 120,
  "bpDiastolic": 80,
  "pulse": 72,
  "tempC": 37
}
```
- **Response Body:**
```json
{
  "error": "The consultation fee has not been collected yet. Send the patient to the cashier — the nurse station is after the counter."
}
```
- **Database Verification:** Gate Enforced: Vitals recording blocked (HTTP 409) because stage "consultation_fee_paid" is absent in visit_events

#### [TXN-042] POST /api/visits/32/consultation-fee (HTTP 201)
- **Module:** OPD Visit Flow & Strict Fee Gate Enforcement
- **Test Case:** TC-VIS-004: Cashier Consultation Fee Collection & Clearance
- **Actor Role:** `cashier` | **Latency:** 2582ms | **Result:** PASS
- **Request Payload:**
```json
{
  "amount": 300,
  "mode": "cash",
  "reference": "CASH-OP-CONSULT"
}
```
- **Response Body:**
```json
{
  "receiptNo": "RCP261100032",
  "fee": 150,
  "collected": 150,
  "invoice": {
    "id": 22,
    "invoice_no": "INV261100049",
    "patient_id": 42,
    "visit_id": 32,
    "admission_id": null,
    "kind": "opd",
    "status": "paid",
    "gross": 150,
    "discount": 0,
    "sliding_discount": 0,
    "assistance_covered": 0,
    "insurance_covered": 0,
    "tax": 0,
    "net": 150,
    "paid": 150,
    "balance": 0,
    "notes": null,
    "created_by": 7,
    "created_at": "2026-11-26 12:56:20",
    "closed_at": "2026-11-26 12:56:21",
    "bill_discount": 0,
    "bill_discount_reason": null,
    "branch_id": 1,
    "uhid": "SPD26000115",
    "first_name": "Fathima",
    "last_name": "Beevi",
    "phone": "919851571488",
    "whatsapp": "919851571488",
    "address": "44 Bazaar Street, Melapalayam",
    "age_years": 38,
    "gender": "female",
    "aadhaar_number": null,
    "doctor_code": "DOC01",
    "doctor_name": "Dr. S Mangayar Karasi",
    "visit_no": "OP261100039",
    "ip_no": null,
    "items": [
      {
        "id": 38,
        "invoice_id": 22,
        "ref_type": "consultation",
        "ref_id": 32,
        "description": "Consultation — Dr. S Mangayar Karasi (new patient)",
        "qty": 1,
        "unit_price": 150,
        "discount": 0,
        "tax_pct": 0,
        "amount": 150
      }
    ],
    "payments": [
      {
        "id": 19,
        "receipt_no": "RCP261100032",
        "invoice_id": 22,
        "patient_id": 42,
        "amount": 150,
        "mode": "cash",
        "reference": "CASH-OP-CONSULT",
        "notes": null,
        "received_by": 7,
        "paid_at": "2026-11-26 12:56:21",
        "branch_id": null,
        "received_by_name": "Kavitha Cashier"
      }
    ],
    "plan": null,
    "exceptions": []
  },
  "nextStep": "vitals"
}
```
- **Database Verification:** Verified consultation_fee_paid event logged in table visit_events for visit 32

#### [TXN-043] POST /api/visits/32/vitals (HTTP 201)
- **Module:** OPD Visit Flow & Strict Fee Gate Enforcement
- **Test Case:** TC-VIS-005: Nurse Vitals Station Recording & BMI Calculation
- **Actor Role:** `nurse` | **Latency:** 883ms | **Result:** PASS
- **Request Payload:**
```json
{
  "bpSystolic": 120,
  "bpDiastolic": 80,
  "pulse": 74,
  "respRate": 18,
  "tempC": 36.8,
  "weightKg": 68,
  "heightCm": 168,
  "spo2": 99,
  "notes": "Patient alert and oriented"
}
```
- **Response Body:**
```json
{
  "vitals": {
    "id": 24,
    "visit_id": 32,
    "admission_id": null,
    "patient_id": 42,
    "height_cm": 168,
    "weight_kg": 68,
    "bmi": 24.1,
    "temp_c": 36.8,
    "pulse": 74,
    "resp_rate": 18,
    "bp_systolic": 120,
    "bp_diastolic": 80,
    "spo2": 99,
    "blood_sugar": null,
    "pain_score": null,
    "notes": "Patient alert and oriented",
    "recorded_by": 4,
    "recorded_at": "2026-11-26 12:56:22",
    "purpose": null,
    "amended_at": null,
    "amended_by": null
  },
  "alerts": [],
  "nextStep": "consultation"
}
```
- **Database Verification:** Verified vitals persisted in table vitals and BMI automatically computed as 24.1 (68kg / 1.68m^2)

#### [TXN-044] POST /api/visits/32/consultation (HTTP 201)
- **Module:** Doctor Clinical Consultation & Orders
- **Test Case:** TC-DOC-001: Doctor Consultation Note & Diagnosis Recording
- **Actor Role:** `doctor` | **Latency:** 1059ms | **Result:** PASS
- **Request Payload:**
```json
{
  "chiefComplaint": "Mild sore throat, intermittent fever for 2 days",
  "subjective": "Patient reports sore throat began on Thursday",
  "objective": "Pharynx congested, tonsils grade 1 enlarged",
  "assessment": "Acute Upper Respiratory Tract Infection (URTI)",
  "plan": "Hydration, symptomatic relief, check basic hematology if fever persists",
  "advice": "Drink warm water and rest",
  "diagnoses": [
    {
      "title": "Acute Upper Respiratory Tract Infection",
      "kind": "provisional"
    }
  ]
}
```
- **Response Body:**
```json
{
  "id": 18,
  "visit_id": 32,
  "patient_id": 42,
  "doctor_id": 31,
  "chief_complaint": "Mild sore throat, intermittent fever for 2 days",
  "subjective": "Patient reports sore throat began on Thursday",
  "objective": "Pharynx congested, tonsils grade 1 enlarged",
  "assessment": "Acute Upper Respiratory Tract Infection (URTI)",
  "plan": "Hydration, symptomatic relief, check basic hematology if fever persists",
  "advice": "Drink warm water and rest",
  "screening_done": 0,
  "referred_to": null,
  "follow_up_days": null,
  "follow_up_date": null,
  "signed_at": null,
  "created_at": "2026-11-26 12:56:23",
  "doctor_name": "Dr. S Mangayar Karasi",
  "diagnoses": [
    {
      "id": 25,
      "consultation_id": 18,
      "icd_code": null,
      "title": "Acute Upper Respiratory Tract Infection",
      "kind": "provisional"
    }
  ],
  "prescriptions": []
}
```

#### [TXN-045] POST /api/prescriptions (HTTP 201)
- **Module:** Doctor Clinical Consultation & Orders
- **Test Case:** TC-DOC-002: Prescribe Medications with Dosage & Instructions
- **Actor Role:** `doctor` | **Latency:** 1200ms | **Result:** PASS
- **Request Payload:**
```json
{
  "visitId": 32,
  "patientId": 42,
  "doctorId": 31,
  "complaints": "Fever and body pain",
  "diagnosis": "URTI",
  "acknowledgeWarnings": true,
  "items": [
    {
      "drugId": 1,
      "dose": "500 mg",
      "frequency": "TDS",
      "durationDays": 5,
      "quantity": 15,
      "instructions": "After meals with water"
    }
  ]
}
```
- **Response Body:**
```json
{
  "id": 10,
  "rx_no": "RX261100031",
  "patient_id": 42,
  "doctor_id": 31,
  "visit_id": 32,
  "appointment_id": null,
  "complaints": "Fever and body pain",
  "findings": null,
  "diagnosis": "URTI",
  "advice": null,
  "follow_up_date": null,
  "status": "issued",
  "created_at": "2026-11-26 12:56:25",
  "signed_at": null,
  "signature_image": null,
  "amended_at": null,
  "amended_by": null,
  "doctor_name": "Dr. S Mangayar Karasi",
  "staff_code": "DOC01",
  "doctor_code": "DOC01",
  "qualification": "M.S., M.Ch.",
  "specialization": "Urology",
  "reg_no": "TN/95990",
  "room_no": "OP-1",
  "signature_line": null,
  "department_name": "Urology",
  "uhid": "SPD26000115",
  "first_name": "Fathima",
  "last_name": "Beevi",
  "age_years": 38,
  "gender": "female",
  "phone": "919851571488",
  "allergies": "Mild dust allergy",
  "dob": null,
  "aadhaar_number": null,
  "visit_no": "OP261100039",
  "vitals": {
    "height_cm": 168,
    "weight_kg": 68,
    "bmi": 24.1,
    "bp_systolic": 120,
    "bp_diastolic": 80,
    "recorded_at": "2026-11-26 12:56:22"
  },
  "diagnoses": [],
  "items": [
    {
      "id": 39,
      "consultation_id": null,
      "visit_id": 32,
      "admission_id": null,
      "patient_id": 42,
      "drug_id": 1,
      "drug_name": "Paracetamol 500 mg",
      "dose": "500 mg",
      "frequency": "TDS",
      "route": "oral",
      "duration_days": 5,
      "quantity": 15,
      "instructions": "After meals with water",
      "dispensed_qty": 0,
      "status": "pending",
      "created_at": "2026-11-26 12:56:25",
      "sheet_id": 10,
      "doctor_id": 31,
      "dose_morning": 0,
      "dose_afternoon": 0,
      "dose_night": 0,
      "dose_unit": "tablet",
      "food_relation": null
    }
  ],
  "warnings": []
}
```

#### [TXN-046] POST /api/lab/orders (HTTP 201)
- **Module:** Lab Diagnostics Gate & Results Workflow
- **Test Case:** TC-LAB-001: Doctor Orders Lab Tests
- **Actor Role:** `doctor` | **Latency:** 7206ms | **Result:** PASS
- **Request Payload:**
```json
{
  "visitId": 32,
  "patientId": 42,
  "doctorId": 31,
  "tests": [
    1,
    2
  ],
  "clinicalNotes": "Check CBC & ESR"
}
```
- **Response Body:**
```json
{
  "id": 11,
  "order_no": "LAB261100042",
  "visit_id": 32,
  "admission_id": null,
  "patient_id": 42,
  "doctor_id": 31,
  "priority": "routine",
  "status": "ordered",
  "clinical_notes": "Check CBC & ESR",
  "ordered_at": "2026-11-26 12:56:26",
  "reported_at": null,
  "billing_status": "pending",
  "invoice_id": null,
  "released_at": null,
  "released_by": null,
  "release_note": null,
  "branch_id": 1
}
```

#### [TXN-047] POST /api/lab/orders/11/collect (HTTP 409)
- **Module:** Lab Diagnostics Gate & Results Workflow
- **Test Case:** TC-LAB-002: Diagnostic Gate: Unpaid Test Sample Collection MUST FAIL (409 Conflict)
- **Actor Role:** `lab` | **Latency:** 205ms | **Result:** PASS
- **Request Payload:**
```json
{
  "sampleType": "blood"
}
```
- **Response Body:**
```json
{
  "error": "LAB261100042 has not been paid for yet — the cashier releases it once the bill is settled."
}
```
- **Database Verification:** Gate Enforced: Sample draw rejected (HTTP 409) because lab order released_at is NULL (bill unpaid)

#### [TXN-048] POST /api/billing/diagnostics/11/release (HTTP 200)
- **Module:** Lab Diagnostics Gate & Results Workflow
- **Test Case:** TC-LAB-003: Cashier Releases Diagnostic Order
- **Actor Role:** `cashier` | **Latency:** 387ms | **Result:** PASS
- **Request Payload:**
```json
{
  "reason": "Paid at desk counter"
}
```
- **Response Body:**
```json
{
  "id": 11,
  "order_no": "LAB261100042",
  "visit_id": 32,
  "admission_id": null,
  "patient_id": 42,
  "doctor_id": 31,
  "priority": "routine",
  "status": "ordered",
  "clinical_notes": "Check CBC & ESR",
  "ordered_at": "2026-11-26 12:56:26",
  "reported_at": null,
  "billing_status": "waived",
  "invoice_id": null,
  "released_at": "2026-11-26 12:56:33",
  "released_by": 7,
  "release_note": "Paid at desk counter",
  "branch_id": 1
}
```
- **Database Verification:** Verified cashier settlement stamped released_at timestamp in table lab_orders for order 11

#### [TXN-049] POST /api/lab/orders/11/collect (HTTP 200)
- **Module:** Lab Diagnostics Gate & Results Workflow
- **Test Case:** TC-LAB-004: Sample Collection & Barcode Tube Generation
- **Actor Role:** `lab` | **Latency:** 669ms | **Result:** PASS
- **Request Payload:**
```json
{
  "sampleType": "blood"
}
```
- **Response Body:**
```json
{
  "barcode": "SMPMWXK3PW20005",
  "order": {
    "id": 11,
    "order_no": "LAB261100042",
    "visit_id": 32,
    "admission_id": null,
    "patient_id": 42,
    "doctor_id": 31,
    "priority": "routine",
    "status": "sample_collected",
    "clinical_notes": "Check CBC & ESR",
    "ordered_at": "2026-11-26 12:56:26",
    "reported_at": null,
    "billing_status": "waived",
    "invoice_id": null,
    "released_at": "2026-11-26 12:56:33",
    "released_by": 7,
    "release_note": "Paid at desk counter",
    "branch_id": 1
  }
}
```

#### [TXN-050] POST /api/lab/orders/11/results (HTTP 200)
- **Module:** Lab Diagnostics Gate & Results Workflow
- **Test Case:** TC-LAB-005: Result Entry & Pathologist Verification
- **Actor Role:** `lab` | **Latency:** 5289ms | **Result:** PASS
- **Request Payload:**
```json
{
  "results": [
    {
      "itemId": 27,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 28,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 29,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 30,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 31,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 32,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 33,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 34,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 35,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 36,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 37,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 38,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 39,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 40,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 41,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 42,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 43,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 44,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 45,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 46,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 47,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 48,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 49,
      "value": "13.5",
      "notes": "Normal adult range"
    },
    {
      "itemId": 50,
      "value": "13.5",
      "notes": "Normal adult range"
    }
  ]
}
```
- **Response Body:**
```json
[
  {
    "id": 26,
    "order_id": 11,
    "test_id": 1,
    "test_name": "Complete Blood Count",
    "price": 200,
    "unit": null,
    "ref_range": "See individual parameters",
    "result_value": null,
    "result_notes": null,
    "abnormal_flag": null,
    "status": "sample_collected",
    "result_by": null,
    "result_at": null,
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": null,
    "sort_order": 0
  },
  {
    "id": 27,
    "order_id": 11,
    "test_id": 171,
    "test_name": "Haemoglobin",
    "price": 0,
    "unit": "g/dL",
    "ref_range": "13 – 17",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "normal",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:34",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 1
  },
  {
    "id": 28,
    "order_id": 11,
    "test_id": 172,
    "test_name": "RBC count",
    "price": 0,
    "unit": "million/cumm",
    "ref_range": "4.5 – 5.5",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:34",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 2
  },
  {
    "id": 29,
    "order_id": 11,
    "test_id": 173,
    "test_name": "HCT / PCV",
    "price": 0,
    "unit": "%",
    "ref_range": "40 – 50",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:35",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 3
  },
  {
    "id": 30,
    "order_id": 11,
    "test_id": 174,
    "test_name": "MCV",
    "price": 0,
    "unit": "fL",
    "ref_range": "80 – 100",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:35",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 4
  },
  {
    "id": 31,
    "order_id": 11,
    "test_id": 175,
    "test_name": "MCH",
    "price": 0,
    "unit": "pg",
    "ref_range": "27 – 32",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:35",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 5
  },
  {
    "id": 32,
    "order_id": 11,
    "test_id": 176,
    "test_name": "MCHC",
    "price": 0,
    "unit": "g/dL",
    "ref_range": "31.5 – 34.5",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:35",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 6
  },
  {
    "id": 33,
    "order_id": 11,
    "test_id": 177,
    "test_name": "RDW-SD",
    "price": 0,
    "unit": "fL",
    "ref_range": "35 – 56",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:35",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 7
  },
  {
    "id": 34,
    "order_id": 11,
    "test_id": 178,
    "test_name": "RDW-CV",
    "price": 0,
    "unit": "%",
    "ref_range": "11.6 – 14",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "normal",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:36",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 8
  },
  {
    "id": 35,
    "order_id": 11,
    "test_id": 179,
    "test_name": "Total leucocyte count (TLC)",
    "price": 0,
    "unit": "x1000 cells/cumm",
    "ref_range": "4 – 10",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "high",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:36",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 9
  },
  {
    "id": 36,
    "order_id": 11,
    "test_id": 180,
    "test_name": "Neutrophils",
    "price": 0,
    "unit": "%",
    "ref_range": "40 – 70",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:36",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 10
  },
  {
    "id": 37,
    "order_id": 11,
    "test_id": 181,
    "test_name": "Lymphocytes",
    "price": 0,
    "unit": "%",
    "ref_range": "20 – 40",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "low",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:36",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 11
  },
  {
    "id": 38,
    "order_id": 11,
    "test_id": 182,
    "test_name": "Eosinophils",
    "price": 0,
    "unit": "%",
    "ref_range": "0 – 5",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:36",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 12
  },
  {
    "id": 39,
    "order_id": 11,
    "test_id": 183,
    "test_name": "Monocytes",
    "price": 0,
    "unit": "%",
    "ref_range": "2 – 10",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "high",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:36",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 13
  },
  {
    "id": 40,
    "order_id": 11,
    "test_id": 184,
    "test_name": "Basophils",
    "price": 0,
    "unit": "%",
    "ref_range": "0 – 2",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:37",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 14
  },
  {
    "id": 41,
    "order_id": 11,
    "test_id": 185,
    "test_name": "Absolute neutrophil count",
    "price": 0,
    "unit": "10⁹/L",
    "ref_range": "1.8 – 6.3",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:37",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 15
  },
  {
    "id": 42,
    "order_id": 11,
    "test_id": 186,
    "test_name": "Absolute lymphocyte count",
    "price": 0,
    "unit": "10⁹/L",
    "ref_range": "1.1 – 3.2",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:37",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 16
  },
  {
    "id": 43,
    "order_id": 11,
    "test_id": 187,
    "test_name": "Absolute eosinophil count",
    "price": 0,
    "unit": "10⁹/L",
    "ref_range": "0.02 – 0.52",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:37",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 17
  },
  {
    "id": 44,
    "order_id": 11,
    "test_id": 188,
    "test_name": "Absolute monocyte count",
    "price": 0,
    "unit": "10⁹/L",
    "ref_range": "0.1 – 0.6",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:37",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 18
  },
  {
    "id": 45,
    "order_id": 11,
    "test_id": 189,
    "test_name": "Absolute basophil count",
    "price": 0,
    "unit": "10⁹/L",
    "ref_range": "0 – 0.06",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:38",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 19
  },
  {
    "id": 46,
    "order_id": 11,
    "test_id": 190,
    "test_name": "Platelet count",
    "price": 0,
    "unit": "x1000 cells/cumm",
    "ref_range": "150 – 450",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:38",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 20
  },
  {
    "id": 47,
    "order_id": 11,
    "test_id": 191,
    "test_name": "Plateletcrit (PCT)",
    "price": 0,
    "unit": "%",
    "ref_range": "0.108 – 0.282",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "critical",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:38",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 21
  },
  {
    "id": 48,
    "order_id": 11,
    "test_id": 192,
    "test_name": "MPV",
    "price": 0,
    "unit": "fL",
    "ref_range": "6.5 – 12",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "high",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:38",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 22
  },
  {
    "id": 49,
    "order_id": 11,
    "test_id": 193,
    "test_name": "Platelet distribution width (PDW-CV)",
    "price": 0,
    "unit": "%",
    "ref_range": "9 – 17",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "normal",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:38",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": 26,
    "sort_order": 23
  },
  {
    "id": 50,
    "order_id": 11,
    "test_id": 2,
    "test_name": "Haemoglobin",
    "price": 50,
    "unit": "g/dL",
    "ref_range": "12 – 16",
    "result_value": "13.5",
    "result_notes": "Normal adult range",
    "abnormal_flag": "normal",
    "status": "result_entered",
    "result_by": 5,
    "result_at": "2026-11-26 12:56:39",
    "verified_by": null,
    "verified_at": null,
    "parent_item_id": null,
    "sort_order": 0
  }
]
```

#### [TXN-051] POST /api/lab/orders/11/verify (HTTP 200)
- **Module:** Lab Diagnostics Gate & Results Workflow
- **Test Case:** TC-LAB-005: Result Entry & Pathologist Verification
- **Actor Role:** `doctor` | **Latency:** 1188ms | **Result:** PASS
- **Request Payload:**
```json
{
  "notes": "Results verified by Duty Pathologist"
}
```
- **Response Body:**
```json
{
  "ok": true,
  "order": {
    "id": 11,
    "order_no": "LAB261100042",
    "visit_id": 32,
    "admission_id": null,
    "patient_id": 42,
    "doctor_id": 31,
    "priority": "routine",
    "status": "reported",
    "clinical_notes": "Check CBC & ESR",
    "ordered_at": "2026-11-26 12:56:26",
    "reported_at": "2026-11-26 12:56:39",
    "billing_status": "waived",
    "invoice_id": null,
    "released_at": "2026-11-26 12:56:33",
    "released_by": 7,
    "release_note": "Paid at desk counter",
    "branch_id": 1
  },
  "criticalResults": [
    {
      "test_name": "RBC count",
      "result_value": "13.5"
    },
    {
      "test_name": "HCT / PCV",
      "result_value": "13.5"
    },
    {
      "test_name": "MCV",
      "result_value": "13.5"
    },
    {
      "test_name": "MCH",
      "result_value": "13.5"
    },
    {
      "test_name": "MCHC",
      "result_value": "13.5"
    },
    {
      "test_name": "RDW-SD",
      "result_value": "13.5"
    },
    {
      "test_name": "Neutrophils",
      "result_value": "13.5"
    },
    {
      "test_name": "Eosinophils",
      "result_value": "13.5"
    },
    {
      "test_name": "Basophils",
      "result_value": "13.5"
    },
    {
      "test_name": "Absolute neutrophil count",
      "result_value": "13.5"
    },
    {
      "test_name": "Absolute lymphocyte count",
      "result_value": "13.5"
    },
    {
      "test_name": "Absolute eosinophil count",
      "result_value": "13.5"
    },
    {
      "test_name": "Absolute monocyte count",
      "result_value": "13.5"
    },
    {
      "test_name": "Absolute basophil count",
      "result_value": "13.5"
    },
    {
      "test_name": "Platelet count",
      "result_value": "13.5"
    },
    {
      "test_name": "Plateletcrit (PCT)",
      "result_value": "13.5"
    }
  ]
}
```
- **Database Verification:** Verified lab test values recorded and order status updated to "reported" in table lab_orders

#### [TXN-052] GET /api/pharmacy/drugs?limit=10 (HTTP 200)
- **Module:** Pharmacy Formulary & Stock Dispensing
- **Test Case:** TC-PHM-001: Formulary Drugs & Batches Query
- **Actor Role:** `pharmacy` | **Latency:** 838ms | **Result:** PASS
- **Response Body:**
```json
[
  {
    "id": 5,
    "code": "ACECLO-TAB",
    "name": "Aceclofenac + Paracetamol",
    "generic_name": "Aceclofenac + Paracetamol",
    "form": "tablet",
    "strength": "",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 75,
    "schedule_type": "H",
    "barcode": "2800000000059",
    "active": 1,
    "category": "Analgesics / Antipyretics",
    "pack_size": "Strip of 10",
    "on_hand": 540,
    "next_expiry": "2028-01-01",
    "batches": [
      {
        "id": 109,
        "batchNo": "CE-B1",
        "qty": 240,
        "expiry": "2028-01-01",
        "mrp": 200
      },
      {
        "id": 5,
        "batchNo": "OPEN-202611",
        "qty": 300,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 200
  },
  {
    "id": 59,
    "code": "BANDAID-CON",
    "name": "Adhesive Bandages (Band-Aid)",
    "generic_name": "Adhesive Bandages (Band-Aid)",
    "form": "consumable",
    "strength": "",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 1,
    "schedule_type": null,
    "barcode": "2800000000592",
    "active": 1,
    "category": "Antiseptics & Wound Care",
    "pack_size": "Box",
    "on_hand": 5,
    "next_expiry": "2028-11-27",
    "batches": [
      {
        "id": 59,
        "batchNo": "OPEN-202611",
        "qty": 5,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 0
  },
  {
    "id": 57,
    "code": "ADHESIVE-CON",
    "name": "Adhesive Tape",
    "generic_name": "Adhesive Tape",
    "form": "consumable",
    "strength": "",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 5,
    "schedule_type": null,
    "barcode": "2800000000578",
    "active": 1,
    "category": "Antiseptics & Wound Care",
    "pack_size": "Roll",
    "on_hand": 20,
    "next_expiry": "2028-11-27",
    "batches": [
      {
        "id": 57,
        "batchNo": "OPEN-202611",
        "qty": 20,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 0
  },
  {
    "id": 71,
    "code": "ADREN-1MGML-INJ",
    "name": "Adrenaline (Epinephrine) 1 mg/ml",
    "generic_name": "Adrenaline (Epinephrine)",
    "form": "injection",
    "strength": "1 mg/ml",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 3,
    "schedule_type": "H",
    "barcode": "2800000000714",
    "active": 1,
    "category": "Emergency / Crash-Cart Medicines",
    "pack_size": "Ampoule",
    "on_hand": 10,
    "next_expiry": "2028-11-27",
    "batches": [
      {
        "id": 71,
        "batchNo": "OPEN-202611",
        "qty": 10,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 0
  },
  {
    "id": 70,
    "code": "ALCOHOLS-SAC",
    "name": "Alcohol Swabs",
    "generic_name": "Alcohol Swabs",
    "form": "sachet",
    "strength": "",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 125,
    "schedule_type": "OTC",
    "barcode": "2800000000707",
    "active": 1,
    "category": "IV Fluids & Injectable Consumables",
    "pack_size": "Box of 100",
    "on_hand": 500,
    "next_expiry": "2028-11-27",
    "batches": [
      {
        "id": 70,
        "batchNo": "OPEN-202611",
        "qty": 500,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 0
  },
  {
    "id": 33,
    "code": "AMLO-5MG-TAB",
    "name": "Amlodipine 5 mg",
    "generic_name": "Amlodipine",
    "form": "tablet",
    "strength": "5 mg",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 125,
    "schedule_type": "H",
    "barcode": "2800000000332",
    "active": 1,
    "category": "Cardiac / Blood Pressure",
    "pack_size": "Strip of 10",
    "on_hand": 500,
    "next_expiry": "2028-11-27",
    "batches": [
      {
        "id": 33,
        "batchNo": "OPEN-202611",
        "qty": 500,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 0
  },
  {
    "id": 96,
    "code": "AMLO5",
    "name": "Amlong 5",
    "generic_name": "Amlodipine",
    "form": "tablet",
    "strength": "5 mg",
    "manufacturer": "Micro Labs",
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 4.2,
    "purchase_price": 2.8,
    "unit_rate": 0,
    "reorder_level": 30,
    "schedule_type": "H",
    "barcode": "2800000000967",
    "active": 1,
    "category": null,
    "pack_size": null,
    "on_hand": 150,
    "next_expiry": "2028-05-27",
    "batches": [
      {
        "id": 96,
        "batchNo": "B096A",
        "qty": 150,
        "expiry": "2028-05-27",
        "mrp": 4.2
      }
    ],
    "sale_mrp": 4.2
  },
  {
    "id": 15,
    "code": "AMOX-SYR",
    "name": "Amoxicillin",
    "generic_name": "Amoxicillin",
    "form": "syrup",
    "strength": "",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 5,
    "schedule_type": "H",
    "barcode": "2800000000158",
    "active": 1,
    "category": "Antibiotics",
    "pack_size": "Bottle",
    "on_hand": 20,
    "next_expiry": "2028-11-27",
    "batches": [
      {
        "id": 15,
        "batchNo": "OPEN-202611",
        "qty": 20,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 0
  },
  {
    "id": 9,
    "code": "AMOXCLAV-625MG-TAB",
    "name": "Amoxicillin + Clavulanic Acid 625 mg",
    "generic_name": "Amoxicillin + Clavulanic Acid",
    "form": "tablet",
    "strength": "625 mg",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 125,
    "schedule_type": "H",
    "barcode": "2800000000097",
    "active": 1,
    "category": "Antibiotics",
    "pack_size": "Strip of 10",
    "on_hand": 500,
    "next_expiry": "2028-11-27",
    "batches": [
      {
        "id": 9,
        "batchNo": "OPEN-202611",
        "qty": 500,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 0
  },
  {
    "id": 8,
    "code": "AMOX-500MG-CAP",
    "name": "Amoxicillin 500 mg",
    "generic_name": "Amoxicillin",
    "form": "capsule",
    "strength": "500 mg",
    "manufacturer": null,
    "hsn": "3004",
    "tax_pct": 12,
    "mrp": 0,
    "purchase_price": 0,
    "unit_rate": 0,
    "reorder_level": 125,
    "schedule_type": "H",
    "barcode": "2800000000080",
    "active": 1,
    "category": "Antibiotics",
    "pack_size": "Strip of 10",
    "on_hand": 500,
    "next_expiry": "2028-11-27",
    "batches": [
      {
        "id": 8,
        "batchNo": "OPEN-202611",
        "qty": 500,
        "expiry": "2028-11-27",
        "mrp": 0
      }
    ],
    "sale_mrp": 0
  }
]
```

#### [TXN-053] POST /api/pharmacy/counter-sale (HTTP 201)
- **Module:** Pharmacy Formulary & Stock Dispensing
- **Test Case:** TC-PHM-002: Over-The-Counter (OTC) Direct Counter Sale
- **Actor Role:** `pharmacy` | **Latency:** 1240ms | **Result:** PASS
- **Request Payload:**
```json
{
  "customerName": "Walk-in OTC Buyer",
  "customerPhone": "9840199911",
  "paymentMode": "cash",
  "items": [
    {
      "drugId": 91,
      "qty": 2
    }
  ]
}
```
- **Response Body:**
```json
{
  "sale": {
    "id": 13,
    "bill_no": "PH261100031",
    "sale_type": "counter",
    "customer_name": "Walk-in OTC Buyer",
    "customer_phone": "919840199911",
    "rx_reference": null,
    "paid_amount": 4,
    "payment_mode": "cash",
    "payment_reference": null,
    "patient_id": null,
    "visit_id": null,
    "admission_id": null,
    "invoice_id": null,
    "gross": 3.93,
    "discount": 0,
    "tax": 0.47,
    "net": 4,
    "status": "active",
    "created_by": 6,
    "created_at": "2026-11-26 12:56:41",
    "round_off": -0.4,
    "customer_gstin": null,
    "customer_address": null,
    "branch_id": 1
  },
  "items": [
    {
      "id": 11,
      "sale_id": 13,
      "prescription_id": null,
      "drug_id": 91,
      "batch_id": 91,
      "drug_name": "Dolo 650",
      "batch_no": "B091A",
      "expiry_date": "2028-05-27",
      "qty": 2,
      "mrp": 2.2,
      "tax_pct": 12,
      "amount": 4.4,
      "hsn": "3004",
      "taxable": 3.93,
      "cgst": 0.24,
      "sgst": 0.23,
      "discount": 0
    }
  ],
  "balance": 0,
  "scheduledMedicines": []
}
```

#### [TXN-054] POST /api/billing/invoices (HTTP 201)
- **Module:** Central Billing, Discounts & Cash Desk
- **Test Case:** TC-BIL-001: Generate Patient Central Invoice & Add Chargeable Items
- **Actor Role:** `cashier` | **Latency:** 793ms | **Result:** PASS
- **Request Payload:**
```json
{
  "patientId": 42,
  "visitId": 32,
  "kind": "opd",
  "notes": "Outpatient clinical treatment invoice"
}
```
- **Response Body:**
```json
{
  "id": 23,
  "invoice_no": "INV261100050",
  "patient_id": 42,
  "visit_id": 32,
  "admission_id": null,
  "kind": "opd",
  "status": "active",
  "gross": 0,
  "discount": 0,
  "sliding_discount": 0,
  "assistance_covered": 0,
  "insurance_covered": 0,
  "tax": 0,
  "net": 0,
  "paid": 0,
  "balance": 0,
  "notes": "Outpatient clinical treatment invoice",
  "created_by": 7,
  "created_at": "2026-11-26 12:56:43",
  "closed_at": null,
  "bill_discount": 0,
  "bill_discount_reason": null,
  "branch_id": 1,
  "uhid": "SPD26000115",
  "first_name": "Fathima",
  "last_name": "Beevi",
  "phone": "919851571488",
  "whatsapp": "919851571488",
  "address": "44 Bazaar Street, Melapalayam",
  "age_years": 38,
  "gender": "female",
  "aadhaar_number": null,
  "doctor_code": "DOC01",
  "doctor_name": "Dr. S Mangayar Karasi",
  "visit_no": "OP261100039",
  "ip_no": null,
  "items": [],
  "payments": [],
  "plan": null,
  "exceptions": []
}
```

#### [TXN-055] POST /api/billing/invoices/23/items (HTTP 201)
- **Module:** Central Billing, Discounts & Cash Desk
- **Test Case:** TC-BIL-001: Generate Patient Central Invoice & Add Chargeable Items
- **Actor Role:** `cashier` | **Latency:** 990ms | **Result:** PASS
- **Request Payload:**
```json
{
  "description": "Dressing & Minor Wound Care",
  "unitPrice": 250,
  "qty": 1
}
```
- **Response Body:**
```json
{
  "id": 23,
  "invoice_no": "INV261100050",
  "patient_id": 42,
  "visit_id": 32,
  "admission_id": null,
  "kind": "opd",
  "status": "unpaid",
  "gross": 250,
  "discount": 0,
  "sliding_discount": 0,
  "assistance_covered": 0,
  "insurance_covered": 0,
  "tax": 0,
  "net": 250,
  "paid": 0,
  "balance": 250,
  "notes": "Outpatient clinical treatment invoice",
  "created_by": 7,
  "created_at": "2026-11-26 12:56:43",
  "closed_at": null,
  "bill_discount": 0,
  "bill_discount_reason": null,
  "branch_id": 1,
  "uhid": "SPD26000115",
  "first_name": "Fathima",
  "last_name": "Beevi",
  "phone": "919851571488",
  "whatsapp": "919851571488",
  "address": "44 Bazaar Street, Melapalayam",
  "age_years": 38,
  "gender": "female",
  "aadhaar_number": null,
  "doctor_code": "DOC01",
  "doctor_name": "Dr. S Mangayar Karasi",
  "visit_no": "OP261100039",
  "ip_no": null,
  "items": [
    {
      "id": 39,
      "invoice_id": 23,
      "ref_type": "service",
      "ref_id": null,
      "description": "Dressing & Minor Wound Care",
      "qty": 1,
      "unit_price": 250,
      "discount": 0,
      "tax_pct": 0,
      "amount": 250
    }
  ],
  "payments": [],
  "plan": null,
  "exceptions": []
}
```

#### [TXN-056] POST /api/billing/invoices/23/items (HTTP 201)
- **Module:** Central Billing, Discounts & Cash Desk
- **Test Case:** TC-BIL-001: Generate Patient Central Invoice & Add Chargeable Items
- **Actor Role:** `cashier` | **Latency:** 1171ms | **Result:** PASS
- **Request Payload:**
```json
{
  "description": "Nursing Care & Sterilization Consumables",
  "unitPrice": 150,
  "qty": 1
}
```
- **Response Body:**
```json
{
  "id": 23,
  "invoice_no": "INV261100050",
  "patient_id": 42,
  "visit_id": 32,
  "admission_id": null,
  "kind": "opd",
  "status": "unpaid",
  "gross": 400,
  "discount": 0,
  "sliding_discount": 0,
  "assistance_covered": 0,
  "insurance_covered": 0,
  "tax": 0,
  "net": 400,
  "paid": 0,
  "balance": 400,
  "notes": "Outpatient clinical treatment invoice",
  "created_by": 7,
  "created_at": "2026-11-26 12:56:43",
  "closed_at": null,
  "bill_discount": 0,
  "bill_discount_reason": null,
  "branch_id": 1,
  "uhid": "SPD26000115",
  "first_name": "Fathima",
  "last_name": "Beevi",
  "phone": "919851571488",
  "whatsapp": "919851571488",
  "address": "44 Bazaar Street, Melapalayam",
  "age_years": 38,
  "gender": "female",
  "aadhaar_number": null,
  "doctor_code": "DOC01",
  "doctor_name": "Dr. S Mangayar Karasi",
  "visit_no": "OP261100039",
  "ip_no": null,
  "items": [
    {
      "id": 39,
      "invoice_id": 23,
      "ref_type": "service",
      "ref_id": null,
      "description": "Dressing & Minor Wound Care",
      "qty": 1,
      "unit_price": 250,
      "discount": 0,
      "tax_pct": 0,
      "amount": 250
    },
    {
      "id": 40,
      "invoice_id": 23,
      "ref_type": "service",
      "ref_id": null,
      "description": "Nursing Care & Sterilization Consumables",
      "qty": 1,
      "unit_price": 150,
      "discount": 0,
      "tax_pct": 0,
      "amount": 150
    }
  ],
  "payments": [],
  "plan": null,
  "exceptions": []
}
```

#### [TXN-057] POST /api/billing/invoices/23/bill-discount (HTTP 200)
- **Module:** Central Billing, Discounts & Cash Desk
- **Test Case:** TC-BIL-002: Apply Sliding Scale Concession / Bill Discount
- **Actor Role:** `cashier` | **Latency:** 967ms | **Result:** PASS
- **Request Payload:**
```json
{
  "amount": 50,
  "reason": "Community health assistance rebate"
}
```
- **Response Body:**
```json
{
  "id": 23,
  "invoice_no": "INV261100050",
  "patient_id": 42,
  "visit_id": 32,
  "admission_id": null,
  "kind": "opd",
  "status": "unpaid",
  "gross": 400,
  "discount": 0,
  "sliding_discount": 0,
  "assistance_covered": 0,
  "insurance_covered": 0,
  "tax": 0,
  "net": 350,
  "paid": 0,
  "balance": 350,
  "notes": "Outpatient clinical treatment invoice",
  "created_by": 7,
  "created_at": "2026-11-26 12:56:43",
  "closed_at": null,
  "bill_discount": 50,
  "bill_discount_reason": "Community health assistance rebate",
  "branch_id": 1,
  "uhid": "SPD26000115",
  "first_name": "Fathima",
  "last_name": "Beevi",
  "phone": "919851571488",
  "whatsapp": "919851571488",
  "address": "44 Bazaar Street, Melapalayam",
  "age_years": 38,
  "gender": "female",
  "aadhaar_number": null,
  "doctor_code": "DOC01",
  "doctor_name": "Dr. S Mangayar Karasi",
  "visit_no": "OP261100039",
  "ip_no": null,
  "items": [
    {
      "id": 39,
      "invoice_id": 23,
      "ref_type": "service",
      "ref_id": null,
      "description": "Dressing & Minor Wound Care",
      "qty": 1,
      "unit_price": 250,
      "discount": 0,
      "tax_pct": 0,
      "amount": 250
    },
    {
      "id": 40,
      "invoice_id": 23,
      "ref_type": "service",
      "ref_id": null,
      "description": "Nursing Care & Sterilization Consumables",
      "qty": 1,
      "unit_price": 150,
      "discount": 0,
      "tax_pct": 0,
      "amount": 150
    }
  ],
  "payments": [],
  "plan": null,
  "exceptions": []
}
```

#### [TXN-058] POST /api/billing/invoices/23/payments (HTTP 201)
- **Module:** Central Billing, Discounts & Cash Desk
- **Test Case:** TC-BIL-003: Payment Settlement (UPI Settlement)
- **Actor Role:** `cashier` | **Latency:** 1451ms | **Result:** PASS
- **Request Payload:**
```json
{
  "amount": 350,
  "mode": "upi",
  "reference": "UPI-REF-998877"
}
```
- **Response Body:**
```json
{
  "receiptNo": "RCP261100033",
  "invoice": {
    "id": 23,
    "invoice_no": "INV261100050",
    "patient_id": 42,
    "visit_id": 32,
    "admission_id": null,
    "kind": "opd",
    "status": "paid",
    "gross": 400,
    "discount": 0,
    "sliding_discount": 0,
    "assistance_covered": 0,
    "insurance_covered": 0,
    "tax": 0,
    "net": 350,
    "paid": 350,
    "balance": 0,
    "notes": "Outpatient clinical treatment invoice",
    "created_by": 7,
    "created_at": "2026-11-26 12:56:43",
    "closed_at": "2026-11-26 12:56:47",
    "bill_discount": 50,
    "bill_discount_reason": "Community health assistance rebate",
    "branch_id": 1,
    "uhid": "SPD26000115",
    "first_name": "Fathima",
    "last_name": "Beevi",
    "phone": "919851571488",
    "whatsapp": "919851571488",
    "address": "44 Bazaar Street, Melapalayam",
    "age_years": 38,
    "gender": "female",
    "aadhaar_number": null,
    "doctor_code": "DOC01",
    "doctor_name": "Dr. S Mangayar Karasi",
    "visit_no": "OP261100039",
    "ip_no": null,
    "items": [
      {
        "id": 39,
        "invoice_id": 23,
        "ref_type": "service",
        "ref_id": null,
        "description": "Dressing & Minor Wound Care",
        "qty": 1,
        "unit_price": 250,
        "discount": 0,
        "tax_pct": 0,
        "amount": 250
      },
      {
        "id": 40,
        "invoice_id": 23,
        "ref_type": "service",
        "ref_id": null,
        "description": "Nursing Care & Sterilization Consumables",
        "qty": 1,
        "unit_price": 150,
        "discount": 0,
        "tax_pct": 0,
        "amount": 150
      }
    ],
    "payments": [
      {
        "id": 20,
        "receipt_no": "RCP261100033",
        "invoice_id": 23,
        "patient_id": 42,
        "amount": 350,
        "mode": "upi",
        "reference": "UPI-REF-998877",
        "notes": null,
        "received_by": 7,
        "paid_at": "2026-11-26 12:56:47",
        "branch_id": 1,
        "received_by_name": "Kavitha Cashier"
      }
    ],
    "plan": null,
    "exceptions": []
  }
}
```

#### [TXN-059] GET /api/billing/daybook?date=2026-11-26 (HTTP 200)
- **Module:** Central Billing, Discounts & Cash Desk
- **Test Case:** TC-BIL-004: Daily Daybook & Shift Revenue Balancing
- **Actor Role:** `cashier` | **Latency:** 390ms | **Result:** PASS
- **Response Body:**
```json
{
  "date": "2026-11-26",
  "byMode": [
    {
      "mode": "upi",
      "count": 1,
      "total": 350
    },
    {
      "mode": "cash",
      "count": 1,
      "total": 150
    }
  ],
  "total": 500,
  "byUser": [
    {
      "name": "Kavitha Cashier",
      "count": 2,
      "total": 500
    }
  ],
  "payments": [
    {
      "id": 20,
      "receipt_no": "RCP261100033",
      "invoice_id": 23,
      "patient_id": 42,
      "amount": 350,
      "mode": "upi",
      "reference": "UPI-REF-998877",
      "notes": null,
      "received_by": 7,
      "paid_at": "2026-11-26 12:56:47",
      "branch_id": 1,
      "invoice_no": "INV261100050",
      "uhid": "SPD26000115",
      "patient_name": "Fathima Beevi"
    },
    {
      "id": 19,
      "receipt_no": "RCP261100032",
      "invoice_id": 22,
      "patient_id": 42,
      "amount": 150,
      "mode": "cash",
      "reference": "CASH-OP-CONSULT",
      "notes": null,
      "received_by": 7,
      "paid_at": "2026-11-26 12:56:21",
      "branch_id": null,
      "invoice_no": "INV261100049",
      "uhid": "SPD26000115",
      "patient_name": "Fathima Beevi"
    }
  ]
}
```

#### [TXN-060] GET /api/ipd/wards (HTTP 200)
- **Module:** IPD In-Patient Management & Bed Allocation
- **Test Case:** TC-IPD-001: Bed Master & Available Bed Selection
- **Actor Role:** `ward` | **Latency:** 587ms | **Result:** PASS
- **Response Body:**
```json
{
  "wards": [
    {
      "id": 6,
      "code": "DC",
      "name": "Day Care",
      "kind": "daycare",
      "floor": "Ground",
      "active": 1,
      "beds": [
        {
          "id": 30,
          "ward_id": 6,
          "bed_no": "DC-01",
          "tariff_per_day": 700,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 31,
          "ward_id": 6,
          "bed_no": "DC-02",
          "tariff_per_day": 700,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 32,
          "ward_id": 6,
          "bed_no": "DC-03",
          "tariff_per_day": 700,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 33,
          "ward_id": 6,
          "bed_no": "DC-04",
          "tariff_per_day": 700,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        }
      ],
      "total": 4,
      "occupied": 0,
      "vacant": 4
    },
    {
      "id": 1,
      "code": "GW",
      "name": "General Ward",
      "kind": "general",
      "floor": "1st",
      "active": 1,
      "beds": [
        {
          "id": 1,
          "ward_id": 1,
          "bed_no": "GW-01",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 2,
          "ward_id": 1,
          "bed_no": "GW-02",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 3,
          "ward_id": 1,
          "bed_no": "GW-03",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 4,
          "ward_id": 1,
          "bed_no": "GW-04",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 5,
          "ward_id": 1,
          "bed_no": "GW-05",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 6,
          "ward_id": 1,
          "bed_no": "GW-06",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 7,
          "ward_id": 1,
          "bed_no": "GW-07",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 8,
          "ward_id": 1,
          "bed_no": "GW-08",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 9,
          "ward_id": 1,
          "bed_no": "GW-09",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 10,
          "ward_id": 1,
          "bed_no": "GW-10",
          "tariff_per_day": 900,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        }
      ],
      "total": 10,
      "occupied": 0,
      "vacant": 10
    },
    {
      "id": 5,
      "code": "ICU",
      "name": "Intensive Care Unit",
      "kind": "icu",
      "floor": "2nd",
      "active": 1,
      "beds": [
        {
          "id": 26,
          "ward_id": 5,
          "bed_no": "ICU-01",
          "tariff_per_day": 6500,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 27,
          "ward_id": 5,
          "bed_no": "ICU-02",
          "tariff_per_day": 6500,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 28,
          "ward_id": 5,
          "bed_no": "ICU-03",
          "tariff_per_day": 6500,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 29,
          "ward_id": 5,
          "bed_no": "ICU-04",
          "tariff_per_day": 6500,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        }
      ],
      "total": 4,
      "occupied": 0,
      "vacant": 4
    },
    {
      "id": 4,
      "code": "MAT",
      "name": "Maternity Ward",
      "kind": "maternity",
      "floor": "2nd",
      "active": 1,
      "beds": [
        {
          "id": 21,
          "ward_id": 4,
          "bed_no": "MAT-01",
          "tariff_per_day": 2200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 22,
          "ward_id": 4,
          "bed_no": "MAT-02",
          "tariff_per_day": 2200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 23,
          "ward_id": 4,
          "bed_no": "MAT-03",
          "tariff_per_day": 2200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 24,
          "ward_id": 4,
          "bed_no": "MAT-04",
          "tariff_per_day": 2200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 25,
          "ward_id": 4,
          "bed_no": "MAT-05",
          "tariff_per_day": 2200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        }
      ],
      "total": 5,
      "occupied": 0,
      "vacant": 5
    },
    {
      "id": 3,
      "code": "PR",
      "name": "Private Rooms",
      "kind": "private",
      "floor": "2nd",
      "active": 1,
      "beds": [
        {
          "id": 17,
          "ward_id": 3,
          "bed_no": "PR-01",
          "tariff_per_day": 3200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 18,
          "ward_id": 3,
          "bed_no": "PR-02",
          "tariff_per_day": 3200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 19,
          "ward_id": 3,
          "bed_no": "PR-03",
          "tariff_per_day": 3200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 20,
          "ward_id": 3,
          "bed_no": "PR-04",
          "tariff_per_day": 3200,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        }
      ],
      "total": 4,
      "occupied": 0,
      "vacant": 4
    },
    {
      "id": 2,
      "code": "SP",
      "name": "Semi-Private",
      "kind": "semi_private",
      "floor": "1st",
      "active": 1,
      "beds": [
        {
          "id": 11,
          "ward_id": 2,
          "bed_no": "SP-01",
          "tariff_per_day": 1800,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 12,
          "ward_id": 2,
          "bed_no": "SP-02",
          "tariff_per_day": 1800,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 13,
          "ward_id": 2,
          "bed_no": "SP-03",
          "tariff_per_day": 1800,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 14,
          "ward_id": 2,
          "bed_no": "SP-04",
          "tariff_per_day": 1800,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 15,
          "ward_id": 2,
          "bed_no": "SP-05",
          "tariff_per_day": 1800,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        },
        {
          "id": 16,
          "ward_id": 2,
          "bed_no": "SP-06",
          "tariff_per_day": 1800,
          "status": "vacant",
          "active": 1,
          "admission_id": null,
          "ip_no": null,
          "uhid": null,
          "patient_name": null,
          "admitted_at": null
        }
      ],
      "total": 6,
      "occupied": 0,
      "vacant": 6
    }
  ],
  "summary": {
    "total": 33,
    "occupied": 0,
    "vacant": 33,
    "occupancyPct": 0
  }
}
```

#### [TXN-061] POST /api/ipd/admissions (HTTP 201)
- **Module:** IPD In-Patient Management & Bed Allocation
- **Test Case:** TC-IPD-002: IPD Patient Admission & Bed Lock
- **Actor Role:** `ward` | **Latency:** 1572ms | **Result:** PASS
- **Request Payload:**
```json
{
  "patientId": 42,
  "doctorId": 31,
  "bedId": 1,
  "reason": "Severe gastroenteritis requiring IV rehydration",
  "provisionalDiagnosis": "Acute Gastroenteritis with moderate dehydration"
}
```
- **Response Body:**
```json
{
  "id": 7,
  "ip_no": "IP26110008",
  "patient_id": 42,
  "visit_id": null,
  "doctor_id": 31,
  "ward_id": 1,
  "bed_id": 1,
  "admission_type": "planned",
  "admitted_at": "2026-11-26 12:56:49",
  "reason": "Severe gastroenteritis requiring IV rehydration",
  "provisional_diagnosis": "Acute Gastroenteritis with moderate dehydration",
  "attendant_name": null,
  "attendant_phone": null,
  "status": "admitted",
  "discharged_at": null,
  "discharge_type": null,
  "final_diagnosis": null,
  "course_in_hospital": null,
  "discharge_advice": null,
  "discharge_medication": null,
  "follow_up_date": null,
  "discharged_by": null,
  "invoice_id": 24,
  "created_by": 8,
  "branch_id": null
}
```
- **Database Verification:** Verified bed ID 1 locked with status "occupied" in table beds on patient admission

#### [TXN-062] POST /api/ipd/admissions/7/notes (HTTP 201)
- **Module:** IPD In-Patient Management & Bed Allocation
- **Test Case:** TC-IPD-003: Doctor Ward Rounds & Nursing Observations
- **Actor Role:** `doctor` | **Latency:** 335ms | **Result:** PASS
- **Request Payload:**
```json
{
  "kind": "doctor_round",
  "note": "Patient hydrated, abdomen soft, bowel sounds normal. Discontinue IV fluids."
}
```
- **Response Body:**
```json
{
  "id": 5,
  "admission_id": 7,
  "note_type": "doctor_round",
  "note": "Patient hydrated, abdomen soft, bowel sounds normal. Discontinue IV fluids.",
  "created_by": 31,
  "created_at": "2026-11-26 12:56:51"
}
```

#### [TXN-063] POST /api/ipd/admissions/7/vitals (HTTP 201)
- **Module:** IPD In-Patient Management & Bed Allocation
- **Test Case:** TC-IPD-003: Doctor Ward Rounds & Nursing Observations
- **Actor Role:** `ward` | **Latency:** 345ms | **Result:** PASS
- **Request Payload:**
```json
{
  "bpSystolic": 118,
  "bpDiastolic": 76,
  "pulse": 70,
  "tempC": 37,
  "spo2": 98,
  "notes": "Routine evening observation"
}
```
- **Response Body:**
```json
{
  "id": 25,
  "visit_id": null,
  "admission_id": 7,
  "patient_id": 42,
  "height_cm": null,
  "weight_kg": null,
  "bmi": null,
  "temp_c": 37,
  "pulse": 70,
  "resp_rate": null,
  "bp_systolic": 118,
  "bp_diastolic": 76,
  "spo2": 98,
  "blood_sugar": null,
  "pain_score": null,
  "notes": "Routine evening observation",
  "recorded_by": 8,
  "recorded_at": "2026-11-26 12:56:51",
  "purpose": null,
  "amended_at": null,
  "amended_by": null
}
```

#### [TXN-064] POST /api/ipd/admissions/7/discharge (HTTP 200)
- **Module:** IPD In-Patient Management & Bed Allocation
- **Test Case:** TC-IPD-004: In-Patient Discharge & Bed Release
- **Actor Role:** `doctor` | **Latency:** 1572ms | **Result:** PASS
- **Request Payload:**
```json
{
  "dischargeSummary": "Recovered completely from gastroenteritis. Advised light diet.",
  "force": true
}
```
- **Response Body:**
```json
{
  "admission": {
    "id": 7,
    "ip_no": "IP26110008",
    "patient_id": 42,
    "visit_id": null,
    "doctor_id": 31,
    "ward_id": 1,
    "bed_id": 1,
    "admission_type": "planned",
    "admitted_at": "2026-11-26 12:56:49",
    "reason": "Severe gastroenteritis requiring IV rehydration",
    "provisional_diagnosis": "Acute Gastroenteritis with moderate dehydration",
    "attendant_name": null,
    "attendant_phone": null,
    "status": "discharged",
    "discharged_at": "2026-11-26 12:56:52",
    "discharge_type": "recovered",
    "final_diagnosis": null,
    "course_in_hospital": null,
    "discharge_advice": null,
    "discharge_medication": null,
    "follow_up_date": null,
    "discharged_by": 31,
    "invoice_id": 24,
    "created_by": 8,
    "branch_id": null
  },
  "days": 1,
  "invoice": null
}
```
- **Database Verification:** Verified bed ID 1 transitioned to "cleaning" for housekeeping upon patient discharge in table beds

#### [TXN-065] POST /api/insurance/policies (HTTP 201)
- **Module:** Insurance / TPA Pre-Authorization & Claims
- **Test Case:** TC-INS-001: Register Patient Insurance Policy
- **Actor Role:** `cashier` | **Latency:** 643ms | **Result:** PASS
- **Request Payload:**
```json
{
  "patientId": 42,
  "insurerId": 1,
  "policyNo": "POL-TN-814019",
  "sumInsured": 300000,
  "validFrom": "2025-01-01",
  "validTo": "2028-12-31"
}
```
- **Response Body:**
```json
{
  "id": 5,
  "patient_id": 42,
  "insurer_id": 1,
  "policy_no": "POL-TN-814019",
  "member_id": null,
  "card_number": null,
  "scheme": "retail",
  "policy_holder": null,
  "relationship": "self",
  "sum_insured": 300000,
  "sum_utilised": 0,
  "copay_pct": 0,
  "room_rent_limit": null,
  "valid_from": "2025-01-01",
  "valid_to": "2028-12-31",
  "waiting_till": null,
  "status": "active",
  "verified_at": null,
  "verified_by": null,
  "notes": null,
  "created_by": 7,
  "created_at": "2026-11-26 12:56:53"
}
```

#### [TXN-066] POST /api/insurance/policies/5/verify (HTTP 200)
- **Module:** Insurance / TPA Pre-Authorization & Claims
- **Test Case:** TC-INS-001: Register Patient Insurance Policy
- **Actor Role:** `cashier` | **Latency:** 330ms | **Result:** PASS
- **Request Payload:**
```json
{}
```
- **Response Body:**
```json
{
  "id": 5,
  "patient_id": 42,
  "insurer_id": 1,
  "policy_no": "POL-TN-814019",
  "member_id": null,
  "card_number": null,
  "scheme": "retail",
  "policy_holder": null,
  "relationship": "self",
  "sum_insured": 300000,
  "sum_utilised": 0,
  "copay_pct": 0,
  "room_rent_limit": null,
  "valid_from": "2025-01-01",
  "valid_to": "2028-12-31",
  "waiting_till": null,
  "status": "active",
  "verified_at": "2026-11-26 12:56:54",
  "verified_by": 7,
  "notes": null,
  "created_by": 7,
  "created_at": "2026-11-26 12:56:53"
}
```

#### [TXN-067] POST /api/insurance/preauths (HTTP 201)
- **Module:** Insurance / TPA Pre-Authorization & Claims
- **Test Case:** TC-INS-002: Submit Cashless Pre-Authorization Request
- **Actor Role:** `cashier` | **Latency:** 1633ms | **Result:** PASS
- **Request Payload:**
```json
{
  "policyId": 5,
  "admissionId": 7,
  "requestedAmount": 45000,
  "diagnosis": "Acute Gastroenteritis In-Patient Stay",
  "treatmentPlan": "Hospitalization and supportive care",
  "allowParallel": true
}
```
- **Response Body:**
```json
{
  "preauth": {
    "id": 5,
    "preauth_no": "PA26110001",
    "patient_id": 42,
    "policy_id": 5,
    "insurer_id": 1,
    "admission_id": 7,
    "visit_id": null,
    "doctor_id": null,
    "kind": "planned",
    "parent_id": null,
    "status": "draft",
    "icd_code": null,
    "diagnosis": "Acute Gastroenteritis In-Patient Stay",
    "procedure_name": null,
    "treatment_plan": "Hospitalization and supportive care",
    "clinical_notes": null,
    "past_history": null,
    "estimated_stay_days": null,
    "room_category": null,
    "requested_amount": 45000,
    "approved_amount": 0,
    "copay_amount": 0,
    "approval_no": null,
    "valid_till": null,
    "submitted_at": null,
    "decision_at": null,
    "reference_no": null,
    "rejection_reason": null,
    "remarks": null,
    "created_by": 7,
    "created_at": "2026-11-26 12:56:54",
    "uhid": "SPD26000115",
    "patient_name": "Fathima Beevi",
    "age_years": 38,
    "gender": "female",
    "phone": "919851571488",
    "insurer_name": "Medi Assist Insurance TPA",
    "insurer_kind": "tpa",
    "preauth_tat_hours": 6,
    "policy_no": "POL-TN-814019",
    "member_id": null,
    "sum_insured": 300000,
    "sum_utilised": 0,
    "copay_pct": 0,
    "room_rent_limit": null,
    "doctor_name": null,
    "ip_no": "IP26110008",
    "visit_no": null,
    "parent_no": null,
    "events": [
      {
        "id": 1,
        "preauth_id": 5,
        "event": "created",
        "detail": "Requested 45000",
        "amount": 45000,
        "actor_id": 7,
        "created_at": "2026-11-26 12:56:54",
        "actor_name": "Kavitha Cashier"
      }
    ],
    "documents": [
      {
        "id": 1,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Duly filled pre-authorisation form",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 2,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Insurance card / e-card copy",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 3,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Patient photo ID",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 4,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Doctor's clinical notes and treatment plan",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 5,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Investigation reports supporting the diagnosis",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 6,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Estimated cost breakdown",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      }
    ],
    "enhancements": []
  },
  "eligibility": {
    "policy": {
      "id": 5,
      "policyNo": "POL-TN-814019",
      "memberId": null,
      "insurer": "Medi Assist Insurance TPA",
      "insurerKind": "tpa",
      "administeredBy": null,
      "scheme": "retail",
      "patientName": "Fathima Beevi",
      "uhid": "SPD26000115",
      "status": "active",
      "validFrom": "2025-01-01",
      "validTo": "2028-12-31",
      "cashless": true,
      "verified": true,
      "preauthTatHours": 6,
      "settlementDays": 30
    },
    "sumInsured": 300000,
    "utilised": 0,
    "balance": 300000,
    "copayPct": 0,
    "roomRent": null,
    "estimate": 45000,
    "copayAmount": 0,
    "maxCashless": 45000,
    "patientBears": 0,
    "eligible": true,
    "blockers": [],
    "warnings": []
  }
}
```

#### [TXN-068] POST /api/insurance/preauths/5/submit (HTTP 200)
- **Module:** Insurance / TPA Pre-Authorization & Claims
- **Test Case:** TC-INS-003: Pre-Auth Submission and Approval Decision
- **Actor Role:** `cashier` | **Latency:** 730ms | **Result:** PASS
- **Request Payload:**
```json
{
  "referenceNo": "TPA-SUB-9001",
  "submitIncomplete": true
}
```
- **Response Body:**
```json
{
  "id": 5,
  "preauth_no": "PA26110001",
  "patient_id": 42,
  "policy_id": 5,
  "insurer_id": 1,
  "admission_id": 7,
  "visit_id": null,
  "doctor_id": null,
  "kind": "planned",
  "parent_id": null,
  "status": "submitted",
  "icd_code": null,
  "diagnosis": "Acute Gastroenteritis In-Patient Stay",
  "procedure_name": null,
  "treatment_plan": "Hospitalization and supportive care",
  "clinical_notes": null,
  "past_history": null,
  "estimated_stay_days": null,
  "room_category": null,
  "requested_amount": 45000,
  "approved_amount": 0,
  "copay_amount": 0,
  "approval_no": null,
  "valid_till": null,
  "submitted_at": "2026-11-26 12:56:56",
  "decision_at": null,
  "reference_no": "TPA-SUB-9001",
  "rejection_reason": null,
  "remarks": null,
  "created_by": 7,
  "created_at": "2026-11-26 12:56:54",
  "uhid": "SPD26000115",
  "patient_name": "Fathima Beevi",
  "age_years": 38,
  "gender": "female",
  "phone": "919851571488",
  "insurer_name": "Medi Assist Insurance TPA",
  "insurer_kind": "tpa",
  "preauth_tat_hours": 6,
  "policy_no": "POL-TN-814019",
  "member_id": null,
  "sum_insured": 300000,
  "sum_utilised": 0,
  "copay_pct": 0,
  "room_rent_limit": null,
  "doctor_name": null,
  "ip_no": "IP26110008",
  "visit_no": null,
  "parent_no": null,
  "events": [
    {
      "id": 1,
      "preauth_id": 5,
      "event": "created",
      "detail": "Requested 45000",
      "amount": 45000,
      "actor_id": 7,
      "created_at": "2026-11-26 12:56:54",
      "actor_name": "Kavitha Cashier"
    },
    {
      "id": 2,
      "preauth_id": 5,
      "event": "submitted",
      "detail": "Sent to the insurer",
      "amount": 0,
      "actor_id": 7,
      "created_at": "2026-11-26 12:56:56",
      "actor_name": "Kavitha Cashier"
    }
  ],
  "documents": [
    {
      "id": 1,
      "preauth_id": 5,
      "claim_id": null,
      "doc_type": "Duly filled pre-authorisation form",
      "reference": null,
      "provided": 0,
      "notes": null,
      "recorded_by": 7,
      "created_at": "2026-11-26 12:56:55"
    },
    {
      "id": 2,
      "preauth_id": 5,
      "claim_id": null,
      "doc_type": "Insurance card / e-card copy",
      "reference": null,
      "provided": 0,
      "notes": null,
      "recorded_by": 7,
      "created_at": "2026-11-26 12:56:55"
    },
    {
      "id": 3,
      "preauth_id": 5,
      "claim_id": null,
      "doc_type": "Patient photo ID",
      "reference": null,
      "provided": 0,
      "notes": null,
      "recorded_by": 7,
      "created_at": "2026-11-26 12:56:55"
    },
    {
      "id": 4,
      "preauth_id": 5,
      "claim_id": null,
      "doc_type": "Doctor's clinical notes and treatment plan",
      "reference": null,
      "provided": 0,
      "notes": null,
      "recorded_by": 7,
      "created_at": "2026-11-26 12:56:55"
    },
    {
      "id": 5,
      "preauth_id": 5,
      "claim_id": null,
      "doc_type": "Investigation reports supporting the diagnosis",
      "reference": null,
      "provided": 0,
      "notes": null,
      "recorded_by": 7,
      "created_at": "2026-11-26 12:56:55"
    },
    {
      "id": 6,
      "preauth_id": 5,
      "claim_id": null,
      "doc_type": "Estimated cost breakdown",
      "reference": null,
      "provided": 0,
      "notes": null,
      "recorded_by": 7,
      "created_at": "2026-11-26 12:56:55"
    }
  ],
  "enhancements": []
}
```

#### [TXN-069] POST /api/insurance/preauths/5/decision (HTTP 200)
- **Module:** Insurance / TPA Pre-Authorization & Claims
- **Test Case:** TC-INS-003: Pre-Auth Submission and Approval Decision
- **Actor Role:** `cashier` | **Latency:** 1985ms | **Result:** PASS
- **Request Payload:**
```json
{
  "decision": "approved",
  "approvedAmount": 40000,
  "approvalNo": "AUTH-MED-8899",
  "remarks": "Approved with standard co-pay deduction"
}
```
- **Response Body:**
```json
{
  "preauth": {
    "id": 5,
    "preauth_no": "PA26110001",
    "patient_id": 42,
    "policy_id": 5,
    "insurer_id": 1,
    "admission_id": 7,
    "visit_id": null,
    "doctor_id": null,
    "kind": "planned",
    "parent_id": null,
    "status": "approved",
    "icd_code": null,
    "diagnosis": "Acute Gastroenteritis In-Patient Stay",
    "procedure_name": null,
    "treatment_plan": "Hospitalization and supportive care",
    "clinical_notes": null,
    "past_history": null,
    "estimated_stay_days": null,
    "room_category": null,
    "requested_amount": 45000,
    "approved_amount": 40000,
    "copay_amount": 0,
    "approval_no": "AUTH-MED-8899",
    "valid_till": null,
    "submitted_at": "2026-11-26 12:56:56",
    "decision_at": "2026-11-26 12:56:57",
    "reference_no": "TPA-SUB-9001",
    "rejection_reason": null,
    "remarks": "Approved with standard co-pay deduction",
    "created_by": 7,
    "created_at": "2026-11-26 12:56:54",
    "uhid": "SPD26000115",
    "patient_name": "Fathima Beevi",
    "age_years": 38,
    "gender": "female",
    "phone": "919851571488",
    "insurer_name": "Medi Assist Insurance TPA",
    "insurer_kind": "tpa",
    "preauth_tat_hours": 6,
    "policy_no": "POL-TN-814019",
    "member_id": null,
    "sum_insured": 300000,
    "sum_utilised": 0,
    "copay_pct": 0,
    "room_rent_limit": null,
    "doctor_name": null,
    "ip_no": "IP26110008",
    "visit_no": null,
    "parent_no": null,
    "events": [
      {
        "id": 1,
        "preauth_id": 5,
        "event": "created",
        "detail": "Requested 45000",
        "amount": 45000,
        "actor_id": 7,
        "created_at": "2026-11-26 12:56:54",
        "actor_name": "Kavitha Cashier"
      },
      {
        "id": 2,
        "preauth_id": 5,
        "event": "submitted",
        "detail": "Sent to the insurer",
        "amount": 0,
        "actor_id": 7,
        "created_at": "2026-11-26 12:56:56",
        "actor_name": "Kavitha Cashier"
      },
      {
        "id": 3,
        "preauth_id": 5,
        "event": "approved",
        "detail": "Approved 40000 · approval AUTH-MED-8899",
        "amount": 40000,
        "actor_id": 7,
        "created_at": "2026-11-26 12:56:57",
        "actor_name": "Kavitha Cashier"
      }
    ],
    "documents": [
      {
        "id": 1,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Duly filled pre-authorisation form",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 2,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Insurance card / e-card copy",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 3,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Patient photo ID",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 4,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Doctor's clinical notes and treatment plan",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 5,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Investigation reports supporting the diagnosis",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      },
      {
        "id": 6,
        "preauth_id": 5,
        "claim_id": null,
        "doc_type": "Estimated cost breakdown",
        "reference": null,
        "provided": 0,
        "notes": null,
        "recorded_by": 7,
        "created_at": "2026-11-26 12:56:55"
      }
    ],
    "enhancements": []
  },
  "invoice": {
    "id": 24,
    "invoice_no": "INV261100051",
    "patient_id": 42,
    "visit_id": null,
    "admission_id": 7,
    "kind": "ipd",
    "status": "paid",
    "gross": 900,
    "discount": 0,
    "sliding_discount": 0,
    "assistance_covered": 0,
    "insurance_covered": 40000,
    "tax": 0,
    "net": 0,
    "paid": 0,
    "balance": 0,
    "notes": null,
    "created_by": 8,
    "created_at": "2026-11-26 12:56:50",
    "closed_at": "2026-11-26 12:56:57",
    "bill_discount": 0,
    "bill_discount_reason": null,
    "branch_id": null
  }
}
```

#### [TXN-070] POST /api/consumables (HTTP 201)
- **Module:** Consumables Store Inventory & Stock Movements
- **Test Case:** TC-CON-001: Register Consumable Item with Reorder Threshold
- **Actor Role:** `admin` | **Latency:** 601ms | **Result:** PASS
- **Request Payload:**
```json
{
  "name": "Auto-Sterile Gauze Roll 9342",
  "area": "LAB",
  "unit": "Pack of 10",
  "indentQty": 100,
  "reorderAt": 20
}
```
- **Response Body:**
```json
{
  "id": 357,
  "code": "LAB-C001",
  "name": "Auto-Sterile Gauze Roll 9342",
  "description": null,
  "area": "LAB",
  "unit": "Pack of 10",
  "indent_qty": 100,
  "reorder_at": 20,
  "seeded": 0,
  "active": 1,
  "sort_order": 2530,
  "created_by": 1,
  "created_at": "2026-11-26 12:56:58",
  "area_label": "Laboratory / sample collection",
  "area_sort": 12,
  "on_hand": 0,
  "taken_in": 0,
  "used": 0,
  "issued": 0,
  "wasted": 0,
  "counted_adjust": 0,
  "reorder_level": 20,
  "last_moved": null,
  "movements": 0
}
```

#### [TXN-071] POST /api/consumables/357/movements (HTTP 201)
- **Module:** Consumables Store Inventory & Stock Movements
- **Test Case:** TC-CON-002: Inward Stock Receipt Movement
- **Actor Role:** `admin` | **Latency:** 477ms | **Result:** PASS
- **Request Payload:**
```json
{
  "kind": "receipt",
  "qty": 50,
  "movedOn": "2026-11-26",
  "supplier": "Tamil Nadu Medical Supplies Ltd",
  "invoiceNo": "SUP-INV-7711",
  "unitCost": 120
}
```
- **Response Body:**
```json
{
  "id": 357,
  "code": "LAB-C001",
  "name": "Auto-Sterile Gauze Roll 9342",
  "description": null,
  "area": "LAB",
  "unit": "Pack of 10",
  "indent_qty": 100,
  "reorder_at": 20,
  "seeded": 0,
  "active": 1,
  "sort_order": 2530,
  "created_by": 1,
  "created_at": "2026-11-26 12:56:58",
  "area_label": "Laboratory / sample collection",
  "area_sort": 12,
  "on_hand": 50,
  "taken_in": 50,
  "used": 0,
  "issued": 0,
  "wasted": 0,
  "counted_adjust": 0,
  "reorder_level": 20,
  "last_moved": "2026-11-26",
  "movements": 1,
  "history": [
    {
      "id": 15,
      "item_id": 357,
      "kind": "receipt",
      "qty": 50,
      "moved_on": "2026-11-26",
      "supplier": "Tamil Nadu Medical Supplies Ltd",
      "invoice_no": "SUP-INV-7711",
      "unit_cost": 120,
      "issued_to": null,
      "reason": null,
      "notes": null,
      "created_by": 1,
      "created_at": "2026-11-26 12:56:59",
      "by_name": "System Administrator"
    }
  ],
  "movementId": 15,
  "applied": 50
}
```

#### [TXN-072] GET /api/consumables/357 (HTTP 200)
- **Module:** Consumables Store Inventory & Stock Movements
- **Test Case:** TC-CON-002: Inward Stock Receipt Movement
- **Actor Role:** `admin` | **Latency:** 480ms | **Result:** PASS
- **Response Body:**
```json
{
  "id": 357,
  "code": "LAB-C001",
  "name": "Auto-Sterile Gauze Roll 9342",
  "description": null,
  "area": "LAB",
  "unit": "Pack of 10",
  "indent_qty": 100,
  "reorder_at": 20,
  "seeded": 0,
  "active": 1,
  "sort_order": 2530,
  "created_by": 1,
  "created_at": "2026-11-26 12:56:58",
  "area_label": "Laboratory / sample collection",
  "area_sort": 12,
  "on_hand": 50,
  "taken_in": 50,
  "used": 0,
  "issued": 0,
  "wasted": 0,
  "counted_adjust": 0,
  "reorder_level": 20,
  "last_moved": "2026-11-26",
  "movements": 1,
  "history": [
    {
      "id": 15,
      "item_id": 357,
      "kind": "receipt",
      "qty": 50,
      "moved_on": "2026-11-26",
      "supplier": "Tamil Nadu Medical Supplies Ltd",
      "invoice_no": "SUP-INV-7711",
      "unit_cost": 120,
      "issued_to": null,
      "reason": null,
      "notes": null,
      "created_by": 1,
      "created_at": "2026-11-26 12:56:59",
      "by_name": "System Administrator"
    }
  ]
}
```

#### [TXN-073] POST /api/consumables/357/movements (HTTP 201)
- **Module:** Consumables Store Inventory & Stock Movements
- **Test Case:** TC-CON-003: Outward Stock Issue Movement & Real-time Balance
- **Actor Role:** `admin` | **Latency:** 467ms | **Result:** PASS
- **Request Payload:**
```json
{
  "kind": "issue",
  "qty": 15,
  "movedOn": "2026-11-26",
  "issuedTo": "OPD Minor Procedure Room"
}
```
- **Response Body:**
```json
{
  "id": 357,
  "code": "LAB-C001",
  "name": "Auto-Sterile Gauze Roll 9342",
  "description": null,
  "area": "LAB",
  "unit": "Pack of 10",
  "indent_qty": 100,
  "reorder_at": 20,
  "seeded": 0,
  "active": 1,
  "sort_order": 2530,
  "created_by": 1,
  "created_at": "2026-11-26 12:56:58",
  "area_label": "Laboratory / sample collection",
  "area_sort": 12,
  "on_hand": 35,
  "taken_in": 50,
  "used": 15,
  "issued": 15,
  "wasted": 0,
  "counted_adjust": 0,
  "reorder_level": 20,
  "last_moved": "2026-11-26",
  "movements": 2,
  "history": [
    {
      "id": 16,
      "item_id": 357,
      "kind": "issue",
      "qty": -15,
      "moved_on": "2026-11-26",
      "supplier": null,
      "invoice_no": null,
      "unit_cost": null,
      "issued_to": "OPD Minor Procedure Room",
      "reason": null,
      "notes": null,
      "created_by": 1,
      "created_at": "2026-11-26 12:57:00",
      "by_name": "System Administrator"
    },
    {
      "id": 15,
      "item_id": 357,
      "kind": "receipt",
      "qty": 50,
      "moved_on": "2026-11-26",
      "supplier": "Tamil Nadu Medical Supplies Ltd",
      "invoice_no": "SUP-INV-7711",
      "unit_cost": 120,
      "issued_to": null,
      "reason": null,
      "notes": null,
      "created_by": 1,
      "created_at": "2026-11-26 12:56:59",
      "by_name": "System Administrator"
    }
  ],
  "movementId": 16,
  "applied": -15
}
```

#### [TXN-074] GET /api/consumables/357 (HTTP 200)
- **Module:** Consumables Store Inventory & Stock Movements
- **Test Case:** TC-CON-003: Outward Stock Issue Movement & Real-time Balance
- **Actor Role:** `admin` | **Latency:** 267ms | **Result:** PASS
- **Response Body:**
```json
{
  "id": 357,
  "code": "LAB-C001",
  "name": "Auto-Sterile Gauze Roll 9342",
  "description": null,
  "area": "LAB",
  "unit": "Pack of 10",
  "indent_qty": 100,
  "reorder_at": 20,
  "seeded": 0,
  "active": 1,
  "sort_order": 2530,
  "created_by": 1,
  "created_at": "2026-11-26 12:56:58",
  "area_label": "Laboratory / sample collection",
  "area_sort": 12,
  "on_hand": 35,
  "taken_in": 50,
  "used": 15,
  "issued": 15,
  "wasted": 0,
  "counted_adjust": 0,
  "reorder_level": 20,
  "last_moved": "2026-11-26",
  "movements": 2,
  "history": [
    {
      "id": 16,
      "item_id": 357,
      "kind": "issue",
      "qty": -15,
      "moved_on": "2026-11-26",
      "supplier": null,
      "invoice_no": null,
      "unit_cost": null,
      "issued_to": "OPD Minor Procedure Room",
      "reason": null,
      "notes": null,
      "created_by": 1,
      "created_at": "2026-11-26 12:57:00",
      "by_name": "System Administrator"
    },
    {
      "id": 15,
      "item_id": 357,
      "kind": "receipt",
      "qty": 50,
      "moved_on": "2026-11-26",
      "supplier": "Tamil Nadu Medical Supplies Ltd",
      "invoice_no": "SUP-INV-7711",
      "unit_cost": 120,
      "issued_to": null,
      "reason": null,
      "notes": null,
      "created_by": 1,
      "created_at": "2026-11-26 12:56:59",
      "by_name": "System Administrator"
    }
  ]
}
```

#### [TXN-075] GET /api/expenses/categories (HTTP 200)
- **Module:** Clinic Expense Book & Settlement
- **Test Case:** TC-EXP-001: Expense Category & Line Item Creation
- **Actor Role:** `admin` | **Latency:** 272ms | **Result:** PASS
- **Response Body:**
```json
{
  "groups": [
    {
      "key": "setup",
      "label": "Setup and pre-opening",
      "sort": 1,
      "note": "What it cost to build and open the clinic. An investment, not a cost of this month.",
      "categories": [
        {
          "id": 1,
          "code": "SETUP-BUILD",
          "name": "Building and fit-out",
          "cost_group": "setup",
          "nature": "capital",
          "report_line": null,
          "default_department": "common",
          "cash_category": "Building & fit-out",
          "is_direct": 0,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 10,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 11,
          "used": 0,
          "items": [
            {
              "id": 1,
              "category_id": 1,
              "name": "Civil works",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 2,
              "category_id": 1,
              "name": "Interiors",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 3,
              "category_id": 1,
              "name": "Flooring",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 4,
              "category_id": 1,
              "name": "Partitions",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 5,
              "category_id": 1,
              "name": "Electrical work",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 6,
              "category_id": 1,
              "name": "Plumbing",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 7,
              "category_id": 1,
              "name": "Air conditioning",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 8,
              "category_id": 1,
              "name": "Lift",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 9,
              "category_id": 1,
              "name": "Fire safety systems",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 10,
              "category_id": 1,
              "name": "X-ray room shielding",
              "seeded": 1,
              "active": 1,
              "sort_order": 100,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 11,
              "category_id": 1,
              "name": "Permanent signage",
              "seeded": 1,
              "active": 1,
              "sort_order": 110,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 2,
          "code": "SETUP-EQUIP",
          "name": "Medical equipment",
          "cost_group": "setup",
          "nature": "capital",
          "report_line": null,
          "default_department": "common",
          "cash_category": "Equipment purchase",
          "is_direct": 0,
          "is_fixed": 0,
          "note": "Record delivery, installation and commissioning against the purchase they belong to.",
          "seeded": 1,
          "active": 1,
          "sort_order": 20,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 9,
          "used": 0,
          "items": [
            {
              "id": 12,
              "category_id": 2,
              "name": "X-ray unit",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 13,
              "category_id": 2,
              "name": "Ultrasound",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 14,
              "category_id": 2,
              "name": "ECG machine",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 15,
              "category_id": 2,
              "name": "Laboratory analysers",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 16,
              "category_id": 2,
              "name": "Patient beds",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 17,
              "category_id": 2,
              "name": "Monitors",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 18,
              "category_id": 2,
              "name": "Sterilisers",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 19,
              "category_id": 2,
              "name": "Emergency equipment",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 20,
              "category_id": 2,
              "name": "Delivery, installation and commissioning",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 3,
          "code": "SETUP-FURN",
          "name": "Furniture and IT hardware",
          "cost_group": "setup",
          "nature": "capital",
          "report_line": null,
          "default_department": "common",
          "cash_category": "Furniture & IT hardware",
          "is_direct": 0,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 30,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 9,
          "used": 0,
          "items": [
            {
              "id": 21,
              "category_id": 3,
              "name": "Desks",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 22,
              "category_id": 3,
              "name": "Chairs",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 23,
              "category_id": 3,
              "name": "Storage",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 24,
              "category_id": 3,
              "name": "Computers",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 25,
              "category_id": 3,
              "name": "Printers",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 26,
              "category_id": 3,
              "name": "CCTV",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 27,
              "category_id": 3,
              "name": "Networking",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 28,
              "category_id": 3,
              "name": "Token machines",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 29,
              "category_id": 3,
              "name": "Display screens",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 4,
          "code": "SETUP-OPEN",
          "name": "Pre-opening and inauguration",
          "cost_group": "setup",
          "nature": "capital",
          "report_line": null,
          "default_department": "common",
          "cash_category": "Pre-opening & inauguration",
          "is_direct": 0,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 40,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 8,
          "used": 0,
          "items": [
            {
              "id": 30,
              "category_id": 4,
              "name": "Initial recruitment",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 31,
              "category_id": 4,
              "name": "Staff training",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 32,
              "category_id": 4,
              "name": "Trial runs",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 33,
              "category_id": 4,
              "name": "Opening publicity",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 34,
              "category_id": 4,
              "name": "Invitations",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 35,
              "category_id": 4,
              "name": "Event arrangements",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 36,
              "category_id": 4,
              "name": "Refreshments",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 37,
              "category_id": 4,
              "name": "Gifts",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        }
      ]
    },
    {
      "key": "operating",
      "label": "Monthly operating costs",
      "sort": 2,
      "note": "The cost of being open. These make up the operating subtotal.",
      "categories": [
        {
          "id": 5,
          "code": "OP-DOCTOR",
          "name": "Doctors and consultants",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "doctorPayout",
          "default_department": "opd",
          "cash_category": "Doctor fees & honorarium",
          "is_direct": 1,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 50,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 7,
          "used": 0,
          "items": [
            {
              "id": 38,
              "category_id": 5,
              "name": "Doctor salaries",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 39,
              "category_id": 5,
              "name": "Visiting consultant fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 40,
              "category_id": 5,
              "name": "Session fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 41,
              "category_id": 5,
              "name": "Consultation payments",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 42,
              "category_id": 5,
              "name": "Procedure payments",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 43,
              "category_id": 5,
              "name": "On-call fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 44,
              "category_id": 5,
              "name": "Substitute doctors",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 6,
          "code": "OP-CLINSTAFF",
          "name": "Clinical staff payroll",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "payroll",
          "default_department": "common",
          "cash_category": "Salaries & wages",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 60,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 11,
          "used": 0,
          "items": [
            {
              "id": 45,
              "category_id": 6,
              "name": "Nurses",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 46,
              "category_id": 6,
              "name": "Lab technicians",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 47,
              "category_id": 6,
              "name": "Radiographers",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 48,
              "category_id": 6,
              "name": "Pharmacists",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 49,
              "category_id": 6,
              "name": "Phlebotomists",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 50,
              "category_id": 6,
              "name": "Clinical assistants",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 51,
              "category_id": 6,
              "name": "Overtime",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 52,
              "category_id": 6,
              "name": "Night duty allowance",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 53,
              "category_id": 6,
              "name": "Other allowances",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 54,
              "category_id": 6,
              "name": "Employer contributions (PF / ESI)",
              "seeded": 1,
              "active": 1,
              "sort_order": 100,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 55,
              "category_id": 6,
              "name": "Temporary cover",
              "seeded": 1,
              "active": 1,
              "sort_order": 110,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 7,
          "code": "OP-ADMINSTAFF",
          "name": "Admin and support payroll",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "payroll",
          "default_department": "common",
          "cash_category": "Salaries & wages",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 70,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 13,
          "used": 0,
          "items": [
            {
              "id": 56,
              "category_id": 7,
              "name": "Administration",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 57,
              "category_id": 7,
              "name": "Reception",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 58,
              "category_id": 7,
              "name": "Billing",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 59,
              "category_id": 7,
              "name": "Accounts",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 60,
              "category_id": 7,
              "name": "Security",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 61,
              "category_id": 7,
              "name": "Housekeeping staff",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 62,
              "category_id": 7,
              "name": "Maintenance staff",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 63,
              "category_id": 7,
              "name": "Drivers",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 64,
              "category_id": 7,
              "name": "Allowances",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 65,
              "category_id": 7,
              "name": "Employer contributions (PF / ESI)",
              "seeded": 1,
              "active": 1,
              "sort_order": 100,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 66,
              "category_id": 7,
              "name": "Agency charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 110,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 67,
              "category_id": 7,
              "name": "Uniforms",
              "seeded": 1,
              "active": 1,
              "sort_order": 120,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 68,
              "category_id": 7,
              "name": "Staff training",
              "seeded": 1,
              "active": 1,
              "sort_order": 130,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 8,
          "code": "OP-OPD",
          "name": "OPD, treatment and day care",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "medicinesConsumed",
          "default_department": "treatment",
          "cash_category": "Treatment consumables",
          "is_direct": 1,
          "is_fixed": 0,
          "note": "What is used on patients here, not what the pharmacy sells over its counter.",
          "seeded": 1,
          "active": 1,
          "sort_order": 80,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 11,
          "used": 0,
          "items": [
            {
              "id": 69,
              "category_id": 8,
              "name": "Gloves",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 70,
              "category_id": 8,
              "name": "Masks",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 71,
              "category_id": 8,
              "name": "Syringes",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 72,
              "category_id": 8,
              "name": "Needles",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 73,
              "category_id": 8,
              "name": "Dressings",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 74,
              "category_id": 8,
              "name": "IV sets",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 75,
              "category_id": 8,
              "name": "Cannulas",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 76,
              "category_id": 8,
              "name": "Other disposables",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 77,
              "category_id": 8,
              "name": "Medicines used in treatment",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 78,
              "category_id": 8,
              "name": "Oxygen",
              "seeded": 1,
              "active": 1,
              "sort_order": 100,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 79,
              "category_id": 8,
              "name": "Emergency trolley replenishment",
              "seeded": 1,
              "active": 1,
              "sort_order": 110,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 9,
          "code": "OP-LAB",
          "name": "Laboratory",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "medicinesConsumed",
          "default_department": "laboratory",
          "cash_category": "Lab reagents & kits",
          "is_direct": 1,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 90,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 12,
          "used": 0,
          "items": [
            {
              "id": 80,
              "category_id": 9,
              "name": "Reagents",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 81,
              "category_id": 9,
              "name": "Test kits",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 82,
              "category_id": 9,
              "name": "Sample tubes",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 83,
              "category_id": 9,
              "name": "Controls",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 84,
              "category_id": 9,
              "name": "Calibrators",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 85,
              "category_id": 9,
              "name": "Slides",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 86,
              "category_id": 9,
              "name": "Pipette tips",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 87,
              "category_id": 9,
              "name": "Repeat tests",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 88,
              "category_id": 9,
              "name": "Quality checks",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 89,
              "category_id": 9,
              "name": "Analyser rentals",
              "seeded": 1,
              "active": 1,
              "sort_order": 100,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 90,
              "category_id": 9,
              "name": "Outsourced tests",
              "seeded": 1,
              "active": 1,
              "sort_order": 110,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 91,
              "category_id": 9,
              "name": "Sample courier charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 120,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 10,
          "code": "OP-RAD",
          "name": "Radiology and ECG",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "medicinesConsumed",
          "default_department": "radiology",
          "cash_category": "Radiology & ECG supplies",
          "is_direct": 1,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 100,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 7,
          "used": 0,
          "items": [
            {
              "id": 92,
              "category_id": 10,
              "name": "X-ray film and printing supplies",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 93,
              "category_id": 10,
              "name": "Ultrasound gel",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 94,
              "category_id": 10,
              "name": "ECG electrodes",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 95,
              "category_id": 10,
              "name": "ECG paper",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 96,
              "category_id": 10,
              "name": "Outsourced reporting",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 97,
              "category_id": 10,
              "name": "Equipment rentals",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 98,
              "category_id": 10,
              "name": "Radiation monitoring (TLD badges)",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 11,
          "code": "OP-PHARM",
          "name": "Pharmacy",
          "cost_group": "operating",
          "nature": "stock",
          "report_line": null,
          "default_department": "pharmacy",
          "cash_category": "Medicines & consumables",
          "is_direct": 0,
          "is_fixed": 0,
          "note": "The cost of a medicine sold is taken from the batch it left, so a purchase booked here is a stock movement and not a second cost. Supplier returns and credits are money in.",
          "seeded": 1,
          "active": 1,
          "sort_order": 110,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 5,
          "used": 0,
          "items": [
            {
              "id": 99,
              "category_id": 11,
              "name": "Medicines purchased for resale",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 100,
              "category_id": 11,
              "name": "Dispensing and packaging supplies",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 101,
              "category_id": 11,
              "name": "Expired stock",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 102,
              "category_id": 11,
              "name": "Damaged stock",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 103,
              "category_id": 11,
              "name": "Shortages",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 12,
          "code": "OP-HOME",
          "name": "Home sample collection",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "medicinesConsumed",
          "default_department": "home_collection",
          "cash_category": "Home collection costs",
          "is_direct": 1,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 120,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 7,
          "used": 0,
          "items": [
            {
              "id": 104,
              "category_id": 12,
              "name": "Collection staff fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 105,
              "category_id": 12,
              "name": "Travel",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 106,
              "category_id": 12,
              "name": "Fuel",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 107,
              "category_id": 12,
              "name": "Collection kits",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 108,
              "category_id": 12,
              "name": "Specimen bags",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 109,
              "category_id": 12,
              "name": "Cold packs",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 110,
              "category_id": 12,
              "name": "Courier charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 13,
          "code": "OP-AMB",
          "name": "Ambulance and patient transport",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Ambulance & transport",
          "is_direct": 0,
          "is_fixed": 0,
          "note": "Driver wages belong under admin and support payroll.",
          "seeded": 1,
          "active": 1,
          "sort_order": 130,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 5,
          "used": 0,
          "items": [
            {
              "id": 111,
              "category_id": 13,
              "name": "Hired ambulance charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 112,
              "category_id": 13,
              "name": "Fuel",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 113,
              "category_id": 13,
              "name": "Servicing",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 114,
              "category_id": 13,
              "name": "Insurance",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 115,
              "category_id": 13,
              "name": "Cleaning",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 14,
          "code": "OP-RENT",
          "name": "Rent and premises charges",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "rentUtilities",
          "default_department": "common",
          "cash_category": "Rent",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 140,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 3,
          "used": 0,
          "items": [
            {
              "id": 116,
              "category_id": 14,
              "name": "Building rent",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 117,
              "category_id": 14,
              "name": "Common area charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 118,
              "category_id": 14,
              "name": "Other recurring premises charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 15,
          "code": "OP-UTIL",
          "name": "Utilities and fuel",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "rentUtilities",
          "default_department": "common",
          "cash_category": "Electricity & water",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 150,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 6,
          "used": 0,
          "items": [
            {
              "id": 119,
              "category_id": 15,
              "name": "Electricity",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 120,
              "category_id": 15,
              "name": "Water",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 121,
              "category_id": 15,
              "name": "Internet",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 122,
              "category_id": 15,
              "name": "Telephone",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 123,
              "category_id": 15,
              "name": "Generator diesel",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 124,
              "category_id": 15,
              "name": "Backup power running costs",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 16,
          "code": "OP-CLEAN",
          "name": "Cleaning, laundry and infection control",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Housekeeping & security",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 160,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 8,
          "used": 0,
          "items": [
            {
              "id": 125,
              "category_id": 16,
              "name": "Cleaning contract",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 126,
              "category_id": 16,
              "name": "Cleaning supplies",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 127,
              "category_id": 16,
              "name": "Disinfectants",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 128,
              "category_id": 16,
              "name": "Sanitizers",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 129,
              "category_id": 16,
              "name": "Linen washing",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 130,
              "category_id": 16,
              "name": "Pest control",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 131,
              "category_id": 16,
              "name": "Sterilization supplies",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 132,
              "category_id": 16,
              "name": "Infection control checks",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 17,
          "code": "OP-WASTE",
          "name": "Waste disposal",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Waste disposal",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 170,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 6,
          "used": 0,
          "items": [
            {
              "id": 133,
              "category_id": 17,
              "name": "Biomedical waste collection",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 134,
              "category_id": 17,
              "name": "General waste collection",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 135,
              "category_id": 17,
              "name": "Treatment and disposal",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 136,
              "category_id": 17,
              "name": "Segregation bags",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 137,
              "category_id": 17,
              "name": "Sharps containers",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 138,
              "category_id": 17,
              "name": "Bins",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 18,
          "code": "OP-MAINT",
          "name": "Maintenance and calibration",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Equipment maintenance",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 180,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 13,
          "used": 0,
          "items": [
            {
              "id": 139,
              "category_id": 18,
              "name": "AMC and CMC charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 140,
              "category_id": 18,
              "name": "Repairs",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 141,
              "category_id": 18,
              "name": "Spare parts",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 142,
              "category_id": 18,
              "name": "Servicing",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 143,
              "category_id": 18,
              "name": "Calibration — medical equipment",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 144,
              "category_id": 18,
              "name": "Air conditioning",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 145,
              "category_id": 18,
              "name": "Lift",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 146,
              "category_id": 18,
              "name": "Generator",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 147,
              "category_id": 18,
              "name": "UPS",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 148,
              "category_id": 18,
              "name": "CCTV",
              "seeded": 1,
              "active": 1,
              "sort_order": 100,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 149,
              "category_id": 18,
              "name": "Electrical",
              "seeded": 1,
              "active": 1,
              "sort_order": 110,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 150,
              "category_id": 18,
              "name": "Plumbing",
              "seeded": 1,
              "active": 1,
              "sort_order": 120,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 151,
              "category_id": 18,
              "name": "Fire safety systems",
              "seeded": 1,
              "active": 1,
              "sort_order": 130,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 19,
          "code": "OP-SOFT",
          "name": "Software and communications",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Software & subscriptions",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 190,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 9,
          "used": 0,
          "items": [
            {
              "id": 152,
              "category_id": 19,
              "name": "Hospital ERP",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 153,
              "category_id": 19,
              "name": "Laboratory software",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 154,
              "category_id": 19,
              "name": "Pharmacy software",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 155,
              "category_id": 19,
              "name": "Subscriptions",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 156,
              "category_id": 19,
              "name": "Cloud hosting",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 157,
              "category_id": 19,
              "name": "Backups",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 158,
              "category_id": 19,
              "name": "Technical support",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 159,
              "category_id": 19,
              "name": "SMS",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 160,
              "category_id": 19,
              "name": "Appointment reminders",
              "seeded": 1,
              "active": 1,
              "sort_order": 90,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 20,
          "code": "OP-LIC",
          "name": "Licences, inspections and insurance",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Licences, taxes & insurance",
          "is_direct": 0,
          "is_fixed": 1,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 200,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 7,
          "used": 0,
          "items": [
            {
              "id": 161,
              "category_id": 20,
              "name": "Registration renewals",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 162,
              "category_id": 20,
              "name": "Inspection fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 163,
              "category_id": 20,
              "name": "Audit fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 164,
              "category_id": 20,
              "name": "Premises insurance",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 165,
              "category_id": 20,
              "name": "Equipment insurance",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 166,
              "category_id": 20,
              "name": "Professional indemnity",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 167,
              "category_id": 20,
              "name": "Staff insurance",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            }
          ]
        },
        {
          "id": 21,
          "code": "OP-OFFICE",
          "name": "Office and patient amenities",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Printing & stationery",
          "is_direct": 0,
          "is_fixed": 0,
          "note": "A petty cash purchase is booked under what was actually bought, not as petty cash.",
          "seeded": 1,
          "active": 1,
          "sort_order": 210,
          "created_by": null,
          "created_at": "2026-11-21 13:14:00",
          "item_count": 8,
          "used": 0,
          "items": [
            {
              "id": 168,
              "category_id": 21,
              "name": "Stationery",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 169,
              "category_id": 21,
              "name": "Toner",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 170,
              "category_id": 21,
              "name": "Prescription pads",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 171,
              "category_id": 21,
              "name": "Patient files",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 172,
              "category_id": 21,
              "name": "Printing",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 173,
              "category_id": 21,
              "name": "Drinking water",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:00"
            },
            {
              "id": 174,
              "category_id": 21,
              "name": "Patient refreshments",
              "seeded": 1,
              "active": 1,
              "sort_order": 70,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 175,
              "category_id": 21,
              "name": "Staff pantry supplies",
              "seeded": 1,
              "active": 1,
              "sort_order": 80,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            }
          ]
        },
        {
          "id": 22,
          "code": "OP-MARKET",
          "name": "Marketing and outreach",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "marketing",
          "default_department": "common",
          "cash_category": "Marketing & camps",
          "is_direct": 0,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 220,
          "created_by": null,
          "created_at": "2026-11-21 13:14:01",
          "item_count": 6,
          "used": 0,
          "items": [
            {
              "id": 176,
              "category_id": 22,
              "name": "Advertising",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 177,
              "category_id": 22,
              "name": "Posters",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 178,
              "category_id": 22,
              "name": "Flyers",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 179,
              "category_id": 22,
              "name": "Health camps",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 180,
              "category_id": 22,
              "name": "Community outreach",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 181,
              "category_id": 22,
              "name": "Promotional materials",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            }
          ]
        },
        {
          "id": 23,
          "code": "OP-PROF",
          "name": "Professional and outsourced services",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Professional & audit fees",
          "is_direct": 0,
          "is_fixed": 0,
          "note": "An outsourced clinical service is booked to the department using it, not to Common.",
          "seeded": 1,
          "active": 1,
          "sort_order": 230,
          "created_by": null,
          "created_at": "2026-11-21 13:14:01",
          "item_count": 6,
          "used": 0,
          "items": [
            {
              "id": 182,
              "category_id": 23,
              "name": "Accounting",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 183,
              "category_id": 23,
              "name": "Audit",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 184,
              "category_id": 23,
              "name": "Legal",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 185,
              "category_id": 23,
              "name": "HR",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 186,
              "category_id": 23,
              "name": "Consultancy",
              "seeded": 1,
              "active": 1,
              "sort_order": 50,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 187,
              "category_id": 23,
              "name": "Outsourced clinical services",
              "seeded": 1,
              "active": 1,
              "sort_order": 60,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            }
          ]
        },
        {
          "id": 24,
          "code": "OP-BANK",
          "name": "Bank and payment charges",
          "cost_group": "operating",
          "nature": "operating",
          "report_line": "maintenanceAdmin",
          "default_department": "common",
          "cash_category": "Bank & payment charges",
          "is_direct": 0,
          "is_fixed": 0,
          "note": null,
          "seeded": 1,
          "active": 1,
          "sort_order": 240,
          "created_by": null,
          "created_at": "2026-11-21 13:14:01",
          "item_count": 4,
          "used": 0,
          "items": [
            {
              "id": 188,
              "category_id": 24,
              "name": "Bank fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 189,
              "category_id": 24,
              "name": "Card terminal rental",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 190,
              "category_id": 24,
              "name": "Payment gateway fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 191,
              "category_id": 24,
              "name": "Transaction charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            }
          ]
        }
      ]
    },
    {
      "key": "finance",
      "label": "Finance charges and depreciation",
      "sort": 3,
      "note": "Reported below the operating subtotal, because neither is the cost of the month's work.",
      "categories": [
        {
          "id": 25,
          "code": "FIN-INT",
          "name": "Loan interest and finance charges",
          "cost_group": "finance",
          "nature": "finance",
          "report_line": "interest",
          "default_department": "common",
          "cash_category": "Bank charges & interest",
          "is_direct": 0,
          "is_fixed": 1,
          "note": "The price of the money, not of the month's work, so it is reported below the subtotal.",
          "seeded": 1,
          "active": 1,
          "sort_order": 250,
          "created_by": null,
          "created_at": "2026-11-21 13:14:01",
          "item_count": 4,
          "used": 0,
          "items": [
            {
              "id": 192,
              "category_id": 25,
              "name": "Loan interest",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 193,
              "category_id": 25,
              "name": "Processing fees",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 194,
              "category_id": 25,
              "name": "Late payment charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 195,
              "category_id": 25,
              "name": "Lease finance charges",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            }
          ]
        }
      ]
    },
    {
      "key": "schedule",
      "label": "Schedules — not expenses",
      "sort": 4,
      "note": "Money out against something the clinic still owns or is still owed.",
      "categories": [
        {
          "id": 26,
          "code": "SCH-LOAN",
          "name": "Loan principal repayment",
          "cost_group": "schedule",
          "nature": "financing_capital",
          "report_line": null,
          "default_department": "common",
          "cash_category": "Loan repayment",
          "is_direct": 0,
          "is_fixed": 0,
          "note": "Money out, but not a cost: it reduces what the clinic owes.",
          "seeded": 1,
          "active": 1,
          "sort_order": 260,
          "created_by": null,
          "created_at": "2026-11-21 13:14:01",
          "item_count": 3,
          "used": 0,
          "items": [
            {
              "id": 196,
              "category_id": 26,
              "name": "Term loan instalment",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 197,
              "category_id": 26,
              "name": "Equipment loan instalment",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 198,
              "category_id": 26,
              "name": "Overdraft repayment",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            }
          ]
        },
        {
          "id": 27,
          "code": "SCH-DEPOSIT",
          "name": "Refundable deposits",
          "cost_group": "schedule",
          "nature": "deposit",
          "report_line": null,
          "default_department": "common",
          "cash_category": "Deposit or advance paid",
          "is_direct": 0,
          "is_fixed": 0,
          "note": "The clinic still owns this money; it comes back.",
          "seeded": 1,
          "active": 1,
          "sort_order": 270,
          "created_by": null,
          "created_at": "2026-11-21 13:14:01",
          "item_count": 4,
          "used": 0,
          "items": [
            {
              "id": 199,
              "category_id": 27,
              "name": "Rent deposit",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 200,
              "category_id": 27,
              "name": "Electricity deposit",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 201,
              "category_id": 27,
              "name": "Equipment deposit",
              "seeded": 1,
              "active": 1,
              "sort_order": 30,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 202,
              "category_id": 27,
              "name": "Other refundable deposit",
              "seeded": 1,
              "active": 1,
              "sort_order": 40,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            }
          ]
        },
        {
          "id": 28,
          "code": "SCH-ADVANCE",
          "name": "Supplier advances",
          "cost_group": "schedule",
          "nature": "advance",
          "report_line": null,
          "default_department": "common",
          "cash_category": "Deposit or advance paid",
          "is_direct": 0,
          "is_fixed": 0,
          "note": "Paid before the goods arrived, so it is owed to the clinic until they do.",
          "seeded": 1,
          "active": 1,
          "sort_order": 280,
          "created_by": null,
          "created_at": "2026-11-21 13:14:01",
          "item_count": 2,
          "used": 0,
          "items": [
            {
              "id": 203,
              "category_id": 28,
              "name": "Advance against order",
              "seeded": 1,
              "active": 1,
              "sort_order": 10,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            },
            {
              "id": 204,
              "category_id": 28,
              "name": "Advance against service",
              "seeded": 1,
              "active": 1,
              "sort_order": 20,
              "created_by": null,
              "created_at": "2026-11-21 13:14:01"
            }
          ]
        }
      ]
    }
  ],
  "departments": [
    {
      "key": "opd",
      "label": "OPD",
      "commercial": "consultation",
      "sort": 1
    },
    {
      "key": "treatment",
      "label": "Treatment & Day Care",
      "commercial": "procedures",
      "sort": 2
    },
    {
      "key": "laboratory",
      "label": "Laboratory",
      "commercial": "laboratory",
      "sort": 3
    },
    {
      "key": "radiology",
      "label": "Radiology",
      "commercial": "imaging",
      "sort": 4
    },
    {
      "key": "pharmacy",
      "label": "Pharmacy",
      "commercial": "pharmacy",
      "sort": 5
    },
    {
      "key": "home_collection",
      "label": "Home Sample Collection",
      "commercial": "laboratory",
      "sort": 6
    },
    {
      "key": "common",
      "label": "Administration & Common Services",
      "commercial": null,
      "sort": 7
    }
  ],
  "natures": [
    "operating",
    "capital",
    "stock",
    "finance",
    "financing_capital",
    "deposit",
    "advance"
  ],
  "modes": [
    "cash",
    "card",
    "upi",
    "netbanking",
    "cheque",
    "other"
  ],
  "reportLines": [
    {
      "key": "medicinesConsumed",
      "label": "Medicines and consumables used"
    },
    {
      "key": "doctorPayout",
      "label": "Doctor / consultant payouts"
    },
    {
      "key": "payroll",
      "label": "Employee salaries and overtime"
    },
    {
      "key": "outsourced",
      "label": "Outsourced diagnostic costs"
    },
    {
      "key": "rentUtilities",
      "label": "Rent and utilities"
    },
    {
      "key": "maintenanceAdmin",
      "label": "Maintenance, software and administration"
    },
    {
      "key": "marketing",
      "label": "Marketing expenses"
    },
    {
      "key": "depreciation",
      "label": "Depreciation"
    },
    {
      "key": "interest",
      "label": "Interest expense"
    }
  ]
}
```

#### [TXN-076] POST /api/expenses/categories/1/items (HTTP 201)
- **Module:** Clinic Expense Book & Settlement
- **Test Case:** TC-EXP-001: Expense Category & Line Item Creation
- **Actor Role:** `admin` | **Latency:** 544ms | **Result:** PASS
- **Request Payload:**
```json
{
  "name": "Automated Facility Repair 1907"
}
```
- **Response Body:**
```json
{
  "id": 221,
  "category_id": 1,
  "name": "Automated Facility Repair 1907",
  "seeded": 0,
  "active": 1,
  "sort_order": 120,
  "created_by": 1,
  "created_at": "2026-11-26 12:57:01"
}
```

#### [TXN-077] POST /api/expenses (HTTP 201)
- **Module:** Clinic Expense Book & Settlement
- **Test Case:** TC-EXP-002: Book Supplier Expense Invoice
- **Actor Role:** `admin` | **Latency:** 898ms | **Result:** PASS
- **Request Payload:**
```json
{
  "categoryId": 1,
  "itemId": 221,
  "supplierName": "Reliable Power Solutions",
  "description": "Bi-monthly clinical UPS load testing",
  "invoiceNo": "UPS-TEST-009",
  "invoiceDate": "2026-11-26",
  "total": 2400,
  "department": "common"
}
```
- **Response Body:**
```json
{
  "id": 11,
  "ref_no": "EXP261100017",
  "category_id": 1,
  "item_id": 221,
  "department": "common",
  "supplier_id": null,
  "supplier_name": "Reliable Power Solutions",
  "description": "Bi-monthly clinical UPS load testing",
  "invoice_no": "UPS-TEST-009",
  "invoice_date": "2026-11-26",
  "period_from": null,
  "period_to": null,
  "taxable": 2400,
  "tax": 0,
  "total": 2400,
  "due_date": null,
  "status": "unpaid",
  "paid": 0,
  "approved_by": null,
  "approved_at": null,
  "approval_note": null,
  "notes": null,
  "voided_at": null,
  "voided_by": null,
  "void_reason": null,
  "branch_id": 1,
  "created_by": 1,
  "created_at": "2026-11-26 12:57:02",
  "category_code": "SETUP-BUILD",
  "category_name": "Building and fit-out",
  "cost_group": "setup",
  "nature": "capital",
  "report_line": null,
  "cash_category": "Building & fit-out",
  "item_name": "Automated Facility Repair 1907",
  "supplier_account": null,
  "entered_by_name": "System Administrator",
  "approved_by_name": null,
  "voided_by_name": null,
  "attachments": 0,
  "outstanding": 2400,
  "payments": [],
  "files": []
}
```

#### [TXN-078] POST /api/expenses/11/payments (HTTP 200)
- **Module:** Clinic Expense Book & Settlement
- **Test Case:** TC-EXP-003: Expense Payment Settlement & Paid Status Transition
- **Actor Role:** `admin` | **Latency:** 996ms | **Result:** PASS
- **Request Payload:**
```json
{
  "amount": 2400,
  "paidOn": "2026-11-26",
  "mode": "bank",
  "reference": "NEFT-BNK-334411"
}
```
- **Response Body:**
```json
{
  "id": 11,
  "ref_no": "EXP261100017",
  "category_id": 1,
  "item_id": 221,
  "department": "common",
  "supplier_id": null,
  "supplier_name": "Reliable Power Solutions",
  "description": "Bi-monthly clinical UPS load testing",
  "invoice_no": "UPS-TEST-009",
  "invoice_date": "2026-11-26",
  "period_from": null,
  "period_to": null,
  "taxable": 2400,
  "tax": 0,
  "total": 2400,
  "due_date": null,
  "status": "paid",
  "paid": 2400,
  "approved_by": null,
  "approved_at": null,
  "approval_note": null,
  "notes": null,
  "voided_at": null,
  "voided_by": null,
  "void_reason": null,
  "branch_id": 1,
  "created_by": 1,
  "created_at": "2026-11-26 12:57:02",
  "category_code": "SETUP-BUILD",
  "category_name": "Building and fit-out",
  "cost_group": "setup",
  "nature": "capital",
  "report_line": null,
  "cash_category": "Building & fit-out",
  "item_name": "Automated Facility Repair 1907",
  "supplier_account": null,
  "entered_by_name": "System Administrator",
  "approved_by_name": null,
  "voided_by_name": null,
  "attachments": 0,
  "outstanding": 0,
  "payments": [
    {
      "id": 6,
      "expense_id": 11,
      "amount": 2400,
      "paid_on": "2026-11-26",
      "mode": "cash",
      "reference": "NEFT-BNK-334411",
      "cash_book_id": 1,
      "created_by": 1,
      "created_at": "2026-11-26 12:57:03",
      "paid_by_name": "System Administrator",
      "cash_ref": "CB261100051"
    }
  ],
  "files": []
}
```

#### [TXN-079] GET /api/assets (HTTP 200)
- **Module:** Fixed Asset Registry & Code Minting
- **Test Case:** TC-AST-001: Asset Registry Query
- **Actor Role:** `admin` | **Latency:** 342ms | **Result:** PASS
- **Response Body:**
```json
{
  "page": 1,
  "limit": 200,
  "rows": [
    {
      "id": 42,
      "asset_no": "AST0042",
      "name": "Air compressor — Turbo X Pro 1.1 HP",
      "category": "Dental equipment",
      "make": "Waldent",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 22000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 43,
      "asset_no": "AST0043",
      "name": "Autoclave — electric cooker type, 12 × 12 aluminium",
      "category": "Dental equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 4700,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 46,
      "asset_no": "AST0046",
      "name": "Light cure unit — Maxcure 6",
      "category": "Dental equipment",
      "make": "Waldent",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 6500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 44,
      "asset_no": "AST0044",
      "name": "Portable dental X-ray — RTA Smart Ray Pro",
      "category": "Dental equipment",
      "make": "Waldent",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 85000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": "AERB registration applies to this unit.",
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 53,
      "asset_no": "AST0053",
      "name": "Biochemistry analyser — Alpha Chem 200 Plus, fully automated",
      "category": "Imaging & laboratory",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-010826-007",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 420000,
      "warranty_until": "2028-08-01",
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 6,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": "Reported results depend on this being in calibration.",
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 51,
      "asset_no": "AST0051",
      "name": "Defibrillator — CardioMax bi-phasic, with crash cart",
      "category": "Imaging & laboratory",
      "make": "Medion",
      "model": "CardioMax",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-010826-007",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 190000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 54,
      "asset_no": "AST0054",
      "name": "Digital radiography system — Movx Mi 100 mA HF mobile 4.2 kW, with laptop integrator, table with chest stand, DR panel cover, Drypro single-tray printer, apron",
      "category": "Imaging & laboratory",
      "make": "Konica",
      "model": "Movx Mi",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": 1475000,
      "warranty_until": "2029-09-08",
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": "AERB licence free for 5 years from installation. Quality-assurance test and AERB renewal both fall due — record them here.",
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 52,
      "asset_no": "AST0052",
      "name": "ECG machine — 12 channel",
      "category": "Imaging & laboratory",
      "make": "Medion",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-010826-007",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 55000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 50,
      "asset_no": "AST0050",
      "name": "Ultrasound scanner — AeroScan CD25 with convex, TVS and linear probes, Canon printer",
      "category": "Imaging & laboratory",
      "make": "Konica Minolta",
      "model": "CD25",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-010826-007",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 1060000,
      "warranty_until": "2029-08-01",
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": "Three probes supplied: convex, transvaginal, linear.",
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 22,
      "asset_no": "AST0022",
      "name": "Adult weighing scale",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 4,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 450,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 38,
      "asset_no": "AST0038",
      "name": "Defibrillator — AED (View Plus)",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-AED1",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 38500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 18,
      "asset_no": "AST0018",
      "name": "Digital thermometer — infrared forehead",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-DT01",
      "serial_no": null,
      "quantity": 8,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 90,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 33,
      "asset_no": "AST0033",
      "name": "Glucometer",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 450,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 35,
      "asset_no": "AST0035",
      "name": "Infusion pump — volumetric, safety alarms",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-IP01",
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 14000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 32,
      "asset_no": "AST0032",
      "name": "Multiparameter patient monitor — 5 para (SpO2, PR/HR, NIBP, ECG, RESP, 2-temp)",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-PM5",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 14700,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 31,
      "asset_no": "AST0031",
      "name": "Oxygen cylinder with flowmeter",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 6500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 30,
      "asset_no": "AST0030",
      "name": "Portable suction machine — 0–690 mmHg",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-PSM",
      "serial_no": null,
      "quantity": 3,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 2950,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 17,
      "asset_no": "AST0017",
      "name": "Pulse oximeter",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-POM",
      "serial_no": null,
      "quantity": 9,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 150,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 36,
      "asset_no": "AST0036",
      "name": "Syringe pump — speed / speed+time / speed+volume modes",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-SP01",
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 12000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 21,
      "asset_no": "AST0021",
      "name": "Temperature / humidity monitor",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 650,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 58,
      "asset_no": "AST0058",
      "name": "Gonad shield 0.5 mm Pb",
      "category": "Radiation protection",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": 1680,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 56,
      "asset_no": "AST0056",
      "name": "Lead apron 0.5 mm Pb",
      "category": "Radiation protection",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 3,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": 7900,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": "Integrity check for cracks is due periodically.",
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 57,
      "asset_no": "AST0057",
      "name": "Thyroid collar shield 0.5 mm Pb",
      "category": "Radiation protection",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": 2205,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 12,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 55,
      "asset_no": "AST0055",
      "name": "TLD badges — through an AERB-approved laboratory",
      "category": "Radiation protection",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 4,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": null,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 1,
      "calibration_months": 3,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": "Arranged after AERB registration. Badges are exchanged on a cycle — set the interval the lab works to.",
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": "unset"
    },
    {
      "id": 49,
      "asset_no": "AST0049",
      "name": "Dental chair unit — Eco Plus standard",
      "category": "Dental equipment",
      "make": "Waldent",
      "model": "W-112",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 2500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 41,
      "asset_no": "AST0041",
      "name": "Dentist stool",
      "category": "Dental equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 7500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 47,
      "asset_no": "AST0047",
      "name": "Micromotor kit — professional",
      "category": "Dental equipment",
      "make": "Waldent",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 6500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 48,
      "asset_no": "AST0048",
      "name": "Straight handpiece — premium",
      "category": "Dental equipment",
      "make": "Waldent",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 3500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 45,
      "asset_no": "AST0045",
      "name": "Ultrasonic scaler — Maxpiezo 4 + LED",
      "category": "Dental equipment",
      "make": "Waldent",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 15000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 4,
      "asset_no": "AST0004",
      "name": "Chair — GP 157",
      "category": "Furniture & fittings",
      "make": "Geeken",
      "model": "GP 157",
      "serial_no": null,
      "quantity": 6,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Geeken Seating Collection Pvt Ltd",
      "po_no": "AKB-SMC-010826-004",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 13158,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-CHR-0826-MPM-001",
      "item_code": "CHR",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 13:51:12",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 5,
      "asset_no": "AST0005",
      "name": "Digital podium",
      "category": "Furniture & fittings",
      "make": "Geeken",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Geeken Seating Collection Pvt Ltd",
      "po_no": "AKB-SMC-010826-004",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 128000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-DGTPD-0826-MPM-001",
      "item_code": "DGTPD",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 13:52:00",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 6,
      "asset_no": "AST0006",
      "name": "Kiosk and signage, 55 inch",
      "category": "Furniture & fittings",
      "make": "Geeken",
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Geeken Seating Collection Pvt Ltd",
      "po_no": "AKB-SMC-010826-004",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 88400,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-KAS-0826-MPM-001",
      "item_code": "KAS",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 13:59:20",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 3,
      "asset_no": "AST0003",
      "name": "Table — Numero 03 (1.2 × 0.6 × 0.75 m)",
      "category": "Furniture & fittings",
      "make": "Geeken",
      "model": "Numero 03",
      "serial_no": null,
      "quantity": 3,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Geeken Seating Collection Pvt Ltd",
      "po_no": "AKB-SMC-010826-004",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 19686,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-TBL-0826-MPM-001",
      "item_code": "TBL",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 13:50:36",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 2,
      "asset_no": "AST0002",
      "name": "Waiting area chairs — Fly-03 (4-chair set)",
      "category": "Furniture & fittings",
      "make": "Geeken",
      "model": "Fly-03",
      "serial_no": null,
      "quantity": 3,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Geeken Seating Collection Pvt Ltd",
      "po_no": "AKB-SMC-010826-004",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 32470,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-WAC-0826-MPM-002",
      "item_code": "WAC",
      "branch_id": 1,
      "code_serial": 2,
      "code_minted_at": "2026-11-21 13:48:52",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 1,
      "asset_no": "AST0001",
      "name": "Waiting area chairs — Fly-07 (4-chair set)",
      "category": "Furniture & fittings",
      "make": "Geeken",
      "model": "Fly-07",
      "serial_no": null,
      "quantity": 6,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Geeken Seating Collection Pvt Ltd",
      "po_no": "AKB-SMC-010826-004",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 43248,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-WAC-0826-MPM-001",
      "item_code": "WAC",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 13:48:15",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 10,
      "asset_no": "AST0010",
      "name": "Bedside locker — Elite 2, door, drawer and open shelf, SS top",
      "category": "Hospital furniture",
      "make": "Nilkamal",
      "model": "WF-0001",
      "serial_no": null,
      "quantity": 4,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Sai Medisupply (Nilkamal)",
      "po_no": "AKB-SMC-010826-005",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 9034,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-BDSLC-0826-MPM-001",
      "item_code": "BDSLC",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 15:07:42",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 13,
      "asset_no": "AST0013",
      "name": "Crash cart — ABS / aluminium, SS guard rail, centralised drawer locking",
      "category": "Hospital furniture",
      "make": "Nilkamal",
      "model": "WF-1021B",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Sai Medisupply (Nilkamal)",
      "po_no": "AKB-SMC-010826-005",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 35000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 11,
      "asset_no": "AST0011",
      "name": "Examination couch — adjustable backrest, 3 drawers, sliding step stool",
      "category": "Hospital furniture",
      "make": "Nilkamal",
      "model": "EC-1132",
      "serial_no": null,
      "quantity": 4,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Sai Medisupply (Nilkamal)",
      "po_no": "AKB-SMC-010826-005",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 25083.78,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-EXMCC-0826-MPM-001",
      "item_code": "EXMCC",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 15:47:33",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 7,
      "asset_no": "AST0007",
      "name": "Hospital cot — 2 function fully ABS manual, heavy duty IV pole",
      "category": "Hospital furniture",
      "make": "Nilkamal",
      "model": "9402",
      "serial_no": null,
      "quantity": 8,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Sai Medisupply (Nilkamal)",
      "po_no": "AKB-SMC-010826-005",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 32200,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-HSPCT-0826-MPM-001",
      "item_code": "HSPCT",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 14:00:09",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 14,
      "asset_no": "AST0014",
      "name": "Instrument trolley — medium SS 304, 760 × 510 × 910 mm, two shelves",
      "category": "Hospital furniture",
      "make": "Nilkamal",
      "model": "WC-0011",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Sai Medisupply (Nilkamal)",
      "po_no": "AKB-SMC-010826-005",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 13648,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 9,
      "asset_no": "AST0009",
      "name": "Overbed table — OBT pneumatic ABS",
      "category": "Hospital furniture",
      "make": "Nilkamal",
      "model": "WF-1021K",
      "serial_no": null,
      "quantity": 4,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Sai Medisupply (Nilkamal)",
      "po_no": "AKB-SMC-010826-005",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 10054.54,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-OVRTB-0826-MPM-001",
      "item_code": "OVRTB",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 15:02:11",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 8,
      "asset_no": "AST0008",
      "name": "Saline / IV stand — CB PCD450 SS, height 1300–2400 mm",
      "category": "Hospital furniture",
      "make": "Nilkamal",
      "model": "WC-1011",
      "serial_no": null,
      "quantity": 8,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Sai Medisupply (Nilkamal)",
      "po_no": "AKB-SMC-010826-005",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 3215.1,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-SIS-0826-MPM-001",
      "item_code": "SIS",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 14:00:50",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 12,
      "asset_no": "AST0012",
      "name": "Wheelchair — aluminium foldable, safety belt, retractable footrest",
      "category": "Hospital furniture",
      "make": "Nilkamal",
      "model": "ET 0121",
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Sai Medisupply (Nilkamal)",
      "po_no": "AKB-SMC-010826-005",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 12787.5,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": "SHC-WHLCH-0826-MPM-001",
      "item_code": "WHLCH",
      "branch_id": 1,
      "code_serial": 1,
      "code_minted_at": "2026-11-21 16:41:56",
      "code_minted_by": 1,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 62,
      "asset_no": "AST0062",
      "name": "Positioning sponge set — foam wedges",
      "category": "Imaging & laboratory",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": 2500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 39,
      "asset_no": "AST0039",
      "name": "Ambu bag with mask set",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 750,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 15,
      "asset_no": "AST0015",
      "name": "BP apparatus — digital",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-DBM",
      "serial_no": null,
      "quantity": 8,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 650,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 16,
      "asset_no": "AST0016",
      "name": "BP apparatus — digital, deluxe",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-BMD",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 950,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 37,
      "asset_no": "AST0037",
      "name": "Crash cart — full SS",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-CSS202",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 13125,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 27,
      "asset_no": "AST0027",
      "name": "Dressing / injection tray with cover, 12 × 8",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-IT26",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 400,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 28,
      "asset_no": "AST0028",
      "name": "Emergency drug / dressing tray with cover, 10 × 8",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-IT24",
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 320,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 24,
      "asset_no": "AST0024",
      "name": "Examination torch",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 3,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 450,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 20,
      "asset_no": "AST0020",
      "name": "First-aid box",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 150,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 40,
      "asset_no": "AST0040",
      "name": "Height scale",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 1500,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 25,
      "asset_no": "AST0025",
      "name": "Instrument tray",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 350,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 26,
      "asset_no": "AST0026",
      "name": "IV stand — SS, plastic base",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-IVSPS",
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 998,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 34,
      "asset_no": "AST0034",
      "name": "Nebuliser — high-performance compressor",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-NB-X",
      "serial_no": null,
      "quantity": 2,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 550,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 29,
      "asset_no": "AST0029",
      "name": "Needle destroyer / cutter",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 950,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 23,
      "asset_no": "AST0023",
      "name": "Otoscope / ophthalmoscope set",
      "category": "Medical equipment",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 4,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 2000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 19,
      "asset_no": "AST0019",
      "name": "Stethoscope — regular",
      "category": "Medical equipment",
      "make": null,
      "model": "AL-DS1",
      "serial_no": null,
      "quantity": 6,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "Royal International",
      "po_no": "AKB-SMC-010826-006",
      "invoice_no": null,
      "purchase_date": "2026-08-01",
      "unit_cost": 350,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 59,
      "asset_no": "AST0059",
      "name": "Lead glass window / mobile barrier",
      "category": "Radiation protection",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 1,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": 18900,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 61,
      "asset_no": "AST0061",
      "name": "Lead markers L & R",
      "category": "Radiation protection",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 4,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": 357,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    },
    {
      "id": 60,
      "asset_no": "AST0060",
      "name": "Radiation warning signage — English & Tamil",
      "category": "Radiation protection",
      "make": null,
      "model": null,
      "serial_no": null,
      "quantity": 4,
      "location": null,
      "department_id": null,
      "status": "in_use",
      "supplier": "People Health Care",
      "po_no": "AKB-SMC-080926-021",
      "invoice_no": null,
      "purchase_date": "2026-09-08",
      "unit_cost": 2000,
      "warranty_until": null,
      "amc_until": null,
      "needs_calibration": 0,
      "calibration_months": null,
      "last_calibrated": null,
      "calibration_due": null,
      "calibration_by": null,
      "certificate_no": null,
      "notes": null,
      "active": 1,
      "created_by": null,
      "created_at": "2026-11-11 05:13:15",
      "updated_at": null,
      "life_years": null,
      "asset_code": null,
      "item_code": null,
      "branch_id": 1,
      "code_serial": null,
      "code_minted_at": null,
      "code_minted_by": null,
      "department_name": null,
      "added_by_name": null,
      "branch_code": "MPM",
      "branch_name": "Melapalayam",
      "event_count": 0,
      "calibration_state": null
    }
  ],
  "total": 62,
  "summary": {
    "assets": 62,
    "units": 157,
    "value": 4827818.08,
    "needCalibration": 24,
    "expired": 0,
    "dueSoon": 0,
    "unset": 24,
    "underRepair": 0
  }
}
```

#### [TXN-080] POST /api/assets/13/code (HTTP 201)
- **Module:** Fixed Asset Registry & Code Minting
- **Test Case:** TC-AST-002: Mint Unique Asset Barcode Tag with Branch Stamping
- **Actor Role:** `admin` | **Latency:** 992ms | **Result:** PASS
- **Request Payload:**
```json
{
  "branchId": 1
}
```
- **Response Body:**
```json
{
  "code": "SHC-CRSCR-0826-MPM-001",
  "asset": {
    "id": 13,
    "asset_no": "AST0013",
    "name": "Crash cart — ABS / aluminium, SS guard rail, centralised drawer locking",
    "category": "Hospital furniture",
    "make": "Nilkamal",
    "model": "WF-1021B",
    "serial_no": null,
    "quantity": 1,
    "location": null,
    "department_id": null,
    "status": "in_use",
    "supplier": "Sai Medisupply (Nilkamal)",
    "po_no": "AKB-SMC-010826-005",
    "invoice_no": null,
    "purchase_date": "2026-08-01",
    "unit_cost": 35000,
    "warranty_until": null,
    "amc_until": null,
    "needs_calibration": 0,
    "calibration_months": null,
    "last_calibrated": null,
    "calibration_due": null,
    "calibration_by": null,
    "certificate_no": null,
    "notes": null,
    "active": 1,
    "created_by": null,
    "created_at": "2026-11-11 05:13:15",
    "updated_at": null,
    "life_years": null,
    "asset_code": "SHC-CRSCR-0826-MPM-001",
    "item_code": "CRSCR",
    "branch_id": 1,
    "code_serial": 1,
    "code_minted_at": "2026-11-26 12:57:04",
    "code_minted_by": 1,
    "department_name": null,
    "added_by_name": null,
    "branch_code": "MPM",
    "branch_name": "Melapalayam",
    "event_count": 0
  },
  "item": {
    "id": 20,
    "code": "CRSCR",
    "name": "Crash cart",
    "category": "Hospital furniture",
    "active": 1,
    "created_by": 1,
    "created_at": "2026-11-26 12:57:04"
  },
  "branch": {
    "id": 1,
    "code": "MPM",
    "name": "Melapalayam",
    "address": "Nethaji Road, Melapalayam - 627 005",
    "is_default": 1,
    "active": 1,
    "created_at": "2026-11-21 13:13:58"
  }
}
```

#### [TXN-081] POST /api/whatsapp/simulate (HTTP 200)
- **Module:** WhatsApp Bot & Digital Bill Share Verification
- **Test Case:** TC-WAP-001: WhatsApp Bot Interactive Menu Simulator
- **Actor Role:** `admin` | **Latency:** 1002ms | **Result:** PASS
- **Request Payload:**
```json
{
  "from": "917200750420",
  "text": "Hi"
}
```
- **Response Body:**
```json
{
  "reply": "*SAMIHA POLYCLINIC & DIAGNOSTICS*\n_Care • Compassion • Commitment_\n\nGood evening! 😊 Hope you are doing well.\nHow can we help you today?\n\n*1*. Book an appointment\n*2*. My appointments\n*3*. Reschedule or cancel\n*4*. Diagnostic report status\n*5*. Medicine refill\n*6*. Feedback or complaint\n*7*. Timings, location & services\n*8*. Talk to our team\n\nPlease reply with a number. Type *MENU* any time to come back here.",
  "handledByAgent": false,
  "session": {
    "id": 9,
    "wa_number": "917200750420",
    "patient_id": null,
    "state": "idle",
    "context": "{}",
    "last_message_at": "2026-11-26 12:57:05",
    "expires_at": "2026-11-26 18:57:06"
  },
  "conversation": [
    {
      "id": 196,
      "wa_number": "917200750420",
      "direction": "in",
      "body": "Hi",
      "message_type": "text",
      "payload": "{\"interactiveId\":null,\"interactiveTitle\":null}",
      "provider_message_id": null,
      "status": "received",
      "error": null,
      "created_at": "2026-11-26 12:57:05"
    }
  ]
}
```

#### [TXN-082] POST /api/billing/invoices/23/share-link (HTTP 200)
- **Module:** WhatsApp Bot & Digital Bill Share Verification
- **Test Case:** TC-WAP-002: Unauthenticated Digital Share Link Guard (/d/:token)
- **Actor Role:** `cashier` | **Latency:** 796ms | **Result:** PASS
- **Request Payload:**
```json
{}
```
- **Response Body:**
```json
{
  "token": "f5CCtn8KeUny1rubz54eVw",
  "url": "http://localhost:3020/d/f5CCtn8KeUny1rubz54eVw",
  "filename": "Invoice-INV261100050.pdf",
  "docNo": "INV261100050",
  "expiresAt": "2027-02-24 12:57:07"
}
```

#### [TXN-083] GET /api/health (HTTP 200)
- **Module:** Health Check & Executive Audit Trail
- **Test Case:** TC-SYS-001: Clinic Health Check Endpoint Status
- **Actor Role:** `admin` | **Latency:** 199ms | **Result:** PASS
- **Response Body:**
```json
{
  "ok": true,
  "app": "SAMIHA POLYCLINIC & DIAGNOSTICS",
  "time": "2026-11-26T12:57:07.935Z",
  "dbEngine": "mysql",
  "whatsappProvider": "meta",
  "patients": 2
}
```

#### [TXN-084] GET /api/owner/overview (HTTP 200)
- **Module:** Health Check & Executive Audit Trail
- **Test Case:** TC-SYS-002: Owner Commercial Dashboard Access
- **Actor Role:** `owner` | **Latency:** 2175ms | **Result:** PASS
- **Response Body:**
```json
{
  "from": "2025-11-27",
  "to": "2026-11-26",
  "by": "month",
  "points": [
    {
      "at": "2026-11-01",
      "billed": 500,
      "counter": 4,
      "otherIncome": 0,
      "expense": 2400,
      "medicineCost": 3,
      "patients": 0,
      "visits": 1,
      "sale": 504,
      "cost": 2403,
      "profit": -1899,
      "margin": -376.8,
      "perVisit": 504
    }
  ],
  "branch": null,
  "branches": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "address": "Nethaji Road, Melapalayam - 627 005",
      "is_default": 1,
      "active": 1
    },
    {
      "id": 41,
      "code": "TZE",
      "name": "Automation Test Branch Updated",
      "address": "100 Automated Way, TN",
      "is_default": 0,
      "active": 1
    }
  ],
  "byBranch": [
    {
      "id": 1,
      "code": "MPM",
      "name": "Melapalayam",
      "sale": 354,
      "cost": 2403,
      "profit": -2049,
      "margin": -578.8,
      "billed": 350,
      "counter": 4,
      "otherIncome": 0,
      "expense": 2400,
      "medicineCost": 3,
      "visits": 0,
      "newPatients": 0,
      "perVisit": 0
    },
    {
      "id": 41,
      "code": "TZE",
      "name": "Automation Test Branch Updated",
      "sale": 0,
      "cost": 0,
      "profit": 0,
      "margin": 0,
      "billed": 0,
      "counter": 0,
      "otherIncome": 0,
      "expense": 0,
      "medicineCost": 0,
      "visits": 0,
      "newPatients": 0,
      "perVisit": 0
    }
  ],
  "totals": {
    "sale": 504,
    "cost": 2403,
    "profit": -1899,
    "margin": -376.8,
    "billed": 500,
    "counter": 4,
    "otherIncome": 0,
    "expense": 2400,
    "medicineCost": 3,
    "visits": 1,
    "newPatients": 0,
    "perVisit": 504
  },
  "byCategory": [
    {
      "category": "room",
      "amount": 900,
      "lines": 1
    },
    {
      "category": "service",
      "amount": 400,
      "lines": 2
    },
    {
      "category": "consultation",
      "amount": 150,
      "lines": 1
    }
  ],
  "spend": [
    {
      "category": "Building & fit-out",
      "amount": 2400,
      "entries": 1
    }
  ],
  "byDoctor": [
    {
      "doctor": "Dr. S Mangayar Karasi",
      "department": "Urology",
      "visits": 1,
      "billed": 500
    }
  ],
  "pharmacy": {
    "sold": 4.4,
    "cost": 3,
    "unpriced_lines": 0,
    "lines": 1,
    "gross": 1.4,
    "margin": 31.8
  },
  "position": {
    "outstanding": 0,
    "outstandingBills": 0,
    "stockValue": 32819,
    "assetValue": 4827818.08,
    "supplierDue": 1536.9
  }
}
```
- **Database Verification:** Verified MySQL table audit_logs actively recording clinic events (recent actor ID: system, entity: record)

</details>
