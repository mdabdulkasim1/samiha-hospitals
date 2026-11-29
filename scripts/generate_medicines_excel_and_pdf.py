# -*- coding: utf-8 -*-
import json
import os
import sys
from datetime import datetime
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.pdfgen import canvas

DATA_PATH = os.path.join(os.path.dirname(__file__), 'prod_medicines_data.json')
ARTIFACTS_DIR = r'C:\Users\madha\.gemini\antigravity\brain\62d696ed-9da0-4fb2-89f3-652863793ac9'
PROJECT_REPORTS_DIR = os.path.join(os.path.dirname(__file__), '..', 'reports')

os.makedirs(PROJECT_REPORTS_DIR, exist_ok=True)
os.makedirs(ARTIFACTS_DIR, exist_ok=True)

with open(DATA_PATH, 'r', encoding='utf-8') as f:
    medicines = json.load(f)

print(f"Loaded {len(medicines)} medicines.")

# ==============================================================================
# 1. EXCEL GENERATION (.xlsx)
# ==============================================================================
wb = Workbook()
ws = wb.active
ws.title = "Medicine Master List"
ws.views.sheetView[0].showGridLines = True

# Colors
navy_header_fill = PatternFill(start_color="1B365D", end_color="1B365D", fill_type="solid")
table_header_fill = PatternFill(start_color="2A4D69", end_color="2A4D69", fill_type="solid")
alt_row_fill = PatternFill(start_color="F5F8FA", end_color="F5F8FA", fill_type="solid")
white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
highlight_mfr_fill = PatternFill(start_color="EAF2F8", end_color="EAF2F8", fill_type="solid")

thin_border_side = Side(border_style="thin", color="D0D7DE")
border_thin = Border(left=thin_border_side, right=thin_border_side, top=thin_border_side, bottom=thin_border_side)
thick_bottom_side = Side(border_style="medium", color="1B365D")
header_border = Border(left=thin_border_side, right=thin_border_side, top=thin_border_side, bottom=thick_bottom_side)

font_title = Font(name="Segoe UI", size=16, bold=True, color="FFFFFF")
font_subtitle = Font(name="Segoe UI", size=10, italic=False, color="D9E2EC")
font_meta = Font(name="Segoe UI", size=9, bold=True, color="4B5563")

font_col_header = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
font_data = Font(name="Segoe UI", size=9, color="1F2937")
font_data_bold = Font(name="Segoe UI", size=9, bold=True, color="111827")
font_code = Font(name="Consolas", size=9, bold=True, color="0F5132")
font_mfr = Font(name="Segoe UI", size=9, bold=True, color="854D0E")

# Title Banner (Rows 1 to 3)
ws.merge_cells("A1:S1")
ws["A1"] = "SAMIHA POLYCLINIC & DIAGNOSTICS"
ws["A1"].font = font_title
ws["A1"].fill = navy_header_fill
ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
ws.row_dimensions[1].height = 28

ws.merge_cells("A2:S2")
ws["A2"] = "CARE • COMPASSION • COMMITMENT  |  Nethaji Road, Melapalayam – 627 005  |  Phone: +91 72007 50420"
ws["A2"].font = font_subtitle
ws["A2"].fill = navy_header_fill
ws["A2"].alignment = Alignment(horizontal="center", vertical="center")
ws.row_dimensions[2].height = 18

ws.merge_cells("A3:S3")
ws["A3"] = f"PHARMACY MEDICINE MASTER CATALOGUE (PRODUCTION DATABASE)  —  Generated on {datetime.now().strftime('%d-%b-%Y %I:%M %p')}  —  Total Medicines: {len(medicines)}"
ws["A3"].font = font_meta
ws["A3"].alignment = Alignment(horizontal="left", vertical="center")
ws.row_dimensions[3].height = 20

