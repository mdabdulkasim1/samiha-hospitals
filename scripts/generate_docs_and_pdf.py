import os
import sys
import subprocess
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

def set_cell_background(cell, hex_color):
    tcPr = cell._element.get_or_add_tcPr()
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    tcPr.append(shd)

def set_cell_margins(cell, top=120, bottom=120, left=150, right=150):
    tcPr = cell._element.get_or_add_tcPr()
    tcMar = parse_xml(f'<w:tcMar {nsdecls("w")}><w:top w:w="{top}" w:type="dxa"/><w:bottom w:w="{bottom}" w:type="dxa"/><w:left w:w="{left}" w:type="dxa"/><w:right w:w="{right}" w:type="dxa"/></w:tcMar>')
    tcPr.append(tcMar)

def create_docx(output_path):
    doc = Document()
    
    # Page Setup - Normal Margins (0.75 in)
    sections = doc.sections
    for section in sections:
        section.top_margin = Inches(0.7)
        section.bottom_margin = Inches(0.7)
        section.left_margin = Inches(0.75)
        section.right_margin = Inches(0.75)

    # Title & Header
    title_p = doc.add_paragraph()
    title_p.paragraph_format.space_before = Pt(0)
    title_p.paragraph_format.space_after = Pt(2)
    run_org = title_p.add_run("SAMIHA POLYCLINIC & DIAGNOSTICS ERP")
    run_org.font.name = "Calibri"
    run_org.font.size = Pt(11)
    run_org.font.bold = True
    run_org.font.color.rgb = RGBColor(14, 116, 144) # Teal

    sub_p = doc.add_paragraph()
    sub_p.paragraph_format.space_before = Pt(0)
    sub_p.paragraph_format.space_after = Pt(12)
    run_sub = sub_p.add_run("System Users, Roles & Default Credentials Directory")
    run_sub.font.name = "Calibri"
    run_sub.font.size = Pt(20)
    run_sub.font.bold = True
    run_sub.font.color.rgb = RGBColor(15, 23, 42) # Slate 900

    # Section 1: Overview Callout Box
    table_callout = doc.add_table(rows=1, cols=1)
    table_callout.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = table_callout.rows[0].cells[0]
    set_cell_background(c, "F0F9FF") # Sky 50
    set_cell_margins(c, top=140, bottom=140, left=180, right=180)
    
    cp = c.paragraphs[0]
    cp.paragraph_format.space_after = Pt(4)
    r_hdr = cp.add_run("🔑 Quick Authentication Summary\n")
    r_hdr.font.bold = True
    r_hdr.font.size = Pt(11)
    r_hdr.font.color.rgb = RGBColor(3, 105, 161)
    
    r_body = cp.add_run(
        "• Login Identifier: Staff can sign in using either their registered Email Address OR Staff Code.\n"
        "• Standard Staff & Doctors Password: "
    )
    r_body.font.size = Pt(10)
    
    r_p1 = cp.add_run("samiha@123\n")
    r_p1.font.bold = True
    r_p1.font.size = Pt(10)
    r_p1.font.color.rgb = RGBColor(180, 83, 9)
    
    r_body2 = cp.add_run("• Owner / Executive Officer Password: ")
    r_body2.font.size = Pt(10)
    
    r_p2 = cp.add_run("Samiha#2026\n")
    r_p2.font.bold = True
    r_p2.font.size = Pt(10)
    r_p2.font.color.rgb = RGBColor(180, 83, 9)
    
    r_body3 = cp.add_run("• Web API Endpoint: POST /api/auth/login")
    r_body3.font.size = Pt(9.5)
    r_body3.font.color.rgb = RGBColor(71, 85, 105)

    doc.add_paragraph().paragraph_format.space_after = Pt(8)

    def add_heading(text):
        h = doc.add_paragraph()
        h.paragraph_format.space_before = Pt(14)
        h.paragraph_format.space_after = Pt(6)
        r = h.add_run(text)
        r.font.name = "Calibri"
        r.font.size = Pt(13)
        r.font.bold = True
        r.font.color.rgb = RGBColor(30, 41, 59)
        return h

    def format_table(table, col_widths, headers, data):
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        # Header Row
        hdr_row = table.rows[0]
        for idx, h_text in enumerate(headers):
            cell = hdr_row.cells[idx]
            cell.width = col_widths[idx]
            set_cell_background(cell, "0F172A") # Slate 900
            set_cell_margins(cell, top=100, bottom=100, left=120, right=120)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            r = p.add_run(h_text)
            r.font.name = "Calibri"
            r.font.size = Pt(9.5)
            r.font.bold = True
            r.font.color.rgb = RGBColor(255, 255, 255)
            
        # Data Rows
        for r_idx, row_data in enumerate(data):
            row = table.add_row()
            bg_color = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
            for c_idx, val in enumerate(row_data):
                cell = row.cells[c_idx]
                cell.width = col_widths[c_idx]
                set_cell_background(cell, bg_color)
                set_cell_margins(cell, top=80, bottom=80, left=120, right=120)
                p = cell.paragraphs[0]
                r = p.add_run(str(val))
                r.font.name = "Calibri"
                r.font.size = Pt(9)
                if c_idx == 0:
                    r.font.bold = True
                    r.font.color.rgb = RGBColor(15, 23, 42)
                elif "samiha@" in str(val) or "Samiha#" in str(val):
                    r.font.bold = True
                    r.font.color.rgb = RGBColor(180, 83, 9)
                else:
                    r.font.color.rgb = RGBColor(51, 65, 85)

    # Section 2: Administrative & Executive
    add_heading("1. Administrative & Executive Management")
    t1 = doc.add_table(rows=1, cols=6)
    w1 = [Inches(1.0), Inches(1.5), Inches(0.8), Inches(1.4), Inches(1.0), Inches(1.3)]
    h1 = ["Role", "Staff Name", "Code", "Login Email", "Password", "Access Scope"]
    d1 = [
        ["owner", "A.B Mohamed Abdul Kasim", "EMP0003", "owner@samiha.local", "Samiha#2026", "Executive P&L, Daily Collections, Owner KPI"],
        ["admin", "System Administrator", "ADMIN01", "admin@samiha.local", "samiha@123", "Full Admin, Master Setup, Branches, Audit"],
    ]
    format_table(t1, w1, h1, d1)

    # Section 3: Operations & Nursing
    add_heading("2. Front-Desk, Nursing & Inpatient Ward")
    t2 = doc.add_table(rows=1, cols=6)
    w2 = [Inches(1.0), Inches(1.4), Inches(0.8), Inches(1.4), Inches(1.0), Inches(1.4)]
    h2 = ["Role", "Staff Name", "Code", "Login Email", "Password", "Access Scope"]
    d2 = [
        ["reception", "Fathima Reception", "REC01", "reception@samiha.local", "samiha@123", "Patient Intake, UHID, Booking, Queue Tokens"],
        ["counselor", "Anita Counselor", "CNS01", "counselor@samiha.local", "samiha@123", "Counseling, Package Intake, Sliding Concessions"],
        ["nurse", "Sister Mary (M.A.)", "NUR01", "nurse@samiha.local", "samiha@123", "Triage, Vitals (BP, Temp, BMI), Room Queue Call"],
        ["ward", "Ward Sister Leela", "WRD01", "ward@samiha.local", "samiha@123", "IPD Admissions, Bed Allotment, Housekeeping"],
    ]
    format_table(t2, w2, h2, d2)

    # Section 4: Diagnostics, Pharmacy & Cashier
    add_heading("3. Diagnostics, Pharmacy & Cash Desk")
    t3 = doc.add_table(rows=1, cols=6)
    w3 = [Inches(1.0), Inches(1.4), Inches(0.8), Inches(1.4), Inches(1.0), Inches(1.4)]
    h3 = ["Role", "Staff Name", "Code", "Login Email", "Password", "Department / Scope"]
    d3 = [
        ["cashier", "Kavitha Cashier", "CSH01", "cashier@samiha.local", "samiha@123", "Consultation Fees, Billing, UPI/Cash, Daybook"],
        ["lab", "Ravi Lab Technician", "LAB01", "lab@samiha.local", "samiha@123", "Sample Draw, Barcode Labeling, Lab Entry"],
        ["pharmacy", "Suresh Pharmacist", "PHR01", "pharmacy@samiha.local", "samiha@123", "Formulary Batches, Dispensing, OTC Sales"],
        ["pharmacy_sales", "Samiha Pharmacy Sales", "PHRS01", "pharmacysales@samiha.local", "samiha@123", "Dispensing, OTC Counter Sales, Bills, Alerts"],
    ]
    format_table(t3, w3, h3, d3)

    # Section 5: Doctors
    add_heading("4. Consultant Doctors & Clinical Specialists")
    t4 = doc.add_table(rows=1, cols=6)
    w4 = [Inches(1.4), Inches(1.3), Inches(0.7), Inches(1.3), Inches(1.1), Inches(0.9)]
    h4 = ["Doctor Name", "Specialty", "Code", "Login Email", "Mobile No.", "Password"]
    d4 = [
        ["Dr. Imran Sheikh", "Internal Medicine", "DOC01", "imran@samiha.local", "919840110001", "samiha@123"],
        ["Dr. Sara Ahmed", "Pediatrics", "DOC02", "sara@samiha.local", "919840110002", "samiha@123"],
        ["Dr. Nafisa Rahman", "Gynecology & Obs", "DOC03", "nafisa@samiha.local", "919840110003", "samiha@123"],
        ["Dr. Vikram Rao", "Orthopedics", "DOC04", "vikram@samiha.local", "919840110004", "samiha@123"],
        ["Dr. Priya Menon", "Dermatology", "DOC05", "priya@samiha.local", "919840110005", "samiha@123"],
        ["Dr. Arif Hussain", "Cardiology", "DOC06", "arif@samiha.local", "919840110006", "samiha@123"],
        ["Dr. Neha Kulkarni", "Dental Surgery", "DOC07", "neha@samiha.local", "919840110007", "samiha@123"],
        ["Dr. Tariq Anwar", "Orthopedics", "DOC09", "tariq@samiha.local", "—", "samiha@123"],
    ]
    format_table(t4, w4, h4, d4)

    # Section 6: Security & Policy
    add_heading("5. Security Policies & Password Updating")
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(4)
    sp.add_run(
        "1. Changing Passwords: Staff can change their credentials via POST /api/auth/change-password.\n"
        "2. Admin Resets: System Administrators can reset credentials via the Staff Management Console.\n"
        "3. Cryptographic Storage: All passwords are salted and hashed with Node.js crypto scrypt (16-byte salt, 64-byte key).\n"
        "4. Session Tokens: Authentication produces signed JWT Bearer tokens valid for 24 hours."
    ).font.size = Pt(9.5)

    doc.save(output_path)
    print(f"Successfully generated DOCX: {output_path}")

