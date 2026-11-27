import os
from reportlab.lib.pagesizes import letter, A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
from reportlab.lib.units import inch

def generate_pdf(output_path):
    doc = SimpleDocTemplate(
        output_path,
        pagesize=A4,
        leftMargin=36,
        rightMargin=36,
        topMargin=36,
        bottomMargin=36
    )

    styles = getSampleStyleSheet()
    
    # Custom styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=18,
        leading=22,
        textColor=colors.HexColor('#0f172a'),
        spaceAfter=2
    )

    org_style = ParagraphStyle(
        'OrgTitle',
        fontName='Helvetica-Bold',
        fontSize=10,
        leading=13,
        textColor=colors.HexColor('#0284c7'),
        spaceAfter=4
    )

    heading_style = ParagraphStyle(
        'SectionHeading',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=16,
        textColor=colors.HexColor('#1e293b'),
        spaceBefore=12,
        spaceAfter=6
    )

    cell_style = ParagraphStyle(
        'CellText',
        fontName='Helvetica',
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor('#334155')
    )

    cell_bold = ParagraphStyle(
        'CellBold',
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor('#0f172a')
    )

    cell_code = ParagraphStyle(
        'CellCode',
        fontName='Courier',
        fontSize=8,
        leading=10,
        textColor=colors.HexColor('#475569')
    )

    cell_pw = ParagraphStyle(
        'CellPW',
        fontName='Courier-Bold',
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor('#b45309')
    )

    hdr_style = ParagraphStyle(
        'HdrText',
        fontName='Helvetica-Bold',
        fontSize=9,
        leading=12,
        textColor=colors.white
    )

    callout_style = ParagraphStyle(
        'CalloutText',
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=colors.HexColor('#0369a1')
    )

    story = []

    # Header
    story.append(Paragraph("SAMIHA POLYCLINIC & DIAGNOSTICS ERP", org_style))
    story.append(Paragraph("System Users, Roles & Default Credentials Directory", title_style))
    story.append(Spacer(1, 8))

    # Callout Box
    callout_data = [
        [
            Paragraph("<b>🔑 Quick Authentication Guidelines:</b>", ParagraphStyle('CB', fontName='Helvetica-Bold', fontSize=9.5, textColor=colors.HexColor('#0369a1'))),
            Paragraph("• <b>Username:</b> Enter either Email OR Staff Code<br/>• <b>Staff & Doctors Password:</b> <font color='#b45309'><b>samiha@123</b></font><br/>• <b>Executive Owner Password:</b> <font color='#b45309'><b>Samiha#2026</b></font><br/>• <b>API Endpoint:</b> <font color='#475569'>POST /api/auth/login</font>", callout_style)
        ]
    ]
    callout_table = Table(callout_data, colWidths=[200, 320])
    callout_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f0f9ff')),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor('#bae6fd')),
        ('TOPPADDING', (0,0), (-1,-1), 8),
        ('BOTTOMPADDING', (0,0), (-1,-1), 8),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(callout_table)
    story.append(Spacer(1, 10))

    def make_table(headers, rows, col_widths):
        data = [[Paragraph(h, hdr_style) for h in headers]]
        for row in rows:
            formatted_row = []
            for idx, val in enumerate(row):
                if idx == 0:
                    formatted_row.append(Paragraph(val, cell_bold))
                elif idx == 2 and ("0" in val or "DOC" in val or "EMP" in val or "REC" in val or "ADMIN" in val or "CSH" in val or "LAB" in val or "PHR" in val or "WRD" in val or "NUR" in val or "CNS" in val):
                    formatted_row.append(Paragraph(val, cell_code))
                elif "samiha@" in val or "Samiha#" in val:
                    formatted_row.append(Paragraph(val, cell_pw))
                else:
                    formatted_row.append(Paragraph(val, cell_style))
            data.append(formatted_row)
        
        t = Table(data, colWidths=col_widths)
        t.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#0f172a')),
            ('ALIGN', (0,0), (-1,-1), 'LEFT'),
            ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
            ('TOPPADDING', (0,0), (-1,-1), 4),
            ('BOTTOMPADDING', (0,0), (-1,-1), 4),
            ('LEFTPADDING', (0,0), (-1,-1), 6),
            ('RIGHTPADDING', (0,0), (-1,-1), 6),
            ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f8fafc')]),
            ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#e2e8f0')),
        ]))
        return t

    # 1. Administrative & Executive Management
    story.append(Paragraph("1. Administrative & Executive Management", heading_style))
    h1 = ["Role", "Staff Name", "Code", "Login Email", "Password", "Access Scope"]
    w1 = [70, 120, 60, 110, 75, 85]
    d1 = [
        ["owner", "A.B Mohamed Abdul Kasim", "EMP0003", "owner@samiha.local", "Samiha#2026", "Executive KPI, P&L, Bank Rec."],
        ["admin", "System Administrator", "ADMIN01", "admin@samiha.local", "samiha@123", "Full System Admin & Branches"],
    ]
    story.append(make_table(h1, d1, w1))
    story.append(Spacer(1, 8))

    # 2. Front-Desk, Nursing & Inpatient Ward
    story.append(Paragraph("2. Front-Desk, Nursing & Inpatient Ward", heading_style))
    h2 = ["Role", "Staff Name", "Code", "Login Email", "Password", "Department / Scope"]
    w2 = [70, 120, 60, 110, 75, 85]
    d2 = [
        ["reception", "Fathima Reception", "REC01", "reception@samiha.local", "samiha@123", "UHID Intake, Appts, Tokens"],
        ["counselor", "Anita Counselor", "CNS01", "counselor@samiha.local", "samiha@123", "Counseling, Financial Concessions"],
        ["nurse", "Sister Mary (M.A.)", "NUR01", "nurse@samiha.local", "samiha@123", "Triage, Vitals (BP, Temp, BMI)"],
        ["ward", "Ward Sister Leela", "WRD01", "ward@samiha.local", "samiha@123", "IPD Admissions, Beds, Housekeeping"],
    ]
    story.append(make_table(h2, d2, w2))
    story.append(Spacer(1, 8))

    # 3. Diagnostics, Pharmacy & Cash Desk
    story.append(Paragraph("3. Diagnostics, Pharmacy & Cash Desk", heading_style))
    h3 = ["Role", "Staff Name", "Code", "Login Email", "Password", "Department / Scope"]
    w3 = [70, 120, 60, 110, 75, 85]
    d3 = [
        ["cashier", "Kavitha Cashier", "CSH01", "cashier@samiha.local", "samiha@123", "Consultation Fees, Billing, UPI"],
        ["lab", "Ravi Lab Technician", "LAB01", "lab@samiha.local", "samiha@123", "Sample Draw, Barcode, Results"],
        ["pharmacy", "Suresh Pharmacist", "PHR01", "pharmacy@samiha.local", "samiha@123", "Formulary, Dispensing, OTC Sale"],
        ["pharmacy_sales", "Samiha Pharmacy Sales", "PHRS01", "pharmacysales@samiha.local", "samiha@123", "Dispensing, OTC Sales, Bills, Alerts"],
    ]
    story.append(make_table(h3, d3, w3))
    story.append(Spacer(1, 8))

    # 4. Consultant Doctors & Clinical Specialists
    story.append(Paragraph("4. Consultant Doctors & Clinical Specialists", heading_style))
    h4 = ["Doctor Name", "Specialty / Dept", "Code", "Login Email", "Mobile No.", "Password"]
    w4 = [105, 105, 50, 110, 75, 75]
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
    story.append(make_table(h4, d4, w4))
    story.append(Spacer(1, 10))

    # Security Notes
    note_p = Paragraph(
        "<b>Security & Password Management:</b> Passwords can be changed via <code>POST /api/auth/change-password</code> or managed by Administrators. All credentials are encrypted with <code>scrypt</code> cryptographic hashes. Sessions authenticate using JWT Bearer tokens valid for 24 hours.",
        ParagraphStyle('Note', fontName='Helvetica', fontSize=8, leading=11, textColor=colors.HexColor('#64748b'))
    )
    story.append(note_p)

    doc.build(story)
    print(f"Successfully generated PDF: {output_path}")

if __name__ == '__main__':
    pdf_path = os.path.abspath("docs/DEFAULT_CREDENTIALS_AND_USERS.pdf")
    generate_pdf(pdf_path)