# Column Headers (Row 4)
headers = [
    ("S.No", 6, "center"),
    ("Item Code", 22, "center"),
    ("Medicine Name", 32, "left"),
    ("MFR", 10, "center"),
    ("Manufacturer Name", 28, "left"),
    ("Generic / Composition", 34, "left"),
    ("Dosage Form", 14, "center"),
    ("Strength", 14, "center"),
    ("Pack Size", 12, "center"),
    ("Category", 16, "left"),
    ("HSN Code", 14, "center"),
    ("GST %", 10, "right"),
    ("Purchase Price (₹)", 18, "right"),
    ("MRP (₹)", 14, "right"),
    ("Unit Rate (₹)", 14, "right"),
    ("Current Stock", 14, "right"),
    ("Batches", 10, "center"),
    ("Schedule", 12, "center"),
    ("Status", 12, "center")
]

start_row = 4
ws.row_dimensions[start_row].height = 26

for col_idx, (col_name, col_width, col_align) in enumerate(headers, start=1):
    cell = ws.cell(row=start_row, column=col_idx, value=col_name)
    cell.font = font_col_header
    cell.fill = table_header_fill
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    cell.border = header_border
    col_letter = get_column_letter(col_idx)
    ws.column_dimensions[col_letter].width = col_width

# Data Rows
for idx, med in enumerate(medicines, start=1):
    row_num = start_row + idx
    ws.row_dimensions[row_num].height = 20
    is_even = (idx % 2 == 0)
    current_fill = alt_row_fill if is_even else white_fill

    purchase_price = float(med.get("purchase_price") or 0)
    mrp = float(med.get("mrp") or 0)
    unit_rate = float(med.get("unit_rate") or 0)
    tax_pct = float(med.get("tax_pct") or 0)
    stock = float(med.get("current_stock") or 0)
    batch_count = int(med.get("batch_count") or 0)
    status_str = "Active" if med.get("active") else "Inactive"

    row_data = [
        (idx, "center", font_data, current_fill, None),
        (med.get("code") or "", "center", font_code, current_fill, None),
        (med.get("name") or "", "left", font_data_bold, current_fill, None),
        (med.get("mfr") or "", "center", font_mfr, highlight_mfr_fill, None),
        (med.get("manufacturer") or "", "left", font_data, current_fill, None),
        (med.get("generic_name") or "", "left", font_data, current_fill, None),
        (str(med.get("form") or "").capitalize(), "center", font_data, current_fill, None),
        (med.get("strength") or "", "center", font_data, current_fill, None),
        (med.get("pack_size") or "", "center", font_data, current_fill, None),
        (med.get("category") or "General", "left", font_data, current_fill, None),
        (med.get("hsn") or "", "center", font_data, current_fill, None),
        (tax_pct, "right", font_data, current_fill, "0.00%"),
        (purchase_price, "right", font_data, current_fill, '"₹"#,##0.00'),
        (mrp, "right", font_data_bold, current_fill, '"₹"#,##0.00'),
        (unit_rate, "right", font_data, current_fill, '"₹"#,##0.00'),
        (stock, "right", font_data_bold if stock > 0 else font_data, current_fill, '#,##0'),
        (batch_count, "center", font_data, current_fill, None),
        (med.get("schedule_type") or "OTC", "center", font_data, current_fill, None),
        (status_str, "center", font_data, current_fill, None)
    ]

    for col_idx, (val, align, font_style, fill_style, num_fmt) in enumerate(row_data, start=1):
        cell = ws.cell(row=row_num, column=col_idx, value=val)
        cell.font = font_style
        cell.fill = fill_style
        cell.alignment = Alignment(horizontal=align, vertical="center")
        cell.border = border_thin
        if num_fmt:
            cell.number_format = num_fmt

# Freeze Panes below headers (Row 5)
ws.freeze_panes = "C5"

# Auto-filter on row 4
ws.auto_filter.ref = f"A4:S{start_row + len(medicines)}"

excel_paths = [
    os.path.join(PROJECT_REPORTS_DIR, "samiha_production_medicines.xlsx"),
    os.path.join(ARTIFACTS_DIR, "samiha_production_medicines.xlsx")
]
for p in excel_paths:
    wb.save(p)
    print(f"Saved Excel workbook to: {p}")


