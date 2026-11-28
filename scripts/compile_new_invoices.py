# -*- coding: utf-8 -*-
import json, re

def norm_exp(exp_str):
    exp_str = str(exp_str).strip()
    if not exp_str or exp_str in ['.', '-', '0.00', '0']:
        return '2030-12-31'
    m = re.match(r'^(\d{1,2})/(\d{2,4})$', exp_str)
    if m:
        month = int(m.group(1))
        year = int(m.group(2))
        if year < 100:
            year += 2000
        if month in [1, 3, 5, 7, 8, 10, 12]:
            day = 31
        elif month in [4, 6, 9, 11]:
            day = 30
        else:
            day = 29 if (year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)) else 28
        return f'{year:04d}-{month:02d}-{day:02d}'
    return '2030-12-31'

def create_code(name, strength='', form=''):
    base = re.sub(r'[^A-Z0-9]+', '-', (name + ' ' + strength + ' ' + form).upper()).strip('-')
    return base[:40]

new_invoices = []

# ==============================================================================
# 1. PEACELIFE SCIENCE (Invoice No: 331, 17 items, Net 4,752.00)
# ==============================================================================
peacelife_331_items = [
    {'name': 'PRIMOTAKE', 'form': 'tablet', 'pack': '10X10', 'batch': 'RHSF8267', 'exp': '11/27', 'qty': 1, 'free': 0, 'rate': 360.00, 'mrp': 2223.00, 'gst': 5.0, 'hsn': '21069099', 'amount': 360.00, 'mfr': 'PLS'},
    {'name': 'VOGLIVENT MG2 TAB', 'form': 'tablet', 'pack': '15S', 'batch': 'GE146005', 'exp': '06/28', 'qty': 20, 'free': 0, 'rate': 37.05, 'mrp': 262.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 741.00, 'mfr': 'PLS'},
    {'name': 'INTRAMOTO TABS', 'form': 'tablet', 'pack': '10X20', 'batch': '26S3GTA862', 'exp': '04/28', 'qty': 1, 'free': 0, 'rate': 560.00, 'mrp': 3710.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 560.00, 'mfr': 'PLS'},
    {'name': 'URIDOC 200', 'form': 'tablet', 'pack': '10X10', 'batch': 'PGT253072A', 'exp': '10/27', 'qty': 1, 'free': 0, 'rate': 375.00, 'mrp': 1405.00, 'gst': 5.0, 'hsn': '300450', 'amount': 375.00, 'mfr': 'PLS'},
    {'name': 'BELFUN SYP', 'form': 'syrup', 'pack': '200ML', 'batch': 'BDL1579', 'exp': '05/27', 'qty': 5, 'free': 0, 'rate': 32.00, 'mrp': 168.00, 'gst': 5.0, 'hsn': '21069099', 'amount': 160.00, 'mfr': 'PLS'},
    {'name': 'LANSOFIX 15 TAB', 'form': 'tablet', 'pack': '10X15', 'batch': 'MT263032', 'exp': '05/28', 'qty': 1, 'free': 0, 'rate': 200.00, 'mrp': 1150.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 200.00, 'mfr': 'PLS'},
    {'name': 'STOP', 'form': 'tablet', 'pack': '10*10', 'batch': 'P26A10B', 'exp': '12/27', 'qty': 30, 'free': 0, 'rate': 10.50, 'mrp': 50.00, 'gst': 5.0, 'hsn': '30049069', 'amount': 315.00, 'mfr': 'PLS'},
    {'name': 'BILASKA M TAB', 'form': 'tablet', 'pack': '10S X 10', 'batch': 'BKM25002', 'exp': '10/27', 'qty': 1, 'free': 0, 'rate': 385.00, 'mrp': 1873.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 385.00, 'mfr': 'PLS'},
    {'name': 'BILASKA M SYP', 'form': 'syrup', 'pack': '60ML', 'batch': 'ML250369', 'exp': '05/27', 'qty': 5, 'free': 0, 'rate': 37.00, 'mrp': 107.72, 'gst': 5.0, 'hsn': '30049099', 'amount': 185.00, 'mfr': 'PLS'},
    {'name': 'VITWAY TAB', 'form': 'tablet', 'pack': '10X10', 'batch': 'FT0952', 'exp': '08/27', 'qty': 1, 'free': 0, 'rate': 185.00, 'mrp': 1156.00, 'gst': 5.0, 'hsn': '21069099', 'amount': 185.00, 'mfr': 'PLS'},
    {'name': 'DOXOFINE LB 100 TAB', 'form': 'tablet', 'pack': '10X10', 'batch': 'MPT00426', 'exp': '03/28', 'qty': 1, 'free': 0, 'rate': 300.00, 'mrp': 1209.30, 'gst': 5.0, 'hsn': '30049039', 'amount': 300.00, 'mfr': 'PLS'},
    {'name': 'FINERAFT SYP', 'form': 'syrup', 'pack': '150ML', 'batch': 'LV26AL1021', 'exp': '12/27', 'qty': 5, 'free': 0, 'rate': 55.00, 'mrp': 168.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 275.00, 'mfr': 'PLS'},
    {'name': 'AZIPRIL 100 SYP', 'form': 'syrup', 'pack': '30ML', 'batch': 'PL25565E', 'exp': '08/27', 'qty': 3, 'free': 0, 'rate': 28.00, 'mrp': 68.50, 'gst': 5.0, 'hsn': '30042064', 'amount': 84.00, 'mfr': 'PLS'},
    {'name': 'POVIFIX SF OINT', 'form': 'ointment', 'pack': '15GM', 'batch': 'D50', 'exp': '06/28', 'qty': 7, 'free': 0, 'rate': 23.50, 'mrp': 112.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 164.50, 'mfr': 'PLS'},
    {'name': 'NITOFRESH MOUTH ULSER GEL 1S', 'form': 'gel', 'pack': '1S', 'batch': '2606533C', 'exp': '05/28', 'qty': 3, 'free': 0, 'rate': 20.00, 'mrp': 95.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 60.00, 'mfr': 'PLS'},
    {'name': 'POVIFIX OINT', 'form': 'ointment', 'pack': '15GM', 'batch': '2606144', 'exp': '05/28', 'qty': 3, 'free': 0, 'rate': 22.00, 'mrp': 56.25, 'gst': 5.0, 'hsn': '30049099', 'amount': 66.00, 'mfr': 'PLS'},
    {'name': 'THIABOAST INJ', 'form': 'injection', 'pack': '2ML X 10', 'batch': 'L098251SF', 'exp': '07/27', 'qty': 1, 'free': 0, 'rate': 110.00, 'mrp': 506.00, 'gst': 5.0, 'hsn': '30044090', 'amount': 110.00, 'mfr': 'PLS'},
]