def create_html(output_path):
    html_content = """<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Samiha Polyclinic & Diagnostics ERP — Credentials Directory</title>
  <style>
    @page {
      size: A4;
      margin: 12mm 15mm;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      line-height: 1.4;
      font-size: 11px;
    }
    .header-box {
      border-bottom: 2px solid #0284c7;
      padding-bottom: 8px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .clinic-title {
      font-size: 16px;
      font-weight: 800;
      color: #0369a1;
      letter-spacing: 0.5px;
    }
    .doc-subtitle {
      font-size: 18px;
      font-weight: 700;
      color: #0f172a;
      margin-top: 2px;
    }
    .badge-confidential {
      background: #fef2f2;
      color: #dc2626;
      border: 1px solid #fecaca;
      padding: 3px 8px;
      border-radius: 4px;
      font-weight: 700;
      font-size: 10px;
      text-transform: uppercase;
    }
    .callout-box {
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      border-radius: 6px;
      padding: 10px 14px;
      margin-bottom: 14px;
    }
    .callout-title {
      font-size: 12px;
      font-weight: 700;
      color: #0369a1;
      margin-bottom: 4px;
    }
    .callout-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      font-size: 10.5px;
    }
    .callout-grid b { color: #0f172a; }
    .pw-badge {
      background: #fef3c7;
      color: #b45309;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 3px;
      font-family: monospace;
    }
    h2 {
      font-size: 12px;
      font-weight: 700;
      color: #1e293b;
      margin: 12px 0 6px 0;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
      font-size: 10px;
    }
    th {
      background: #0f172a;
      color: #ffffff;
      padding: 6px 8px;
      text-align: left;
      font-weight: 600;
    }
    td {
      padding: 5px 8px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: middle;
    }
    tr:nth-child(even) td {
      background: #f8fafc;
    }
    .role-cell {
      font-weight: 700;
      color: #0f172a;
    }
    .code-cell {
      font-family: monospace;
      color: #64748b;
    }
    .pw-cell {
      font-family: monospace;
      font-weight: 700;
      color: #b45309;
    }
    .footer-note {
      margin-top: 10px;
      padding: 8px 12px;
      background: #f1f5f9;
      border-radius: 4px;
      font-size: 9.5px;
      color: #475569;
    }
  </style>
</head>
<body>

  <div class="header-box">
    <div>
      <div class="clinic-title">SAMIHA POLYCLINIC & DIAGNOSTICS ERP</div>
      <div class="doc-subtitle">System Users, Roles & Default Credentials Directory</div>
    </div>
    <div>
      <span class="badge-confidential">Restricted / Staff Reference</span>
    </div>
  </div>

  <div class="callout-box">
    <div class="callout-title">🔑 Quick Authentication Guidelines</div>
    <div class="callout-grid">
      <div><b>Login Field:</b> Accepts Email OR Staff Code</div>
      <div><b>Default Staff Password:</b> <span class="pw-badge">samiha@123</span></div>
      <div><b>Executive Owner Password:</b> <span class="pw-badge">Samiha#2026</span></div>
    </div>
  </div>

  <h2>1. Administrative & Executive Management</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 12%;">Role</th>
        <th style="width: 25%;">Staff Name</th>
        <th style="width: 12%;">Staff Code</th>
        <th style="width: 23%;">Login Email</th>
        <th style="width: 15%;">Default Password</th>
        <th style="width: 13%;">Branch Scope</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="role-cell">owner</td>
        <td>A.B Mohamed Abdul Kasim</td>
        <td class="code-cell">EMP0003</td>
        <td>owner@samiha.local</td>
        <td class="pw-cell">Samiha#2026</td>
        <td>All Branches</td>
      </tr>
      <tr>
        <td class="role-cell">admin</td>
        <td>System Administrator</td>
        <td class="code-cell">ADMIN01</td>
        <td>admin@samiha.local</td>
        <td class="pw-cell">samiha@123</td>
        <td>All Branches</td>
      </tr>
    </tbody>
  </table>

  <h2>2. Front-Desk, Nursing & Inpatient Ward</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 12%;">Role</th>
        <th style="width: 25%;">Staff Name</th>
        <th style="width: 12%;">Staff Code</th>
        <th style="width: 23%;">Login Email</th>
        <th style="width: 15%;">Default Password</th>
        <th style="width: 13%;">Department</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="role-cell">reception</td>
        <td>Fathima Reception</td>
        <td class="code-cell">REC01</td>
        <td>reception@samiha.local</td>
        <td class="pw-cell">samiha@123</td>
        <td>Front Desk</td>
      </tr>
      <tr>
        <td class="role-cell">counselor</td>
        <td>Anita Counselor</td>
        <td class="code-cell">CNS01</td>
        <td>counselor@samiha.local</td>
        <td class="pw-cell">samiha@123</td>
        <td>Counseling</td>
      </tr>
      <tr>
        <td class="role-cell">nurse</td>
        <td>Sister Mary (M.A.)</td>
        <td class="code-cell">NUR01</td>
        <td>nurse@samiha.local</td>
        <td class="pw-cell">samiha@123</td>
        <td>Triage / Vitals</td>
      </tr>
      <tr>
        <td class="role-cell">ward</td>
        <td>Ward Sister Leela</td>
        <td class="code-cell">WRD01</td>
        <td>ward@samiha.local</td>
        <td class="pw-cell">samiha@123</td>
        <td>Inpatient Ward</td>
      </tr>
    </tbody>
  </table>

  <h2>3. Diagnostics, Pharmacy & Cash Desk</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 12%;">Role</th>
        <th style="width: 25%;">Staff Name</th>
        <th style="width: 12%;">Staff Code</th>
        <th style="width: 23%;">Login Email</th>
        <th style="width: 15%;">Default Password</th>
        <th style="width: 13%;">Department</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="role-cell">cashier</td>
        <td>Kavitha Cashier</td>
        <td class="code-cell">CSH01</td>
        <td>cashier@samiha.local</td>
        <td class="pw-cell">samiha@123</td>
        <td>Billing & Cash</td>
      </tr>
      <tr>
        <td class="role-cell">lab</td>
        <td>Ravi Lab Technician</td>
        <td class="code-cell">LAB01</td>
        <td>lab@samiha.local</td>
        <td class="pw-cell">samiha@123</td>
        <td>Diagnostics Lab</td>
      </tr>
      <tr>
        <td class="role-cell">pharmacy</td>
        <td>Suresh Pharmacist</td>
        <td class="code-cell">PHR01</td>
        <td>pharmacy@samiha.local</td>
        <td class="pw-cell">samiha@123</td>
        <td>Central Pharmacy</td>
      </tr>
    </tbody>
  </table>

  <h2>4. Consultant Doctors & Clinical Specialists</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 24%;">Doctor Name</th>
        <th style="width: 20%;">Specialty / Dept</th>
        <th style="width: 10%;">Staff Code</th>
        <th style="width: 20%;">Login Email</th>
        <th style="width: 14%;">Mobile</th>
        <th style="width: 12%;">Password</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="role-cell">Dr. Imran Sheikh</td>
        <td>Internal Medicine</td>
        <td class="code-cell">DOC01</td>
        <td>imran@samiha.local</td>
        <td>919840110001</td>
        <td class="pw-cell">samiha@123</td>
      </tr>
      <tr>
        <td class="role-cell">Dr. Sara Ahmed</td>
        <td>Pediatrics</td>
        <td class="code-cell">DOC02</td>
        <td>sara@samiha.local</td>
        <td>919840110002</td>
        <td class="pw-cell">samiha@123</td>
      </tr>
      <tr>
        <td class="role-cell">Dr. Nafisa Rahman</td>
        <td>Gynecology & Obs</td>
        <td class="code-cell">DOC03</td>
        <td>nafisa@samiha.local</td>
        <td>919840110003</td>
        <td class="pw-cell">samiha@123</td>
      </tr>
      <tr>
        <td class="role-cell">Dr. Vikram Rao</td>
        <td>Orthopedics</td>
        <td class="code-cell">DOC04</td>
        <td>vikram@samiha.local</td>
        <td>919840110004</td>
        <td class="pw-cell">samiha@123</td>
      </tr>
      <tr>
        <td class="role-cell">Dr. Priya Menon</td>
        <td>Dermatology</td>
        <td class="code-cell">DOC05</td>
        <td>priya@samiha.local</td>
        <td>919840110005</td>
        <td class="pw-cell">samiha@123</td>
      </tr>
      <tr>
        <td class="role-cell">Dr. Arif Hussain</td>
        <td>Cardiology</td>
        <td class="code-cell">DOC06</td>
        <td>arif@samiha.local</td>
        <td>919840110006</td>
        <td class="pw-cell">samiha@123</td>
      </tr>
      <tr>
        <td class="role-cell">Dr. Neha Kulkarni</td>
        <td>Dental Surgery</td>
        <td class="code-cell">DOC07</td>
        <td>neha@samiha.local</td>
        <td>919840110007</td>
        <td class="pw-cell">samiha@123</td>
      </tr>
      <tr>
        <td class="role-cell">Dr. Tariq Anwar</td>
        <td>Orthopedics</td>
        <td class="code-cell">DOC09</td>
        <td>tariq@samiha.local</td>
        <td>—</td>
        <td class="pw-cell">samiha@123</td>
      </tr>
    </tbody>
  </table>

  <div class="footer-note">
    <b>Security Notice:</b> Passwords can be updated at <code>POST /api/auth/change-password</code> or managed via the Staff Administration console. All passwords are encrypted with <code>scrypt</code> hashes.
  </div>

</body>
</html>
"""
    with open(output_path, "w", encoding="utf-8") as f:
        f.write(html_content)
    print(f"Successfully generated HTML for printing: {output_path}")

if __name__ == "__main__":
    docs_dir = os.path.abspath("docs")
    docx_file = os.path.join(docs_dir, "DEFAULT_CREDENTIALS_AND_USERS.docx")
    html_temp = os.path.join(docs_dir, "temp_credentials_print.html")
    pdf_file = os.path.join(docs_dir, "DEFAULT_CREDENTIALS_AND_USERS.pdf")

    create_docx(docx_file)
    create_html(html_temp)