# ==============================================================================
# 2. PDF GENERATION (.pdf)
# ==============================================================================
class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super(NumberedCanvas, self).__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super(NumberedCanvas, self).showPage()
        super(NumberedCanvas, self).save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        self.setFont("Helvetica-Bold", 11)
        self.setFillColor(colors.HexColor("#1B365D"))
        # Top Header Banner text
        self.drawString(36, 565, "SAMIHA POLYCLINIC & DIAGNOSTICS")
        
        self.setFont("Helvetica", 7.5)
        self.setFillColor(colors.HexColor("#4B5563"))
        self.drawString(36, 553, "CARE • COMPASSION • COMMITMENT  |  Nethaji Road, Melapalayam – 627 005  |  Phone: +91 72007 50420")
        
        self.setFont("Helvetica-Bold", 8.5)
        self.setFillColor(colors.HexColor("#0F5132"))
        self.drawRightString(806, 565, "PRODUCTION MEDICINES MASTER LIST")
        
        self.setFont("Helvetica", 7.5)
        self.setFillColor(colors.HexColor("#4B5563"))
        self.drawRightString(806, 553, f"Total Items: {len(medicines)}  |  Printed: {datetime.now().strftime('%d-%b-%Y %H:%M')}")
        
        # Header Rule
        self.setStrokeColor(colors.HexColor("#1B365D"))
        self.setLineWidth(1)
        self.line(36, 545, 806, 545)
        
        # Footer
        self.setStrokeColor(colors.HexColor("#D0D7DE"))
        self.setLineWidth(0.5)
        self.line(36, 28, 806, 28)
        
        self.setFont("Helvetica", 7.5)
        self.setFillColor(colors.HexColor("#6B7280"))
        self.drawString(36, 18, "Confidential — For Internal Pharmacy & Clinical Reference Only")
        self.drawRightString(806, 18, f"Page {self._pageNumber} of {page_count}")
        self.restoreState()


pdf_paths = [
    os.path.join(PROJECT_REPORTS_DIR, "samiha_production_medicines.pdf"),
    os.path.join(ARTIFACTS_DIR, "samiha_production_medicines.pdf")
]

doc = SimpleDocTemplate(
    pdf_paths[0],
    pagesize=landscape(A4),
    leftMargin=36,
    rightMargin=36,
    topMargin=58,
    bottomMargin=38
)

styles = getSampleStyleSheet()

p_head = ParagraphStyle('HeadStyle', parent=styles['Normal'], fontName='Helvetica-Bold', fontSize=7.5, leading=9, textColor=colors.white, alignment=1)
p_num = ParagraphStyle('NumStyle', parent=styles['Normal'], fontName='Helvetica', fontSize=7, leading=8.5, alignment=1)
p_code = ParagraphStyle('CodeStyle', parent=styles['Normal'], fontName='Helvetica-Bold', fontSize=6.5, leading=8, textColor=colors.HexColor("#0F5132"))
p_name = ParagraphStyle('NameStyle', parent=styles['Normal'], fontName='Helvetica-Bold', fontSize=7.5, leading=9, textColor=colors.HexColor("#111827"))
p_mfr = ParagraphStyle('MfrStyle', parent=styles['Normal'], fontName='Helvetica-Bold', fontSize=7, leading=8.5, alignment=1, textColor=colors.HexColor("#854D0E"))
p_text = ParagraphStyle('TextStyle', parent=styles['Normal'], fontName='Helvetica', fontSize=6.5, leading=8, textColor=colors.HexColor("#1F2937"))
p_gen = ParagraphStyle('GenStyle', parent=styles['Normal'], fontName='Helvetica-Oblique', fontSize=6.5, leading=8, textColor=colors.HexColor("#4B5563"))
p_curr = ParagraphStyle('CurrStyle', parent=styles['Normal'], fontName='Helvetica', fontSize=7, leading=8.5, alignment=2, textColor=colors.HexColor("#111827"))
p_curr_b = ParagraphStyle('CurrBStyle', parent=styles['Normal'], fontName='Helvetica-Bold', fontSize=7, leading=8.5, alignment=2, textColor=colors.HexColor("#111827"))
p_center = ParagraphStyle('CenterStyle', parent=styles['Normal'], fontName='Helvetica', fontSize=7, leading=8.5, alignment=1)