new_invoices.append({
    'supplier': {
        'code': 'SUP-PEACE',
        'name': 'PEACELIFE SCIENCE',
        'contact_person': 'Sales Desk',
        'phone': '9443123456',
        'address': 'No.186, Upstairs, Senthamil Nagar, Pettai, Tirunelveli - 627010',
        'gstin': '33BOVPR4378J1Z2',
        'dl_number': 'TNY/1763/20B, TNY/1580/21B',
        'credit_days': 30
    },
    'purchase': {
        'invoice_no': '331',
        'invoice_date': '2026-11-27',
        'gross': 4525.50,
        'discount': 0.00,
        'tax': 226.26,
        'net': 4752.00,
        'paid': 4752.00,
        'status': 'paid',
        'notes': 'Invoice 331 (CASH)'
    },
    'items': peacelife_331_items
})

# ==============================================================================
# 2. PEACELIFE SCIENCE (Invoice No: 328, 5 items, Net 2,749.00)
# ==============================================================================
peacelife_328_items = [
    {'name': 'MEECO-G', 'form': 'tablet', 'pack': '10*10', 'batch': 'HLT-26017', 'exp': '12/27', 'qty': 20, 'free': 0, 'rate': 29.90, 'mrp': 160.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 598.00, 'mfr': 'PLS'},
    {'name': 'U-TEL40', 'form': 'tablet', 'pack': '10*10', 'batch': 'FTUL-1844', 'exp': '01/28', 'qty': 20, 'free': 0, 'rate': 16.00, 'mrp': 67.00, 'gst': 5.0, 'hsn': '300490', 'amount': 320.00, 'mfr': 'PLS'},
    {'name': 'VILDAFIX M TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'ART082692A', 'exp': '07/28', 'qty': 10, 'free': 0, 'rate': 30.00, 'mrp': 130.00, 'gst': 5.0, 'hsn': '300490', 'amount': 300.00, 'mfr': 'AAKA'},
    {'name': 'RYPSIN-BRD', 'form': 'tablet', 'pack': '10*10', 'batch': 'SHT-26812', 'exp': '08/28', 'qty': 10, 'free': 0, 'rate': 30.00, 'mrp': 190.00, 'gst': 5.0, 'hsn': '300490', 'amount': 300.00, 'mfr': 'MFL'},
    {'name': 'ADN-MR', 'form': 'tablet', 'pack': '20*10', 'batch': 'LT2509162', 'exp': '08/27', 'qty': 50, 'free': 0, 'rate': 22.00, 'mrp': 2380.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 1100.00, 'mfr': 'LUPN'},
]

new_invoices.append({
    'supplier': {
        'code': 'SUP-PEACE',
        'name': 'PEACELIFE SCIENCE',
        'contact_person': 'Sales Desk',
        'phone': '9443123456',
        'address': 'No.186, Upstairs, Senthamil Nagar, Pettai, Tirunelveli - 627010',
        'gstin': '33BOVPR4378J1Z2',
        'dl_number': 'TNY/1763/20B, TNY/1580/21B',
        'credit_days': 30
    },
    'purchase': {
        'invoice_no': '328',
        'invoice_date': '2026-11-26',
        'gross': 2618.00,
        'discount': 0.00,
        'tax': 130.90,
        'net': 2749.00,
        'paid': 0.00,
        'status': 'received',
        'notes': 'Invoice 328 (CREDIT)'
    },
    'items': peacelife_328_items
})

# ==============================================================================
# 3. DR. JAS PHARMACEUTICALS (Invoice No: A000670, 5 items, Net 4,625.00)
# ==============================================================================
dr_jas_items = [
    {'name': 'JASPAN-40', 'form': 'tablet', 'pack': '10*10', 'batch': 'GT611003G', 'exp': '10/28', 'qty': 10, 'free': 15, 'rate': 80.43, 'mrp': 105.00, 'gst': 5.0, 'hsn': '300490', 'amount': 804.30, 'mfr': 'JAS'},
    {'name': 'LEVOJAS-M', 'form': 'tablet', 'pack': '10*10', 'batch': 'GT603069C', 'exp': '02/28', 'qty': 10, 'free': 15, 'rate': 84.26, 'mrp': 110.00, 'gst': 5.0, 'hsn': '300490', 'amount': 842.60, 'mfr': 'JAS'},
    {'name': 'RAPJAS-D', 'form': 'tablet', 'pack': '10*10', 'batch': 'HLC26029', 'exp': '05/28', 'qty': 10, 'free': 15, 'rate': 91.92, 'mrp': 120.00, 'gst': 5.0, 'hsn': '300490', 'amount': 919.20, 'mfr': 'JAS'},
    {'name': 'JASNAAC SP', 'form': 'tablet', 'pack': '10*10', 'batch': 'HLT-26161', 'exp': '05/28', 'qty': 10, 'free': 15, 'rate': 91.92, 'mrp': 120.00, 'gst': 5.0, 'hsn': '30049069', 'amount': 919.20, 'mfr': 'JAS'},
    {'name': 'JASPAN-DSR', 'form': 'tablet', 'pack': '10*10', 'batch': 'HLC-26070', 'exp': '05/28', 'qty': 10, 'free': 15, 'rate': 91.92, 'mrp': 120.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 919.20, 'mfr': 'JAS'},
]

new_invoices.append({
    'supplier': {
        'code': 'SUP-JAS',
        'name': 'DR. JAS PHARMACEUTICALS',
        'contact_person': 'Sales Desk',
        'phone': '8072013931',
        'address': 'D.D. No. : 60, Samayana Seik Mohamed Moopan Street, Melapalayam, Tirunelveli - 627005',
        'gstin': '33GIJPM3812B1ZM',
        'dl_number': 'TN/TNS/20B/00671, TN/TNS/21B/00671',
        'credit_days': 30
    },
    'purchase': {
        'invoice_no': 'A000670',
        'invoice_date': '2026-11-27',
        'gross': 4404.50,
        'discount': 0.00,
        'tax': 220.24,
        'net': 4625.00,
        'paid': 0.00,
        'status': 'received',
        'notes': 'Invoice A000670 (GST INVOICE)'
    },
    'items': dr_jas_items
})

# ==============================================================================
# 4. EURO PHARMACEUTICALS (Invoice No: 877, 7 items, Net 21,257.00)
# ==============================================================================
euro_items = [
    {'name': 'ABMOX-CV 625', 'form': 'tablet', 'pack': '10x6', 'batch': 'BTO 326109A', 'exp': '03/28', 'qty': 50, 'free': 50, 'rate': 137.00, 'mrp': 200.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 6850.00, 'mfr': 'EUR'},
    {'name': 'AZIN-500', 'form': 'tablet', 'pack': '10x3', 'batch': 'GT26405', 'exp': '11/28', 'qty': 50, 'free': 50, 'rate': 81.00, 'mrp': 120.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 4050.00, 'mfr': 'EUR'},
    {'name': 'AZIN-250', 'form': 'tablet', 'pack': '10x6', 'batch': 'DPT5418', 'exp': '11/27', 'qty': 50, 'free': 50, 'rate': 73.00, 'mrp': 110.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 3650.00, 'mfr': 'EUR'},
    {'name': 'EMOL 650', 'form': 'tablet', 'pack': '20x2x10', 'batch': 'GT26372', 'exp': '11/28', 'qty': 100, 'free': 100, 'rate': 18.35, 'mrp': 30.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 1835.00, 'mfr': 'EUR'},
    {'name': 'EFIX O', 'form': 'tablet', 'pack': '10x10', 'batch': 'CT26101', 'exp': '06/28', 'qty': 10, 'free': 10, 'rate': 162.50, 'mrp': 240.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 1625.00, 'mfr': 'EUR'},
    {'name': 'FAXIN-500', 'form': 'tablet', 'pack': '20x10', 'batch': 'CC26029', 'exp': '07/28', 'qty': 10, 'free': 10, 'rate': 146.00, 'mrp': 220.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 1460.00, 'mfr': 'EUR'},
    {'name': 'FAXIN-250', 'form': 'tablet', 'pack': '20x10', 'batch': 'CC26028', 'exp': '07/28', 'qty': 10, 'free': 10, 'rate': 77.50, 'mrp': 115.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 775.00, 'mfr': 'EUR'},
]

new_invoices.append({
    'supplier': {
        'code': 'SUP-EURO',
        'name': 'EURO PHARMACEUTICALS',
        'contact_person': 'Sales Desk',
        'phone': '9487802005',
        'address': '176/3.K, Jawahar Mansion, S.N. High Road, Tirunelveli - 627 001',
        'gstin': '33ANWPS1822P1Z8',
        'dl_number': 'TNY/958/20B, TNY/859/21B',
        'credit_days': 30
    },
    'purchase': {
        'invoice_no': '877',
        'invoice_date': '2026-11-25',
        'gross': 20245.00,
        'discount': 0.00,
        'tax': 1012.25,
        'net': 21257.00,
        'paid': 0.00,
        'status': 'received',
        'notes': 'Invoice 877'
    },
    'items': euro_items
})

# ==============================================================================
# 5. PRIME LIFE SCIENCE (Invoice No: 7, 67 items, Net 25,885.00)
# ==============================================================================
prime_life_items = [
    # Page 1/3 (27 items)
    {'name': 'LAIZAL SYRUP', 'form': 'syrup', 'pack': '60 ML', 'batch': 'PL26360D', 'exp': '06/28', 'qty': 4, 'free': 0, 'rate': 24.00, 'mrp': 56.50, 'gst': 5.0, 'hsn': '30049099', 'amount': 96.00, 'mfr': 'CIS'},
    {'name': 'PIVOLACT SOLUTION', 'form': 'syrup', 'pack': '100ML', 'batch': 'LV26AL-122A', 'exp': '12/27', 'qty': 5, 'free': 0, 'rate': 60.00, 'mrp': 131.25, 'gst': 5.0, 'hsn': '30049099', 'amount': 300.00, 'mfr': 'CIS'},
    {'name': 'ALFLAZ 6 SYRUP', 'form': 'syrup', 'pack': '30ML', 'batch': 'PL26079B', 'exp': '01/28', 'qty': 3, 'free': 0, 'rate': 33.75, 'mrp': 92.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 101.25, 'mfr': 'CIS'},
    {'name': 'FYLOTARD INJ', 'form': 'injection', 'pack': '10*5*2ML', 'batch': 'LA26099A', 'exp': '05/28', 'qty': 50, 'free': 0, 'rate': 4.37, 'mrp': 12.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 218.50, 'mfr': 'A'},
    {'name': 'MUPIRUN CREAM', 'form': 'ointment', 'pack': '10GM', 'batch': '2607224B', 'exp': '06/28', 'qty': 12, 'free': 0, 'rate': 36.14, 'mrp': 218.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 433.68, 'mfr': 'CIS'},
    {'name': 'UTIDOZ SYRUP', 'form': 'syrup', 'pack': '100ML', 'batch': 'RLCL-304', 'exp': '03/28', 'qty': 5, 'free': 0, 'rate': 31.85, 'mrp': 171.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 159.25, 'mfr': 'CIS'},
    {'name': 'AMERIN LS JUNIOR SYRUP', 'form': 'syrup', 'pack': '100ML', 'batch': 'ZL1625A', 'exp': '09/28', 'qty': 10, 'free': 0, 'rate': 23.56, 'mrp': 69.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 235.60, 'mfr': 'CIS'},
    {'name': 'PROBILIFE ZN SACH', 'form': 'sachet', 'pack': '1GM', 'batch': '290SPR004', 'exp': '10/27', 'qty': 24, 'free': 0, 'rate': 7.28, 'mrp': 21.58, 'gst': 5.0, 'hsn': '30049099', 'amount': 174.72, 'mfr': 'A'},
    {'name': 'CALA PRO LOTION', 'form': 'lotion', 'pack': '100ML', 'batch': 'B272A', 'exp': '06/28', 'qty': 5, 'free': 0, 'rate': 41.25, 'mrp': 163.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 206.25, 'mfr': 'CIS'},
    {'name': 'LAIZAL M KID TAB', 'form': 'tablet', 'pack': '10', 'batch': 'WEB/05/050A', 'exp': '04/28', 'qty': 10, 'free': 0, 'rate': 15.60, 'mrp': 77.20, 'gst': 5.0, 'hsn': '30049099', 'amount': 156.00, 'mfr': 'CIS'},
    {'name': 'ALREGA NT TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'GT261681', 'exp': '06/28', 'qty': 10, 'free': 0, 'rate': 31.00, 'mrp': 216.40, 'gst': 5.0, 'hsn': '30049099', 'amount': 310.00, 'mfr': 'A'},
    {'name': 'FROTUSS SYP', 'form': 'syrup', 'pack': '100ML', 'batch': 'LV26AL-243B', 'exp': '12/27', 'qty': 5, 'free': 0, 'rate': 57.50, 'mrp': 144.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 287.50, 'mfr': 'CIS'},
    {'name': 'DUPANTA 40 TAB', 'form': 'tablet', 'pack': '15\'S', 'batch': 'AFR014AB', 'exp': '05/28', 'qty': 20, 'free': 0, 'rate': 20.65, 'mrp': 121.70, 'gst': 5.0, 'hsn': '30049099', 'amount': 413.00, 'mfr': 'CIS'},
    {'name': 'PETALIFE D TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'AHB02DJB', 'exp': '05/28', 'qty': 10, 'free': 0, 'rate': 14.62, 'mrp': 87.55, 'gst': 5.0, 'hsn': '30049099', 'amount': 146.20, 'mfr': 'A'},
    {'name': 'PETALIFE 20 TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'ST-260422', 'exp': '08/28', 'qty': 10, 'free': 0, 'rate': 11.44, 'mrp': 49.50, 'gst': 5.0, 'hsn': '30049099', 'amount': 114.40, 'mfr': 'A'},
    {'name': 'FEXOPIL 180 TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'YT2488C', 'exp': '09/27', 'qty': 10, 'free': 0, 'rate': 34.00, 'mrp': 131.11, 'gst': 5.0, 'hsn': '30049099', 'amount': 340.00, 'mfr': 'CIS'},
    {'name': 'LAIZAL 5MG', 'form': 'tablet', 'pack': '10', 'batch': 'LV25MT-110G', 'exp': '11/27', 'qty': 20, 'free': 0, 'rate': 31.25, 'mrp': 65.62, 'gst': 5.0, 'hsn': '30049099', 'amount': 625.00, 'mfr': 'CIS'},
    {'name': 'CUTIFEN 120 TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'FXF2T6002', 'exp': '12/27', 'qty': 10, 'free': 0, 'rate': 25.25, 'mrp': 89.06, 'gst': 5.0, 'hsn': '30049099', 'amount': 252.50, 'mfr': 'A'},
    {'name': 'RABINTA 20 TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'AHB-03CFB', 'exp': '05/28', 'qty': 10, 'free': 0, 'rate': 11.00, 'mrp': 56.70, 'gst': 5.0, 'hsn': '30049099', 'amount': 110.00, 'mfr': 'A'},
    {'name': 'BREEMAX 0.5 RESP', 'form': 'drops', 'pack': '4*5*2ML', 'batch': '26410101L', 'exp': '02/28', 'qty': 20, 'free': 0, 'rate': 5.62, 'mrp': 25.42, 'gst': 5.0, 'hsn': '30049099', 'amount': 112.40, 'mfr': 'A'},
    {'name': 'VISCOWIN IL RESP', 'form': 'drops', 'pack': '4*5*3ML', 'batch': '085012', 'exp': '11/27', 'qty': 20, 'free': 0, 'rate': 6.87, 'mrp': 28.12, 'gst': 5.0, 'hsn': '30049099', 'amount': 137.40, 'mfr': 'A'},
    {'name': 'XYMOR SYRUP (F)', 'form': 'syrup', 'pack': '200ML', 'batch': 'BDL-1811', 'exp': '11/27', 'qty': 3, 'free': 0, 'rate': 33.80, 'mrp': 137.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 101.40, 'mfr': 'CIS'},
    {'name': 'LAIZAL DX SYRUP', 'form': 'syrup', 'pack': '60ML', 'batch': 'LV25ML-121', 'exp': '11/27', 'qty': 25, 'free': 0, 'rate': 19.50, 'mrp': 65.50, 'gst': 5.0, 'hsn': '30049099', 'amount': 487.50, 'mfr': 'CIS'},
    {'name': 'NAPRONIC D TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': '26070611D', 'exp': '06/28', 'qty': 10, 'free': 0, 'rate': 73.45, 'mrp': 164.80, 'gst': 5.0, 'hsn': '30049099', 'amount': 734.50, 'mfr': 'CIS'},
    {'name': 'RACELON 100 CAPS', 'form': 'capsule', 'pack': '10\'S', 'batch': 'ZC734', 'exp': '09/28', 'qty': 10, 'free': 0, 'rate': 54.37, 'mrp': 215.00, 'gst': 5.0, 'hsn': '30049069', 'amount': 543.70, 'mfr': 'A'},
    {'name': 'ACEDAY DM TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'ST26873', 'exp': '09/28', 'qty': 10, 'free': 0, 'rate': 39.00, 'mrp': 271.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 390.00, 'mfr': 'A'},
    {'name': 'VERTIBIN 8 MG', 'form': 'tablet', 'pack': '10\'S', 'batch': 'CCT261402A', 'exp': '06/28', 'qty': 10, 'free': 0, 'rate': 9.75, 'mrp': 51.40, 'gst': 5.0, 'hsn': '300490', 'amount': 97.50, 'mfr': 'CIS'},

    # Page 2/3 (27 items)
    {'name': 'VERTIBIN 16MG', 'form': 'tablet', 'pack': '10\'S', 'batch': 'PGT26-2591A', 'exp': '08/28', 'qty': 10, 'free': 0, 'rate': 13.50, 'mrp': 103.10, 'gst': 5.0, 'hsn': '300490', 'amount': 135.00, 'mfr': 'CIS'},
    {'name': 'OVACEIVE TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'FT1241', 'exp': '11/27', 'qty': 10, 'free': 0, 'rate': 59.80, 'mrp': 293.40, 'gst': 5.0, 'hsn': '30049099', 'amount': 598.00, 'mfr': 'CIS'},
    {'name': 'AMPIFIX 500 CAPS', 'form': 'capsule', 'pack': '10\'S', 'batch': 'BDG03AAB', 'exp': '06/28', 'qty': 20, 'free': 0, 'rate': 38.60, 'mrp': 78.46, 'gst': 5.0, 'hsn': '30049099', 'amount': 772.00, 'mfr': 'A'},
    {'name': 'CALCILYF SUSPENSION', 'form': 'syrup', 'pack': '200ML', 'batch': 'S2602021B', 'exp': '07/27', 'qty': 5, 'free': 0, 'rate': 31.20, 'mrp': 135.00, 'gst': 5.0, 'hsn': '73239420', 'amount': 156.00, 'mfr': 'CIS'},
    {'name': 'NUROTAL LC TAB', 'form': 'tablet', 'pack': '15\'S', 'batch': '26071418B', 'exp': '06/28', 'qty': 10, 'free': 0, 'rate': 68.90, 'mrp': 360.80, 'gst': 5.0, 'hsn': '30049099', 'amount': 689.00, 'mfr': 'CIS'},
    {'name': 'FIXIP-O TAB', 'form': 'tablet', 'pack': '10', 'batch': 'BPH02ADB', 'exp': '05/28', 'qty': 10, 'free': 0, 'rate': 75.40, 'mrp': 231.99, 'gst': 5.0, 'hsn': '30042011', 'amount': 754.00, 'mfr': 'CIS'},
    {'name': 'FEXOPIL-M TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': '26071414E', 'exp': '06/28', 'qty': 10, 'free': 0, 'rate': 41.60, 'mrp': 185.50, 'gst': 5.0, 'hsn': '30049099', 'amount': 416.00, 'mfr': 'CIS'},
    {'name': 'VOLZERY SPRAY', 'form': 'spray', 'pack': '55GM', 'batch': 'LC26040233', 'exp': '03/29', 'qty': 2, 'free': 0, 'rate': 75.00, 'mrp': 192.50, 'gst': 5.0, 'hsn': '30049099', 'amount': 150.00, 'mfr': 'CIS'},
    {'name': 'CALCIWAVE CORAL 500', 'form': 'tablet', 'pack': '10\'S', 'batch': 'UGT261694', 'exp': '08/28', 'qty': 10, 'free': 0, 'rate': 26.50, 'mrp': 180.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 265.00, 'mfr': 'A'},
    {'name': 'CALACIS MZ TAB', 'form': 'tablet', 'pack': '15\'S', 'batch': 'PGT26-2280B', 'exp': '01/28', 'qty': 20, 'free': 0, 'rate': 16.25, 'mrp': 123.70, 'gst': 5.0, 'hsn': '3004', 'amount': 325.00, 'mfr': 'CIS'},
    {'name': 'LUZICON CREAM', 'form': 'ointment', 'pack': '30GM', 'batch': '26022621F', 'exp': '01/28', 'qty': 5, 'free': 0, 'rate': 46.80, 'mrp': 281.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 234.00, 'mfr': 'CIS'},
    {'name': 'FOLIWAY PLUS SOFT GEL', 'form': 'capsule', 'pack': '10\'S', 'batch': 'GSD-345/26', 'exp': '04/28', 'qty': 10, 'free': 0, 'rate': 46.80, 'mrp': 185.60, 'gst': 5.0, 'hsn': '30049099', 'amount': 468.00, 'mfr': 'CIS'},
    {'name': 'RABAMIN 20 TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'LV26KT-034', 'exp': '03/28', 'qty': 20, 'free': 0, 'rate': 10.00, 'mrp': 133.90, 'gst': 5.0, 'hsn': '300490', 'amount': 200.00, 'mfr': 'CIS'},
    {'name': 'KETOFAST SHAMPOO', 'form': 'shampoo', 'pack': '100ML', 'batch': 'C260422', 'exp': '05/28', 'qty': 2, 'free': 0, 'rate': 57.50, 'mrp': 226.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 115.00, 'mfr': 'A'},
    {'name': 'MOLCIS IV', 'form': 'injection', 'pack': '100ML', 'batch': 'IK26364', 'exp': '06/28', 'qty': 10, 'free': 0, 'rate': 41.60, 'mrp': 397.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 416.00, 'mfr': 'CIS'},
    {'name': 'PIREXIL INJ', 'form': 'injection', 'pack': '2ML', 'batch': '26LE19L', 'exp': '04/28', 'qty': 30, 'free': 0, 'rate': 8.45, 'mrp': 42.90, 'gst': 5.0, 'hsn': '30049099', 'amount': 253.50, 'mfr': 'CIS'},
    {'name': 'DICOVEL FORTE INJ', 'form': 'injection', 'pack': '1ML', 'batch': 'GA25I021D', 'exp': '08/27', 'qty': 10, 'free': 0, 'rate': 9.42, 'mrp': 37.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 94.20, 'mfr': 'CIS'},
    {'name': 'DIXOMOX CV FORTE SYP', 'form': 'syrup', 'pack': '30 ML', 'batch': '54046027', 'exp': '11/28', 'qty': 20, 'free': 0, 'rate': 54.37, 'mrp': 193.85, 'gst': 5.0, 'hsn': '30041030', 'amount': 1087.40, 'mfr': 'A'},
    {'name': 'CEFTILOX DS DRY SYP', 'form': 'syrup', 'pack': '30 ML', 'batch': 'CD26445A', 'exp': '02/28', 'qty': 9, 'free': 0, 'rate': 43.87, 'mrp': 76.99, 'gst': 5.0, 'hsn': '30049099', 'amount': 394.83, 'mfr': 'A'},
    {'name': 'FIXIB 100 LB DRY SYP', 'form': 'syrup', 'pack': '30ML', 'batch': 'PBD6133B', 'exp': '11/27', 'qty': 24, 'free': 0, 'rate': 35.60, 'mrp': 127.50, 'gst': 5.0, 'hsn': '30042019', 'amount': 854.40, 'mfr': 'CIS'},
    {'name': 'PROBILIFE DRY SYP', 'form': 'syrup', 'pack': '30MML', 'batch': 'LDF0190', 'exp': '02/28', 'qty': 15, 'free': 0, 'rate': 56.25, 'mrp': 203.00, 'gst': 5.0, 'hsn': '21061000', 'amount': 843.75, 'mfr': 'A'},
    {'name': 'DIXOMOX CV 625 TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'BDG05ACB', 'exp': '09/28', 'qty': 10, 'free': 0, 'rate': 91.00, 'mrp': 196.60, 'gst': 5.0, 'hsn': '30049099', 'amount': 910.00, 'mfr': 'A'},
    {'name': 'TELMIWAL-H TAB', 'form': 'tablet', 'pack': '15\'S', 'batch': 'THL26001', 'exp': '02/29', 'qty': 10, 'free': 0, 'rate': 27.95, 'mrp': 136.90, 'gst': 5.0, 'hsn': '30049099', 'amount': 279.50, 'mfr': 'A'},
    {'name': 'VITWAY OK SYRUP', 'form': 'syrup', 'pack': '180ML', 'batch': 'AL2603-007B', 'exp': '08/27', 'qty': 5, 'free': 0, 'rate': 62.40, 'mrp': 249.50, 'gst': 5.0, 'hsn': '21069099', 'amount': 312.00, 'mfr': 'CIS'},
    {'name': 'NORESTON 10CR', 'form': 'tablet', 'pack': '10\'S', 'batch': 'BTH2601740', 'exp': '03/28', 'qty': 10, 'free': 0, 'rate': 39.00, 'mrp': 226.70, 'gst': 5.0, 'hsn': '30049099', 'amount': 390.00, 'mfr': 'CIS'},
    {'name': 'NORESTON 5 TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'BTH260060B', 'exp': '01/28', 'qty': 10, 'free': 0, 'rate': 15.60, 'mrp': 49.60, 'gst': 5.0, 'hsn': '30049099', 'amount': 156.00, 'mfr': 'CIS'},
    {'name': 'BROMAG SYRUP', 'form': 'syrup', 'pack': '100ML', 'batch': 'LV26BL-084', 'exp': '01/28', 'qty': 10, 'free': 0, 'rate': 24.70, 'mrp': 89.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 247.00, 'mfr': 'CIS'},

    # Page 3/3 (13 items)
    {'name': 'AGL CL SYRUP', 'form': 'syrup', 'pack': '100ML', 'batch': 'GENJ01ABB', 'exp': '12/27', 'qty': 10, 'free': 0, 'rate': 39.00, 'mrp': 155.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 390.00, 'mfr': 'CIS'},
    {'name': 'FUROTIN SR TAB', 'form': 'tablet', 'pack': '14\'S', 'batch': 'AFR01DXB', 'exp': '08/28', 'qty': 10, 'free': 0, 'rate': 52.00, 'mrp': 122.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 520.00, 'mfr': 'CIS'},
    {'name': 'FIXIB 200 LB TAB', 'form': 'tablet', 'pack': '10\'S', 'batch': 'CT260241', 'exp': '01/28', 'qty': 10, 'free': 0, 'rate': 56.25, 'mrp': 159.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 562.50, 'mfr': 'CIS'},
    {'name': 'CALLUM D3 NANO SHOTS', 'form': 'syrup', 'pack': '4*5ML', 'batch': 'FL260221F', 'exp': '01/28', 'qty': 8, 'free': 0, 'rate': 16.25, 'mrp': 77.25, 'gst': 5.0, 'hsn': '30042019', 'amount': 130.00, 'mfr': 'CIS'},
    {'name': 'MORBIFIX 100 DT', 'form': 'tablet', 'pack': '10\'S', 'batch': 'LCP12/001/02', 'exp': '11/27', 'qty': 10, 'free': 0, 'rate': 34.37, 'mrp': 92.50, 'gst': 5.0, 'hsn': '30045090', 'amount': 343.70, 'mfr': 'CIS'},
    {'name': 'FUTEX 500', 'form': 'tablet', 'pack': '10\'S', 'batch': 'CT260829', 'exp': '06/28', 'qty': 10, 'free': 0, 'rate': 148.75, 'mrp': 543.51, 'gst': 5.0, 'hsn': '30042011', 'amount': 1487.50, 'mfr': 'CIS'},
    {'name': 'TELMIWAL AM TAB', 'form': 'tablet', 'pack': '15\'S', 'batch': 'TWA26002', 'exp': '05/29', 'qty': 10, 'free': 0, 'rate': 28.60, 'mrp': 113.90, 'gst': 5.0, 'hsn': '30049079', 'amount': 286.00, 'mfr': 'A'},
    {'name': 'TELMIDOZ 20 MG', 'form': 'tablet', 'pack': '10\'S', 'batch': 'PGT26-2343A', 'exp': '07/28', 'qty': 10, 'free': 0, 'rate': 11.00, 'mrp': 41.75, 'gst': 5.0, 'hsn': '30049099', 'amount': 110.00, 'mfr': 'CIS'},
    {'name': 'ANGOFINE 5MG', 'form': 'tablet', 'pack': '10\'S', 'batch': 'PGT25-3119B', 'exp': '10/27', 'qty': 10, 'free': 0, 'rate': 8.00, 'mrp': 26.20, 'gst': 5.0, 'hsn': '30049099', 'amount': 80.00, 'mfr': 'CIS'},
    {'name': 'SUCRADIL O SYRUP', 'form': 'syrup', 'pack': '100ML', 'batch': 'FL260208B', 'exp': '07/28', 'qty': 5, 'free': 0, 'rate': 55.00, 'mrp': 134.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 275.00, 'mfr': 'CIS'},
    {'name': 'TRUQUIL AM SYP', 'form': 'syrup', 'pack': '100ML', 'batch': 'LV26EL-004', 'exp': '04/28', 'qty': 10, 'free': 0, 'rate': 33.80, 'mrp': 123.00, 'gst': 5.0, 'hsn': '300490', 'amount': 338.00, 'mfr': 'CIS'},
    {'name': 'RATICON 200 CAPS', 'form': 'capsule', 'pack': '10\'S', 'batch': 'WEB/06/047A', 'exp': '05/28', 'qty': 10, 'free': 0, 'rate': 65.00, 'mrp': 237.00, 'gst': 5.0, 'hsn': '30049099', 'amount': 650.00, 'mfr': 'CIS'},
    {'name': 'DIXOMOX CV DRY SYP', 'form': 'syrup', 'pack': '30 ML', 'batch': '54036015', 'exp': '11/27', 'qty': 20, 'free': 0, 'rate': 34.00, 'mrp': 65.00, 'gst': 5.0, 'hsn': '30041030', 'amount': 680.00, 'mfr': 'A'},
]

new_invoices.append({
    'supplier': {
        'code': 'SUP-PRIME',
        'name': 'PRIME LIFE SCIENCE',
        'contact_person': 'Sales Desk',
        'phone': '7010912993',
        'address': '256E, 1st FLOOR, Asath Road, Melapalayam, Tirunelveli - 627 005',
        'gstin': '33AOHPM5653A1Z9',
        'dl_number': 'TN/TNS/20B/01432, TN/TNS/21B/01432',
        'credit_days': 30
    },
    'purchase': {
        'invoice_no': '7',
        'invoice_date': '2026-11-26',
        'gross': 24652.53,
        'discount': 0.00,
        'tax': 1232.64,
        'net': 25885.00,
        'paid': 0.00,
        'status': 'received',
        'notes': 'Invoice 7 (3 Pages)'
    },
    'items': prime_life_items
})

# Normalize all items
total_items = 0
for inv in new_invoices:
    s = inv['supplier']
    for it in inv['items']:
        total_items += 1
        it['exp'] = norm_exp(it['exp'])
        it['code'] = create_code(it['name'])
        it['generic'] = it.get('generic', it['name'])
        it['category'] = it.get('category', 'General')
        it['schedule'] = it.get('schedule', 'OTC')
        it['free'] = it.get('free', 0)
        it['disc'] = it.get('disc', 0.0)
        if not it.get('mfr'):
            it['mfr'] = s.get('code', s['name'])
        it['manufacturer'] = s['name']

print(f'Total new invoices: {len(new_invoices)}')
print(f'Total new items: {total_items}')

with open('data/new_pharmacy_invoices.json', 'w', encoding='utf-8') as f:
    json.dump(new_invoices, f, indent=2, ensure_ascii=False)

print('Saved data/new_pharmacy_invoices.json successfully!')
