# SAMIHA POLYCLINIC & DIAGNOSTICS ERP
## System Users, Roles & Default Credentials Directory

---

## 1. Authentication Overview

Staff members can sign in to the ERP using **either their registered Email Address or their Staff Code** as the username at the web login screen or via the API (`POST /api/auth/login`).

```json
POST /api/auth/login
Content-Type: application/json

{
  "username": "admin@samiha.local",   // Accepts Email OR Staff Code (e.g., "ADMIN01")
  "password": "samiha@123"
}
```

**Password Rules:**
- **Standard Staff & Doctors Default Password:** `samiha@123`
- **Owner / Executive Officer Password:** `Samiha#2026`

---

## 2. Administrative & Executive Management

| Role | Staff Name | Staff Code | Login Email | Active Branch | Default Password | Access Scope |
|---|---|:---:|---|:---:|:---:|---|
| **owner** | A.B Mohamed Abdul Kasim | `EMP0003` | `owner@samiha.local` | All Branches | **`Samiha#2026`** | Executive commercial overview, daily collections, profit/loss, bank reconciliations, owner KPI board. |
| **admin** | System Administrator | `ADMIN01` | `admin@samiha.local` | All Branches | **`samiha@123`** | Full ERP administrative control, user setup, branch config, tariff repricing, system audit logs, fixed assets. |

---

## 3. Front-Desk, Nursing & Inpatient Ward

| Role | Staff Name | Staff Code | Login Email | Default Password | Access Scope |
|---|---|:---:|---|:---:|---|
| **reception** | Fathima Reception | `REC01` | `reception@samiha.local` | **`samiha@123`** | Patient registration (UHID minting), appointments booking, OP queue token issuance, visit check-in, enquiry book. |
| **counselor** | Anita Counselor | `CNS01` | `counselor@samiha.local` | **`samiha@123`** | Patient intake counseling, sliding-scale assistance, financial concessions, package guidance. |
| **nurse** | Sister Mary (M.A.) | `NUR01` | `nurse@samiha.local` | **`samiha@123`** | Nurse triage & vitals recording (BP, pulse, temp, BMI), calling patient tokens to consultation rooms. |
| **ward** | Ward Sister Leela | `WRD01` | `ward@samiha.local` | **`samiha@123`** | IPD admissions, bed allocation, inpatient nursing observations, bed housekeeping status management. |

---

## 4. Diagnostics, Pharmacy & Cash Desk

| Role | Staff Name | Staff Code | Login Email | Department | Default Password | Access Scope |
|---|---|:---:|---|:---:|:---:|---|
| **cashier** | Kavitha Cashier | `CSH01` | `cashier@samiha.local` | Billing & Accounts | **`samiha@123`** | Consultation fee collection, lab diagnostic release, central invoicing, UPI/Cash payments, daily daybook closing. |
| **lab** | Ravi Lab Technician | `LAB01` | `lab@samiha.local` | Diagnostics / Lab | **`samiha@123`** | Specimen collection, barcode label minting, investigation result entry, worklist processing. |
| **pharmacy** | Suresh Pharmacist | `PHR01` | `pharmacy@samiha.local` | Central Pharmacy | **`samiha@123`** | Formulary stock management, batch expiry tracking, prescription dispensing, OTC direct counter sales. |
| **pharmacy_sales** | Samiha Pharmacy Sales | `PHRS01` | `pharmacysales@samiha.local` | Central Pharmacy | **`samiha@123`** | Dispensing queue, OTC direct counter sales, prescriptions view, bills & tax invoices, stock & expiry alerts. |

---

## 5. Consultant Doctors & Clinical Specialists

All doctor accounts authenticate with default password **`samiha@123`**:

| Doctor Name | Staff Code | Login Email | Department / Specialty | Registered Mobile | Default Password |
|---|:---:|---|---|:---:|:---:|
| **Dr. Imran Sheikh** | `DOC01` | `imran@samiha.local` | Internal Medicine | `919840110001` | **`samiha@123`** |
| **Dr. Sara Ahmed** | `DOC02` | `sara@samiha.local` | Pediatrics | `919840110002` | **`samiha@123`** |
| **Dr. Nafisa Rahman** | `DOC03` | `nafisa@samiha.local` | Gynecology & Obstetrics | `919840110003` | **`samiha@123`** |
| **Dr. Vikram Rao** | `DOC04` | `vikram@samiha.local` | Orthopedics | `919840110004` | **`samiha@123`** |
| **Dr. Priya Menon** | `DOC05` | `priya@samiha.local` | Dermatology | `919840110005` | **`samiha@123`** |
| **Dr. Arif Hussain** | `DOC06` | `arif@samiha.local` | Cardiology | `919840110006` | **`samiha@123`** |
| **Dr. Neha Kulkarni** | `DOC07` | `neha@samiha.local` | Dental Surgery | `919840110007` | **`samiha@123`** |
| **Dr. Tariq Anwar** | `DOC09` | `tariq@samiha.local` | Orthopedics / Joint Care | — | **`samiha@123`** |

---

## 6. Role-Based Permissions Matrix (RBAC)

| Capability / Module | Owner | Admin | Reception | Counselor | Nurse | Doctor | Lab | Pharmacy | Cashier | Ward |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Patient Registration & Search** | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| **Book & Reschedule Appointments** | ✔ | ✔ | ✔ | ✔ | — | ✔ | — | — | — | — |
| **Queue Token Issue & TV Kiosk** | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — | — | — | — |
| **Consultation Fee Collection** | ✔ | ✔ | — | — | — | — | — | — | ✔ | — |
| **Triage & Vitals Recording** | — | ✔ | — | — | ✔ | ✔ | — | — | — | ✔ |
| **SOAP Notes & Prescriptions** | — | — | — | — | — | ✔ | — | — | — | — |
| **Diagnostic Sample & Results** | — | ✔ | — | — | — | ✔ | ✔ | — | — | — |
| **Verify Lab Reports (Pathologist)**| — | — | — | — | — | ✔ | ✔ | — | — | — |
| **Pharmacy Dispense & OTC Sales** | — | ✔ | — | — | — | — | — | ✔ | — | — |
| **Central Billing & Cash Settlement**| ✔ | ✔ | — | — | — | — | — | — | ✔ | — |
| **IPD Bed Admission & Rounds** | ✔ | ✔ | — | — | ✔ | ✔ | — | — | — | ✔ |
| **TPA / Insurance Preauth & Claims**| ✔ | ✔ | — | ✔ | — | — | — | — | ✔ | — |
| **Consumables Store Movement** | ✔ | ✔ | — | — | ✔ | — | ✔ | ✔ | — | ✔ |
| **Expense Booking & Settlement** | ✔ | ✔ | — | — | — | — | — | — | — | — |
| **Executive Overview & Commercial KPI**| ✔ | ✔ | — | — | — | — | — | — | — | — |

---

## 7. Password Management & Security Best Practices

1. **Changing Password:**
   - Any authenticated user can update their password via `POST /api/auth/change-password` with their current password and new password.
   - Administrators can reset any user's password via the Staff Management UI or `POST /api/admin/users/:id/password`.
2. **Password Encryption:**
   - Passwords are salted and hashed using Node.js crypto `scrypt` with a 16-byte random salt and 64-byte derived key.
3. **Session Tokens:**
   - Authentication returns a JWT Bearer token signed with the system secret key, valid for 24 hours.