# Columns widths (Total: 842 - 72 = 770 pt)
# 1. # (22)
# 2. Code (70)
# 3. Medicine Name (125)
# 4. MFR (36)
# 5. Manufacturer (95)
# 6. Generic / Composition (135)
# 7. Form / Pack (60)
# 8. HSN (45)
# 9. GST% (26)
# 10. Cost ₹ (48)
# 11. MRP ₹ (48)
# 12. Stock (60)
col_widths = [22, 70, 125, 36, 95, 135, 60, 45, 26, 48, 48, 60]

table_data = [[
    Paragraph("<b>#</b>", p_head),
    Paragraph("<b>Item Code</b>", p_head),
    Paragraph("<b>Medicine Name</b>", p_head),
    Paragraph("<b>MFR</b>", p_head),
    Paragraph("<b>Manufacturer</b>", p_head),
    Paragraph("<b>Generic / Composition</b>", p_head),
    Paragraph("<b>Form & Pack</b>", p_head),
    Paragraph("<b>HSN</b>", p_head),
    Paragraph("<b>GST%</b>", p_head),
    Paragraph("<b>Cost ₹</b>", p_head),
    Paragraph("<b>MRP ₹</b>", p_head),
    Paragraph("<b>Stock</b>", p_head),
]]

for idx, m in enumerate(medicines, start=1):
    cost_val = float(m.get("purchase_price") or 0)
    mrp_val = float(m.get("mrp") or 0)
    gst_val = float(m.get("tax_pct") or 0)
    stock_val = float(m.get("current_stock") or 0)
    
    form_str = str(m.get("form") or "").capitalize()
    pack_str = str(m.get("pack_size") or "").strip()
    fp_display = f"{form_str} ({pack_str})" if pack_str else form_str

    row = [
        Paragraph(str(idx), p_num),
        Paragraph(m.get("code") or "", p_code),
        Paragraph(m.get("name") or "", p_name),
        Paragraph(m.get("mfr") or "", p_mfr),
        Paragraph(m.get("manufacturer") or "-", p_text),
        Paragraph(m.get("generic_name") or "-", p_gen),
        Paragraph(fp_display, p_text),
        Paragraph(m.get("hsn") or "-", p_center),
        Paragraph(f"{gst_val:.0f}%", p_center),
        Paragraph(f"{cost_val:.2f}", p_curr),
        Paragraph(f"{mrp_val:.2f}", p_curr_b),
        Paragraph(f"{int(stock_val)}" if stock_val > 0 else "0", p_curr_b if stock_val > 0 else p_curr),
    ]
    table_data.append(row)

pdf_table = Table(table_data, colWidths=col_widths, repeatRows=1)
pdf_table.setStyle(TableStyle([
    ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#1B365D")),
    ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
    ('ALIGN', (0, 0), (-1, 0), 'CENTER'),
    ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ('BOTTOMPADDING', (0, 0), (-1, 0), 4),
    ('TOPPADDING', (0, 0), (-1, 0), 4),
    ('INNERGRID', (0, 0), (-1, -1), 0.3, colors.HexColor("#E5E7EB")),
    ('BOX', (0, 0), (-1, -1), 0.6, colors.HexColor("#1B365D")),
    ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor("#F9FAFB")]),
    ('TOPPADDING', (0, 1), (-1, -1), 2),
    ('BOTTOMPADDING', (0, 1), (-1, -1), 2),
]))

elements = [pdf_table]
doc.build(elements, canvasmaker=NumberedCanvas)

# Copy to artifacts directory
import shutil
shutil.copyfile(pdf_paths[0], pdf_paths[1])
print(f"Saved PDF to: {pdf_paths[0]} and {pdf_paths[1]}")
