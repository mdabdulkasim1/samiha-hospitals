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

suppliers_data = []

# ==============================================================================
# 1. PEACELIFE SCIENCE (Invoice 329, 20 items, Net 10520.00)
# ==============================================================================
peacelife_items = [
    {'name': 'GPRIDE M1 TAB', 'generic': 'Glimepiride 1mg + Metformin 500mg', 'form': 'tablet', 'strength': '1mg/500mg', 'category': 'Antidiabetic', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'P26109', 'exp': '08/28', 'qty': 20, 'free': 0, 'rate': 15.50, 'mrp': 80.31, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 310.00, 'schedule': 'H'},
    {'name': 'AMBOLEV LM TABS', 'generic': 'Levocetirizine + Montelukast + Ambroxol', 'form': 'tablet', 'strength': '', 'category': 'Respiratory', 'mfr': 'AAKA', 'manufacturer': 'Aaka', 'pack': '10S', 'batch': 'UGT261532', 'exp': '07/28', 'qty': 10, 'free': 0, 'rate': 34.00, 'mrp': 169.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 340.00, 'schedule': 'OTC'},
    {'name': 'DUPANTA 40 INJ', 'generic': 'Pantoprazole 40mg', 'form': 'injection', 'strength': '40 mg', 'category': 'Gastrointestinal', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '1S', 'batch': '26GC19E', 'exp': '02/28', 'qty': 75, 'free': 0, 'rate': 11.75, 'mrp': 53.89, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049039', 'amount': 881.25, 'schedule': 'H'},
    {'name': 'RT LITE MSM TABS', 'generic': 'Methylsulfonylmethane + Minerals', 'form': 'tablet', 'strength': '', 'category': 'Orthopaedics', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10X10', 'batch': '251210188', 'exp': '01/28', 'qty': 1, 'free': 0, 'rate': 490.00, 'mrp': 1640.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 490.00, 'schedule': 'OTC'},
    {'name': 'LIPOMUST GOLD TAB', 'generic': 'Atorvastatin + Coenzyme Q10 + Omega 3', 'form': 'tablet', 'strength': '', 'category': 'Cardiovascular', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': '312TLG002', 'exp': '07/27', 'qty': 10, 'free': 0, 'rate': 45.50, 'mrp': 225.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 455.00, 'schedule': 'H'},
    {'name': 'MUCOBAT AB TAB', 'generic': 'Acebrophylline + Acetylcysteine', 'form': 'tablet', 'strength': '', 'category': 'Respiratory', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'J0221', 'exp': '04/28', 'qty': 10, 'free': 0, 'rate': 66.30, 'mrp': 250.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 663.00, 'schedule': 'H'},
    {'name': 'NAZOHEAL COLD SYP', 'generic': 'Paracetamol + Phenylephrine + CPM', 'form': 'syrup', 'strength': '', 'category': 'Paediatrics', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '1S', 'batch': 'EHO01AGB', 'exp': '01/28', 'qty': 10, 'free': 0, 'rate': 23.15, 'mrp': 89.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 231.50, 'schedule': 'OTC'},
    {'name': 'LODICAINE GEL', 'generic': 'Lignocaine Hydrochloride Gel 2%', 'form': 'gel', 'strength': '30 g', 'category': 'Anaesthesia / Topical', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '30GM', 'batch': 'E6B035', 'exp': '01/28', 'qty': 10, 'free': 0, 'rate': 25.00, 'mrp': 34.65, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 250.00, 'schedule': 'OTC'},
    {'name': 'BUSCOVENT TAB', 'generic': 'Hyoscine Butylbromide', 'form': 'tablet', 'strength': '10 mg', 'category': 'Gastrointestinal', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'IG116002', 'exp': '05/28', 'qty': 20, 'free': 0, 'rate': 32.50, 'mrp': 41.92, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 650.00, 'schedule': 'OTC'},
    {'name': 'BURNOLIUM CREAM', 'generic': 'Silver Sulfadiazine + Chlorhexidine', 'form': 'ointment', 'strength': '20 g', 'category': 'Dermatology', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '20GM', 'batch': '30109', 'exp': '02/28', 'qty': 5, 'free': 0, 'rate': 49.50, 'mrp': 134.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 247.50, 'schedule': 'OTC'},
    {'name': 'VENTOKAST LC J TAB', 'generic': 'Levocetirizine + Montelukast Junior', 'form': 'tablet', 'strength': '', 'category': 'Paediatrics', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'IB566002', 'exp': '04/28', 'qty': 10, 'free': 0, 'rate': 15.50, 'mrp': 81.10, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 155.00, 'schedule': 'OTC'},
    {'name': 'LEVOTRAMINE 10 TAB', 'generic': 'Levocetirizine 10mg', 'form': 'tablet', 'strength': '10 mg', 'category': 'Antihistamine', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'IT104', 'exp': '04/28', 'qty': 20, 'free': 0, 'rate': 9.00, 'mrp': 74.86, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 180.00, 'schedule': 'OTC'},
    {'name': 'PANTOVENT 40 INJ', 'generic': 'Pantoprazole 40mg', 'form': 'injection', 'strength': '40 mg', 'category': 'Gastrointestinal', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '1S', 'batch': '75096018', 'exp': '05/28', 'qty': 25, 'free': 0, 'rate': 11.70, 'mrp': 54.24, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 292.50, 'schedule': 'H'},
    {'name': 'ZITHROSET 200 XL DRY SYP', 'generic': 'Azithromycin 200mg/5ml', 'form': 'suspension', 'strength': '200 mg/5ml', 'category': 'Antibiotics', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '30ML', 'batch': 'D0025011', 'exp': '11/27', 'qty': 20, 'free': 0, 'rate': 63.70, 'mrp': 109.30, 'gst': 5.0, 'disc': 0.0, 'hsn': '30042064', 'amount': 1274.00, 'schedule': 'H'},
    {'name': 'MUCOXIT AB TAB', 'generic': 'Acebrophylline + Acetylcysteine', 'form': 'tablet', 'strength': '', 'category': 'Respiratory', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'IE386029', 'exp': '05/28', 'qty': 10, 'free': 0, 'rate': 54.60, 'mrp': 224.55, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 546.00, 'schedule': 'H'},
    {'name': 'CHYMORIDE FORTE TAB', 'generic': 'Trypsin + Chymotrypsin', 'form': 'tablet', 'strength': '100000 AU', 'category': 'Analgesics', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '20S', 'batch': 'GH416003', 'exp': '07/28', 'qty': 20, 'free': 0, 'rate': 60.00, 'mrp': 408.30, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 1200.00, 'schedule': 'H'},
    {'name': 'RANILIUM 150 TAB', 'generic': 'Ranitidine 150mg', 'form': 'tablet', 'strength': '150 mg', 'category': 'Gastrointestinal', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '30S', 'batch': 'G1746021', 'exp': '02/28', 'qty': 20, 'free': 0, 'rate': 28.60, 'mrp': 85.05, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049039', 'amount': 572.00, 'schedule': 'H'},
    {'name': 'SPASMOVENT TAB', 'generic': 'Dicyclomine + Paracetamol', 'form': 'tablet', 'strength': '', 'category': 'Antispasmodic', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'IT119', 'exp': '04/28', 'qty': 30, 'free': 0, 'rate': 11.70, 'mrp': 58.95, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049069', 'amount': 351.00, 'schedule': 'OTC'},
    {'name': 'GPRIDE M2 TAB', 'generic': 'Glimepiride 2mg + Metformin 500mg', 'form': 'tablet', 'strength': '2mg/500mg', 'category': 'Antidiabetic', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'ECT251448', 'exp': '12/27', 'qty': 20, 'free': 0, 'rate': 16.50, 'mrp': 88.35, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 330.00, 'schedule': 'H'},
    {'name': 'PROBILIFE PLUS TAB', 'generic': 'Prebiotics and Probiotics', 'form': 'capsule', 'strength': '', 'category': 'Gastrointestinal', 'mfr': 'PEACE', 'manufacturer': 'Peacelife Science', 'pack': '10S', 'batch': 'PBC26001', 'exp': '07/27', 'qty': 10, 'free': 0, 'rate': 60.00, 'mrp': 250.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 600.00, 'schedule': 'OTC'},
]

suppliers_data.append({
    'supplier': {
        'code': 'SUP-PEACE',
        'name': 'PEACELIFE SCIENCE',
        'contact_person': 'Sales Desk',
        'phone': '9443123456',
        'address': 'No.186, Upstairs, Senthamil Nagar, Pettai, Tirunelveli - 627010',
        'gstin': '33BOVPR4378J1Z2',
        'dl_number': 'TNY/1763/20B, TNY/1580/21B',
        'credit_days': 30,
        'active': 1
    },
    'purchase': {
        'invoice_no': '329',
        'invoice_date': '2026-11-26',
        'gross': 10018.75,
        'discount': 0.00,
        'tax': 500.98,
        'net': 10520.00,
        'paid': 10520.00,
        'status': 'paid',
        'notes': 'PEACELIFE SCIENCE Tax Invoice #329'
    },
    'items': peacelife_items
})

# ==============================================================================
# 2. K.M.S. SURGICAL AND DRUGS (Invoice 22828, 66 items, Net 45631.00)
# ==============================================================================
kms_items = [
    # Page 1
    {'name': 'NIPRO SYRING 3ML 24GX1', 'generic': 'Disposable Syringe 3ml with Needle 24G', 'form': 'consumable', 'strength': '3 ml', 'category': 'Surgical Consumables', 'mfr': 'NIPRO', 'manufacturer': 'Nipro Medical', 'pack': '1S', 'batch': '26H05K49', 'exp': '07/31', 'qty': 600, 'free': 0, 'rate': 4.35, 'mrp': 17.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183100', 'amount': 2610.00, 'schedule': 'OTC'},
    {'name': 'NIPRO SYRING 5ML 24GX1', 'generic': 'Disposable Syringe 5ml with Needle 24G', 'form': 'consumable', 'strength': '5 ml', 'category': 'Surgical Consumables', 'mfr': 'NIPRO', 'manufacturer': 'Nipro Medical', 'pack': '1S', 'batch': '26F01K53', 'exp': '05/31', 'qty': 300, 'free': 0, 'rate': 5.15, 'mrp': 21.56, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183290', 'amount': 1545.00, 'schedule': 'OTC'},
    {'name': 'NIPRO SYRING 10ML 21X1/2', 'generic': 'Disposable Syringe 10ml with Needle 21G', 'form': 'consumable', 'strength': '10 ml', 'category': 'Surgical Consumables', 'mfr': 'NIPRO', 'manufacturer': 'Nipro Medical', 'pack': '1S', 'batch': '26HI9K78', 'exp': '07/31', 'qty': 500, 'free': 0, 'rate': 7.25, 'mrp': 38.13, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183100', 'amount': 3625.00, 'schedule': 'OTC'},
    {'name': 'DISPOVAN NEEDLE 24G', 'generic': 'Hypodermic Needle 24G', 'form': 'consumable', 'strength': '24G', 'category': 'Surgical Consumables', 'mfr': 'HINDU', 'manufacturer': 'Hindustan Syringes', 'pack': '1S', 'batch': '38643N', 'exp': '08/31', 'qty': 200, 'free': 0, 'rate': 0.81, 'mrp': 29.30, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183220', 'amount': 162.00, 'schedule': 'OTC'},
    {'name': 'DISPOVAN NEEDLE 26X1.5', 'generic': 'Hypodermic Needle 26G', 'form': 'consumable', 'strength': '26G', 'category': 'Surgical Consumables', 'mfr': 'HINDU', 'manufacturer': 'Hindustan Syringes', 'pack': '1S', 'batch': '36644D', 'exp': '08/31', 'qty': 100, 'free': 0, 'rate': 0.81, 'mrp': 29.30, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183220', 'amount': 81.00, 'schedule': 'OTC'},
    {'name': 'COTTON 400GM [RAMARAJU]', 'generic': 'Absorbent Cotton Wool I.P.', 'form': 'consumable', 'strength': '400 g', 'category': 'Surgical Consumables', 'mfr': 'RAMAR', 'manufacturer': 'Ramaraju Surgical', 'pack': '1S', 'batch': 'AC100/26', 'exp': '07/29', 'qty': 5, 'free': 0, 'rate': 165.00, 'mrp': 325.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30059010', 'amount': 825.00, 'schedule': 'OTC'},
    {'name': 'GAUZE ROLL 100CMX10M 1ROLL', 'generic': 'Rolled Gauze Than', 'form': 'consumable', 'strength': '100cm x 10m', 'category': 'Surgical Consumables', 'mfr': 'BANDA', 'manufacturer': 'Bandage Corp', 'pack': '1ROLL', 'batch': '.10', 'exp': '09/28', 'qty': 5, 'free': 0, 'rate': 110.00, 'mrp': 400.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30059040', 'amount': 550.00, 'schedule': 'OTC'},
    {'name': 'SPIRIT [KRISHNA] 400ML', 'generic': 'Surgical Spirit I.P.', 'form': 'wash', 'strength': '400 ml', 'category': 'Antiseptic / Disinfectant', 'mfr': 'KRISH', 'manufacturer': 'Krishna Pharmaceuticals', 'pack': '400ML', 'batch': '5922', 'exp': '02/28', 'qty': 5, 'free': 0, 'rate': 52.00, 'mrp': 200.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 260.00, 'schedule': 'OTC'},
    {'name': 'SPIRIT [KRISHNA] 100ML', 'generic': 'Surgical Spirit I.P.', 'form': 'wash', 'strength': '100 ml', 'category': 'Antiseptic / Disinfectant', 'mfr': 'KRISH', 'manufacturer': 'Krishna Pharmaceuticals', 'pack': '100ML', 'batch': '5744', 'exp': '08/27', 'qty': 2, 'free': 0, 'rate': 18.50, 'mrp': 60.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 37.00, 'schedule': 'OTC'},
    {'name': 'MICROPORE PLASTER 1 "', 'generic': 'Surgical Paper Tape 1 inch', 'form': 'consumable', 'strength': '1 inch', 'category': 'Surgical Consumables', 'mfr': '3M', 'manufacturer': '3M India', 'pack': '1S', 'batch': 'R10261112', 'exp': '09/31', 'qty': 24, 'free': 0, 'rate': 38.00, 'mrp': 139.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30059060', 'amount': 912.00, 'schedule': 'OTC'},
    {'name': 'TRANSPORE PLASTER 1 "', 'generic': 'Transparent Surgical Tape 1 inch', 'form': 'consumable', 'strength': '1 inch', 'category': 'Surgical Consumables', 'mfr': '3M', 'manufacturer': '3M India', 'pack': '1S', 'batch': 'R09261521', 'exp': '08/31', 'qty': 12, 'free': 0, 'rate': 57.75, 'mrp': 219.25, 'gst': 5.0, 'disc': 0.0, 'hsn': '30051020', 'amount': 693.00, 'schedule': 'OTC'},
    {'name': 'SWABS 10CMX10CM 10\'S [RAMARAJU]', 'generic': 'Sterile Gauze Swabs 10x10cm 10s', 'form': 'consumable', 'strength': '10x10 cm', 'category': 'Surgical Consumables', 'mfr': 'RAMAR', 'manufacturer': 'Ramaraju Surgical', 'pack': '10S', 'batch': 'SGS055/26', 'exp': '07/29', 'qty': 5, 'free': 0, 'rate': 59.40, 'mrp': 131.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30059090', 'amount': 297.00, 'schedule': 'OTC'},
    {'name': 'LEUKOCREPE 10CMX4M(BSN) 1\'S', 'generic': 'Cotton Crepe Bandage B.P.', 'form': 'consumable', 'strength': '10cm x 4m', 'category': 'Surgical Consumables', 'mfr': 'BSN M', 'manufacturer': 'BSN Medical', 'pack': '1S', 'batch': '25NL039', 'exp': '11/30', 'qty': 3, 'free': 0, 'rate': 125.00, 'mrp': 501.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183100', 'amount': 375.00, 'schedule': 'OTC'},
    {'name': 'KNEE CAP TWIN BACK [XL] 1S', 'generic': 'Orthopaedic Knee Cap XL', 'form': 'consumable', 'strength': 'XL', 'category': 'Orthopaedics', 'mfr': 'DYNA', 'manufacturer': 'Dynamic Techno Medicals', 'pack': '1S', 'batch': '209442', 'exp': '06/31', 'qty': 2, 'free': 0, 'rate': 360.00, 'mrp': 555.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '61152990', 'amount': 720.00, 'schedule': 'OTC'},
    {'name': 'KNEE HAMMER PIN&BRUSH 1\'S', 'generic': 'Neurological Reflex Percussion Hammer', 'form': 'consumable', 'strength': '1 pc', 'category': 'Medical Instruments', 'mfr': 'SURGI', 'manufacturer': 'Surgicals', 'pack': '1S', 'batch': 'H01', 'exp': '12/35', 'qty': 2, 'free': 0, 'rate': 85.00, 'mrp': 234.38, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189099', 'amount': 170.00, 'schedule': 'OTC'},
    {'name': 'STETH [MICROTONE] 1S', 'generic': 'Acoustic Stethoscope Dual Head', 'form': 'consumable', 'strength': '1 pc', 'category': 'Medical Instruments', 'mfr': 'MSI', 'manufacturer': 'Microtone', 'pack': '1S', 'batch': 'HE01', 'exp': '12/35', 'qty': 2, 'free': 0, 'rate': 1048.00, 'mrp': 1910.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189012', 'amount': 2096.00, 'schedule': 'OTC'},
    {'name': 'PALMOL INJ 30ML [PARACETAMOL] IMPHA', 'generic': 'Paracetamol Injection 150mg/ml', 'form': 'injection', 'strength': '150mg/ml 30ml', 'category': 'Analgesics / Antipyretics', 'mfr': 'IMPHA', 'manufacturer': 'Impha Laboratories', 'pack': '30ML', 'batch': '9103', 'exp': '08/28', 'qty': 10, 'free': 0, 'rate': 16.00, 'mrp': 40.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 160.00, 'schedule': 'H'},
    {'name': 'T.T.AMP [DANO] 0.5ML', 'generic': 'Tetanus Toxoid Vaccine', 'form': 'injection', 'strength': '0.5 ml', 'category': 'Vaccines', 'mfr': 'DANO', 'manufacturer': 'Dano Vaccines', 'pack': '1S', 'batch': '2615B', 'exp': '03/29', 'qty': 50, 'free': 0, 'rate': 9.00, 'mrp': 13.41, 'gst': 5.0, 'disc': 0.0, 'hsn': '30022013', 'amount': 450.00, 'schedule': 'H'},
    {'name': 'IMPHADEX INJ 30ML [DEXAMETHASONE] IMPHA', 'generic': 'Dexamethasone Sodium Phosphate Inj 4mg/ml', 'form': 'injection', 'strength': '4mg/ml 30ml', 'category': 'Corticosteroids', 'mfr': 'IMPHA', 'manufacturer': 'Impha Laboratories', 'pack': '30ML', 'batch': '9124', 'exp': '08/28', 'qty': 10, 'free': 0, 'rate': 19.50, 'mrp': 32.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049039', 'amount': 195.00, 'schedule': 'H'},
    {'name': 'LABMINE INJ 30ML', 'generic': 'Chlorpheniramine Maleate Inj 10mg/ml', 'form': 'injection', 'strength': '10mg/ml 30ml', 'category': 'Antihistamine', 'mfr': 'LABOR', 'manufacturer': 'Laborate Pharmaceuticals', 'pack': '30ML', 'batch': 'QLDIL001', 'exp': '12/27', 'qty': 10, 'free': 0, 'rate': 10.45, 'mrp': 74.50, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049031', 'amount': 104.50, 'schedule': 'H'},

    # Page 2
    {'name': 'IMPHACOBIN INJ 30ML [CYANOCOBALAMIN] IMPHA', 'generic': 'Cyanocobalamin (Vitamin B12) 1000mcg/ml', 'form': 'injection', 'strength': '30 ml', 'category': 'Vitamins / Supplements', 'mfr': 'IMPHA', 'manufacturer': 'Impha Laboratories', 'pack': '30ML', 'batch': '9106', 'exp': '08/28', 'qty': 10, 'free': 0, 'rate': 12.70, 'mrp': 50.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045039', 'amount': 127.00, 'schedule': 'H'},
    {'name': 'IMPHAPLEX INJ 30ML [VITAMIN B-COMPLEX]', 'generic': 'Vitamin B-Complex Injection', 'form': 'injection', 'strength': '30 ml', 'category': 'Vitamins / Supplements', 'mfr': 'IMPHA', 'manufacturer': 'Impha Laboratories', 'pack': '30ML', 'batch': '9129', 'exp': '02/28', 'qty': 5, 'free': 0, 'rate': 10.89, 'mrp': 30.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 54.45, 'schedule': 'H'},
    {'name': 'IMPHAGEN 30ML INJ [GENTAMYCIN]', 'generic': 'Gentamicin Injection 40mg/ml', 'form': 'injection', 'strength': '40mg/ml 30ml', 'category': 'Antibiotics', 'mfr': 'IMPHA', 'manufacturer': 'Impha Laboratories', 'pack': '30ML', 'batch': '9022', 'exp': '04/28', 'qty': 5, 'free': 0, 'rate': 32.00, 'mrp': 42.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 160.00, 'schedule': 'H'},
    {'name': 'TRAMATAS INJ 2ML', 'generic': 'Tramadol Hydrochloride 50mg/ml', 'form': 'injection', 'strength': '100mg/2ml', 'category': 'Analgesics', 'mfr': 'GENER', 'manufacturer': 'Generic Healthcare', 'pack': '2ML', 'batch': 'P6J1102', 'exp': '12/27', 'qty': 30, 'free': 0, 'rate': 7.50, 'mrp': 25.18, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049069', 'amount': 225.00, 'schedule': 'H1'},
    {'name': 'CORTS 100MG INJ VIAL', 'generic': 'Hydrocortisone Sodium Succinate 100mg', 'form': 'injection', 'strength': '100 mg', 'category': 'Corticosteroids', 'mfr': 'NEON', 'manufacturer': 'Neon Laboratories', 'pack': 'VIAL', 'batch': 'V4471864', 'exp': '06/28', 'qty': 5, 'free': 0, 'rate': 14.90, 'mrp': 47.70, 'gst': 5.0, 'disc': 0.0, 'hsn': '30043200', 'amount': 74.50, 'schedule': 'H'},
    {'name': 'TROPINE  INJ 1ML', 'generic': 'Atropine Sulfate 0.6mg/ml', 'form': 'injection', 'strength': '0.6mg/1ml', 'category': 'Anticholinergic', 'mfr': 'NEON', 'manufacturer': 'Neon Laboratories', 'pack': '1ML', 'batch': 'SM038145', 'exp': '02/28', 'qty': 10, 'free': 0, 'rate': 5.80, 'mrp': 7.30, 'gst': 5.0, 'disc': 0.0, 'hsn': '30044910', 'amount': 58.00, 'schedule': 'H'},
    {'name': 'NEBULIZER MASK [A] [AERO COMFORT] ROMSONS', 'generic': 'Aero Comfort Nebulizer Mask Adult', 'form': 'consumable', 'strength': 'Adult', 'category': 'Respiratory Consumables', 'mfr': 'ROMSO', 'manufacturer': 'Romsons', 'pack': '1S', 'batch': 'G26F040009', 'exp': '05/31', 'qty': 10, 'free': 0, 'rate': 51.00, 'mrp': 728.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90192090', 'amount': 510.00, 'schedule': 'OTC'},
    {'name': 'NEBULIZER MASK [P] [AERO COMFORT] ROMSONS', 'generic': 'Aero Comfort Nebulizer Mask Paediatric', 'form': 'consumable', 'strength': 'Paediatric', 'category': 'Respiratory Consumables', 'mfr': 'ROMSO', 'manufacturer': 'Romsons', 'pack': '1S', 'batch': 'G26F040100', 'exp': '05/31', 'qty': 10, 'free': 0, 'rate': 51.00, 'mrp': 728.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90192090', 'amount': 510.00, 'schedule': 'OTC'},
    {'name': 'O2 MASK [A] [FLEXI] 1S', 'generic': 'Oxygen Mask Adult with Tubing', 'form': 'consumable', 'strength': 'Adult', 'category': 'Respiratory Consumables', 'mfr': 'ROMSO', 'manufacturer': 'Romsons', 'pack': '1S', 'batch': 'G26I040095', 'exp': '08/31', 'qty': 3, 'free': 0, 'rate': 36.00, 'mrp': 368.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90192090', 'amount': 108.00, 'schedule': 'OTC'},
    {'name': 'MULTIVITAMIN INJ 10ML', 'generic': 'Multivitamin Infusion / Injection', 'form': 'injection', 'strength': '10 ml', 'category': 'Vitamins / Supplements', 'mfr': 'COMPA', 'manufacturer': 'Companion Laboratories', 'pack': '10ML', 'batch': 'MA26175', 'exp': '02/28', 'qty': 20, 'free': 0, 'rate': 6.70, 'mrp': 32.81, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049039', 'amount': 134.00, 'schedule': 'H'},
    {'name': 'NW3328 ETHILON 3-0 26MM 70CM RC', 'generic': 'Polyamide Monofilament Suture 3-0 26mm RC', 'form': 'consumable', 'strength': '3-0 70cm', 'category': 'Sutures & Wound Closure', 'mfr': 'Jonsh', 'manufacturer': 'Johnson & Johnson', 'pack': '1S', 'batch': 'V6026', 'exp': '01/31', 'qty': 3, 'free': 0, 'rate': 234.83, 'mrp': 317.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189099', 'amount': 704.49, 'schedule': 'OTC'},
    {'name': 'NW838 PROLOENE 3-0 T/P', 'generic': 'Polypropylene Suture 3-0 T/P', 'form': 'consumable', 'strength': '3-0', 'category': 'Sutures & Wound Closure', 'mfr': 'ETHIC', 'manufacturer': 'Ethicon', 'pack': '1S', 'batch': 'V5009', 'exp': '09/30', 'qty': 3, 'free': 0, 'rate': 360.00, 'mrp': 483.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189099', 'amount': 1080.00, 'schedule': 'OTC'},
    {'name': 'VP2437 VICRYL 3-0 70CM', 'generic': 'Polyglactin 910 Absorbable Suture 3-0', 'form': 'consumable', 'strength': '3-0 70cm', 'category': 'Sutures & Wound Closure', 'mfr': 'Jonsh', 'manufacturer': 'Johnson & Johnson', 'pack': '1S', 'batch': 'T6017', 'exp': '03/31', 'qty': 3, 'free': 0, 'rate': 506.92, 'mrp': 722.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189099', 'amount': 1520.76, 'schedule': 'OTC'},
    {'name': 'B.P.HANDLE 3 [ASCO] 1\'S', 'generic': 'Scalpel Blade Handle No. 3', 'form': 'consumable', 'strength': 'No. 3', 'category': 'Medical Instruments', 'mfr': 'INSTR', 'manufacturer': 'Asco', 'pack': '1S', 'batch': 'STS01', 'exp': '12/35', 'qty': 1, 'free': 0, 'rate': 50.00, 'mrp': 100.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189023', 'amount': 50.00, 'schedule': 'OTC'},
    {'name': 'B.P.HANDLE 4 [ASCO] 1\'S', 'generic': 'Scalpel Blade Handle No. 4', 'form': 'consumable', 'strength': 'No. 4', 'category': 'Medical Instruments', 'mfr': 'INSTR', 'manufacturer': 'Asco', 'pack': '1S', 'batch': 'STS02', 'exp': '12/35', 'qty': 1, 'free': 0, 'rate': 50.00, 'mrp': 100.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189011', 'amount': 50.00, 'schedule': 'OTC'},
    {'name': 'SURGIDRAPE 100X150CM OT 2004', 'generic': 'Sterile Incise Drape 100x150cm', 'form': 'consumable', 'strength': '100x150 cm', 'category': 'Surgical Consumables', 'mfr': 'CLASS', 'manufacturer': 'Classic Drape', 'pack': '1S', 'batch': '017', 'exp': '09/29', 'qty': 2, 'free': 0, 'rate': 31.54, 'mrp': 48.50, 'gst': 5.0, 'disc': 0.0, 'hsn': '30061020', 'amount': 63.08, 'schedule': 'OTC'},
    {'name': 'SUTURE REMOVING SCISSOR 1\'S', 'generic': 'Suture Removal Scissors Stainless Steel', 'form': 'consumable', 'strength': '1 pc', 'category': 'Medical Instruments', 'mfr': 'INSTR', 'manufacturer': 'Instruments', 'pack': '1S', 'batch': 'A01', 'exp': '12/35', 'qty': 2, 'free': 0, 'rate': 220.00, 'mrp': 350.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189099', 'amount': 440.00, 'schedule': 'OTC'},
    {'name': 'DISITING FORCEPS 6\' [TOOT 1\'S', 'generic': 'Dissecting Forceps Toothed 6 inch', 'form': 'consumable', 'strength': '6 inch', 'category': 'Medical Instruments', 'mfr': 'INSTR', 'manufacturer': 'Instruments', 'pack': '1S', 'batch': 'HE02', 'exp': '12/35', 'qty': 2, 'free': 0, 'rate': 85.00, 'mrp': 150.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189099', 'amount': 170.00, 'schedule': 'OTC'},
    {'name': 'DISITING FORCEPS 6\' [NONT 1\'S', 'generic': 'Dissecting Forceps Non-Toothed 6 inch', 'form': 'consumable', 'strength': '6 inch', 'category': 'Medical Instruments', 'mfr': 'INSTR', 'manufacturer': 'Instruments', 'pack': '1S', 'batch': 'HE03', 'exp': '12/35', 'qty': 2, 'free': 0, 'rate': 85.00, 'mrp': 150.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189099', 'amount': 170.00, 'schedule': 'OTC'},

    # Page 3
    {'name': 'ARTY FORCEP 6\'\' [S]', 'generic': 'Haemostatic Artery Forceps Straight', 'form': 'consumable', 'strength': '6 inch', 'category': 'Medical Instruments', 'mfr': 'INSTR', 'manufacturer': 'Krishna / Instruments', 'pack': '1S', 'batch': 'HEM01', 'exp': '12/35', 'qty': 2, 'free': 0, 'rate': 255.00, 'mrp': 400.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183210', 'amount': 510.00, 'schedule': 'OTC'},
    {'name': 'ARTY FORCEP 6" [C]', 'generic': 'Haemostatic Artery Forceps Curved', 'form': 'consumable', 'strength': '6 inch', 'category': 'Medical Instruments', 'mfr': 'INSTR', 'manufacturer': 'Krishna / Instruments', 'pack': '1S', 'batch': 'HEM02', 'exp': '12/35', 'qty': 1, 'free': 0, 'rate': 255.00, 'mrp': 400.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90189023', 'amount': 255.00, 'schedule': 'OTC'},
    {'name': 'SKIN STAPPLER REMOVER[X-TRACT]', 'generic': 'Skin Staple Extractor', 'form': 'consumable', 'strength': '1 pc', 'category': 'Sutures & Wound Closure', 'mfr': 'SUTUR', 'manufacturer': 'Sutures India', 'pack': '1S', 'batch': 'T260105', 'exp': '01/31', 'qty': 2, 'free': 0, 'rate': 285.00, 'mrp': 636.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183990', 'amount': 570.00, 'schedule': 'OTC'},
    {'name': 'SKIN STAPLER [TRUPLER] 1', 'generic': 'Disposable Skin Stapler 35W', 'form': 'consumable', 'strength': '35W', 'category': 'Sutures & Wound Closure', 'mfr': 'SUTUR', 'manufacturer': 'Sutures India', 'pack': '1S', 'batch': 'T260260', 'exp': '04/31', 'qty': 2, 'free': 0, 'rate': 365.00, 'mrp': 1956.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183990', 'amount': 730.00, 'schedule': 'OTC'},
    {'name': 'STERILLIUM (RAMAN) 500ML', 'generic': 'Propanol + Mecetronium Ethylsulfate', 'form': 'wash', 'strength': '500 ml', 'category': 'Antiseptic / Disinfectant', 'mfr': 'RAMAN', 'manufacturer': 'Raman & Weil', 'pack': '500ML', 'batch': 'ST3-26078', 'exp': '07/29', 'qty': 10, 'free': 0, 'rate': 265.00, 'mrp': 1053.00, 'gst': 18.0, 'disc': 0.0, 'hsn': '38089400', 'amount': 2650.00, 'schedule': 'OTC'},
    {'name': 'EXAMINATION GLOVES [L] [SOFT HANDS] 100S', 'generic': 'Latex Examination Gloves Non-Sterile Large', 'form': 'consumable', 'strength': 'Large', 'category': 'Surgical Consumables', 'mfr': 'SOFTH', 'manufacturer': 'Soft Hands', 'pack': '100S', 'batch': '50787', 'exp': '05/31', 'qty': 5, 'free': 0, 'rate': 315.00, 'mrp': 1500.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '40151200', 'amount': 1575.00, 'schedule': 'OTC'},
    {'name': 'SURGICAR GLOVES 7.5  ST [KNANAM]', 'generic': 'Sterile Surgical Gloves 7.5', 'form': 'consumable', 'strength': '7.5', 'category': 'Surgical Consumables', 'mfr': 'KNANA', 'manufacturer': 'Kanam Latex', 'pack': '1S', 'batch': '26J2015', 'exp': '09/31', 'qty': 75, 'free': 0, 'rate': 18.50, 'mrp': 100.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '40151200', 'amount': 1387.50, 'schedule': 'OTC'},
    {'name': 'DIS MASK ELASTIC [MEDI] 4 PLAY', 'generic': 'Surgical 4-Ply Face Mask with Earloop', 'form': 'consumable', 'strength': '4-Ply', 'category': 'Surgical Consumables', 'mfr': 'MEDIT', 'manufacturer': 'Meditech', 'pack': '1S', 'batch': 'MMA/01/26', 'exp': '03/29', 'qty': 200, 'free': 0, 'rate': 3.10, 'mrp': 12.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '62171020', 'amount': 620.00, 'schedule': 'OTC'},
    {'name': 'FENAK INJ 3ML', 'generic': 'Diclofenac Sodium Inj 75mg/3ml', 'form': 'injection', 'strength': '75mg/3ml', 'category': 'Analgesics / NSAID', 'mfr': 'RANBA', 'manufacturer': 'Ranbaxy / Sun', 'pack': '3ML', 'batch': 'NPC00160', 'exp': '05/28', 'qty': 200, 'free': 0, 'rate': 4.30, 'mrp': 5.43, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 860.00, 'schedule': 'H'},
    {'name': 'NS 500ML [ACULIFE]', 'generic': 'Sodium Chloride 0.9% IV Infusion', 'form': 'infusion', 'strength': '500 ml', 'category': 'IV Fluids', 'mfr': 'ACULI', 'manufacturer': 'Aculife', 'pack': '500ML', 'batch': '1i265307', 'exp': '08/29', 'qty': 50, 'free': 0, 'rate': 27.90, 'mrp': 37.48, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045020', 'amount': 1395.00, 'schedule': 'H'},
    {'name': 'NS 100ML [ACCULIFE]', 'generic': 'Sodium Chloride 0.9% IV Infusion', 'form': 'infusion', 'strength': '100 ml', 'category': 'IV Fluids', 'mfr': 'ACCUL', 'manufacturer': 'Aculife', 'pack': '100ML', 'batch': '2e261137', 'exp': '04/30', 'qty': 100, 'free': 0, 'rate': 15.00, 'mrp': 21.01, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045020', 'amount': 1500.00, 'schedule': 'H'},
    {'name': 'RL [ACCULIFE]500ML', 'generic': 'Compound Sodium Lactate IV Infusion', 'form': 'infusion', 'strength': '500 ml', 'category': 'IV Fluids', 'mfr': 'ACCUL', 'manufacturer': 'Aculife', 'pack': '500ML', 'batch': '1H264318', 'exp': '07/29', 'qty': 25, 'free': 0, 'rate': 30.50, 'mrp': 60.25, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045020', 'amount': 762.50, 'schedule': 'H'},
    {'name': 'DNS [ACULIFE] 500ML', 'generic': 'Dextrose 5% + Sodium Chloride 0.9%', 'form': 'infusion', 'strength': '500 ml', 'category': 'IV Fluids', 'mfr': 'ACULI', 'manufacturer': 'Aculife', 'pack': '500ML', 'batch': 'IG263745', 'exp': '06/29', 'qty': 25, 'free': 0, 'rate': 29.50, 'mrp': 40.82, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045020', 'amount': 737.50, 'schedule': 'H'},
    {'name': 'D 25% [ACCULIFE] 100ML', 'generic': 'Dextrose 25% w/v IV Infusion', 'form': 'infusion', 'strength': '100 ml', 'category': 'IV Fluids', 'mfr': 'ACULI', 'manufacturer': 'Aculife', 'pack': '100ML', 'batch': '1E2625045', 'exp': '10/27', 'qty': 4, 'free': 0, 'rate': 15.80, 'mrp': 22.79, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045020', 'amount': 63.20, 'schedule': 'H'},
    {'name': 'D 5% [ACULIFE] 500ML', 'generic': 'Dextrose 5% w/v IV Infusion', 'form': 'infusion', 'strength': '500 ml', 'category': 'IV Fluids', 'mfr': 'ACULI', 'manufacturer': 'Aculife', 'pack': '500ML', 'batch': '1E262934', 'exp': '04/29', 'qty': 5, 'free': 0, 'rate': 28.50, 'mrp': 40.57, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045020', 'amount': 142.50, 'schedule': 'H'},
    {'name': 'D 10%  (ACCULIFE] 500ML', 'generic': 'Dextrose 10% w/v IV Infusion', 'form': 'infusion', 'strength': '500 ml', 'category': 'IV Fluids', 'mfr': 'ACULI', 'manufacturer': 'Aculife', 'pack': '500ML', 'batch': '1F263051', 'exp': '06/29', 'qty': 3, 'free': 0, 'rate': 31.50, 'mrp': 36.72, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045020', 'amount': 94.50, 'schedule': 'H'},
    {'name': 'EASY FIX [M] [DYNA]', 'generic': 'IV Cannula Fixation Dressing Medium', 'form': 'consumable', 'strength': 'Medium', 'category': 'Surgical Consumables', 'mfr': 'DYNA', 'manufacturer': 'Dynamic Techno Medicals', 'pack': '1S', 'batch': '264921', 'exp': '09/29', 'qty': 30, 'free': 0, 'rate': 6.90, 'mrp': 48.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30059040', 'amount': 207.00, 'schedule': 'OTC'},
    {'name': 'WINSET [BAG] 150\'S', 'generic': 'IV Administration Set with Air Vent', 'form': 'consumable', 'strength': '150s', 'category': 'Surgical Consumables', 'mfr': 'MEDIT', 'manufacturer': 'Meditech', 'pack': '150S', 'batch': 'W/116/26', 'exp': '09/29', 'qty': 1, 'free': 0, 'rate': 2050.00, 'mrp': 2700.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183990', 'amount': 2050.00, 'schedule': 'OTC'},
    {'name': 'SV SET [TOP] 22G', 'generic': 'Butterfly Scalp Vein Set 22G', 'form': 'consumable', 'strength': '22G', 'category': 'Surgical Consumables', 'mfr': 'TOP [', 'manufacturer': 'Top Surgical', 'pack': '1S', 'batch': '6F10S', 'exp': '05/31', 'qty': 100, 'free': 0, 'rate': 29.50, 'mrp': 51.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183290', 'amount': 2950.00, 'schedule': 'OTC'},
    {'name': 'BD VENFLON I 20G', 'generic': 'IV Cannula with Injection Port 20G Pink', 'form': 'consumable', 'strength': '20G', 'category': 'Surgical Consumables', 'mfr': 'BD ME', 'manufacturer': 'Becton Dickinson', 'pack': '1S', 'batch': '6147760', 'exp': '04/31', 'qty': 10, 'free': 0, 'rate': 43.50, 'mrp': 353.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183100', 'amount': 435.00, 'schedule': 'OTC'},

    # Page 4
    {'name': 'BD VENFLON I 22G', 'generic': 'IV Cannula with Injection Port 22G Blue', 'form': 'consumable', 'strength': '22G', 'category': 'Surgical Consumables', 'mfr': 'BD ME', 'manufacturer': 'Becton Dickinson', 'pack': '1S', 'batch': '6126412', 'exp': '04/31', 'qty': 10, 'free': 0, 'rate': 43.50, 'mrp': 353.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183100', 'amount': 435.00, 'schedule': 'OTC'},
    {'name': 'BD VENFLON I 18G', 'generic': 'IV Cannula with Injection Port 18G Green', 'form': 'consumable', 'strength': '18G', 'category': 'Surgical Consumables', 'mfr': 'BD ME', 'manufacturer': 'Becton Dickinson', 'pack': '1S', 'batch': '6182509', 'exp': '08/31', 'qty': 2, 'free': 0, 'rate': 43.50, 'mrp': 353.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183100', 'amount': 87.00, 'schedule': 'OTC'},
    {'name': 'BD NEOFLON PRO 24', 'generic': 'Neonatal IV Cannula 24G Yellow', 'form': 'consumable', 'strength': '24G', 'category': 'Surgical Consumables', 'mfr': 'BD', 'manufacturer': 'Becton Dickinson', 'pack': '1S', 'batch': '6176020', 'exp': '06/30', 'qty': 3, 'free': 0, 'rate': 84.50, 'mrp': 429.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183930', 'amount': 253.50, 'schedule': 'OTC'},
    {'name': 'NEEDLE HOLDER 6" 1\'S', 'generic': 'Mayo-Hegar Needle Holder 6 inch Stainless Steel', 'form': 'consumable', 'strength': '6 inch', 'category': 'Medical Instruments', 'mfr': 'INSTR', 'manufacturer': 'Surgicals', 'pack': '1S', 'batch': 'HIN01', 'exp': '12/35', 'qty': 1, 'free': 0, 'rate': 255.00, 'mrp': 450.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '90183210', 'amount': 255.00, 'schedule': 'OTC'},
    {'name': 'BECTODINE OINTMENT 250GM', 'generic': 'Povidone Iodine Ointment 5% w/w', 'form': 'ointment', 'strength': '250 g', 'category': 'Antiseptic / Wound Care', 'mfr': 'RANBA', 'manufacturer': 'Ranbaxy / Sun', 'pack': '250GM', 'batch': 'ZCD0073', 'exp': '04/28', 'qty': 2, 'free': 0, 'rate': 140.00, 'mrp': 243.75, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 280.00, 'schedule': 'OTC'},
    {'name': 'DISPOSABLE BED SHEET [PSI] 1S', 'generic': 'Non-Woven Disposable Patient Bed Sheet', 'form': 'consumable', 'strength': '1 pc', 'category': 'Hospital Linen', 'mfr': 'SURGI', 'manufacturer': 'Surgicals', 'pack': '1S', 'batch': 'S135042601', 'exp': '03/29', 'qty': 10, 'free': 0, 'rate': 18.50, 'mrp': 45.00, 'gst': 18.0, 'disc': 0.0, 'hsn': '39249090', 'amount': 185.00, 'schedule': 'OTC'},
    {'name': 'RUBBER SHEET(IMPOR) 1\'S', 'generic': 'Hospital Mackintosh Rubber Sheet', 'form': 'consumable', 'strength': '1 pc', 'category': 'Hospital Linen', 'mfr': 'SURGI', 'manufacturer': 'Surgicals', 'pack': '1S', 'batch': 'HIN02', 'exp': '12/35', 'qty': 2, 'free': 0, 'rate': 165.00, 'mrp': 300.00, 'gst': 18.0, 'disc': 0.0, 'hsn': '39204300', 'amount': 330.00, 'schedule': 'OTC'},
]

suppliers_data.append({
    'supplier': {
        'code': 'SUP-KMS',
        'name': 'K.M.S. SURGICAL AND DRUGS',
        'contact_person': 'Desk',
        'phone': '9842133518, 9842733514',
        'address': '57, Perumal Sannathi Street, Tirunelveli - 627 001',
        'gstin': '33AJEPM8070B1ZJ',
        'dl_number': 'TNY/972/20B, TNY/870/21B, TN/TNN/20G/00007',
        'credit_days': 30,
        'active': 1
    },
    'purchase': {
        'invoice_no': '22828',
        'invoice_date': '2026-11-26',
        'gross': 43066.45,
        'discount': 0.00,
        'tax': 2564.80,
        'net': 45631.00,
        'paid': 45631.00,
        'status': 'paid',
        'notes': 'K.M.S. SURGICAL AND DRUGS Cash Bill #22828'
    },
    'items': kms_items
})

# ==============================================================================
# 3. SRI NATARAJA MEDICAL AGENCIES (Invoice KSM26099022, 34 items, Net 9883.00)
# ==============================================================================
snma_items = [
    # Page 1
    {'name': 'ATORVA 80MG', 'generic': 'Atorvastatin 80mg', 'form': 'tablet', 'strength': '80 mg', 'category': 'Cardiovascular', 'mfr': 'ZYDU', 'manufacturer': 'Zydus Healthcare', 'pack': '10S', 'batch': 'IB02335A', 'exp': '08/28', 'qty': 1, 'free': 0, 'rate': 332.42, 'mrp': 436.30, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049079', 'amount': 332.42, 'schedule': 'H'},
    {'name': 'ALPRAX 0.25 TAB', 'generic': 'Alprazolam 0.25mg', 'form': 'tablet', 'strength': '0.25 mg', 'category': 'Psychiatry', 'mfr': 'TORR', 'manufacturer': 'Torrent Pharmaceuticals', 'pack': '15S', 'batch': 'BE09260024', 'exp': '07/29', 'qty': 5, 'free': 0, 'rate': 33.17, 'mrp': 43.54, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049088', 'amount': 165.85, 'schedule': 'H'},
    {'name': 'ALPRAX 0.5 TAB', 'generic': 'Alprazolam 0.5mg', 'form': 'tablet', 'strength': '0.5 mg', 'category': 'Psychiatry', 'mfr': 'TORR', 'manufacturer': 'Torrent Pharmaceuticals', 'pack': '15S', 'batch': 'DE10260034', 'exp': '07/29', 'qty': 5, 'free': 0, 'rate': 68.11, 'mrp': 89.40, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049088', 'amount': 340.55, 'schedule': 'H'},
    {'name': 'CIPLOX EYE DROPS', 'generic': 'Ciprofloxacin 0.3% Eye/Ear Drops', 'form': 'drops', 'strength': '10 ml', 'category': 'Ophthalmology', 'mfr': 'CIPL', 'manufacturer': 'Cipla', 'pack': '10ML', 'batch': '5T00210', 'exp': '05/28', 'qty': 5, 'free': 0, 'rate': 12.56, 'mrp': 16.48, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 62.80, 'schedule': 'H'},
    {'name': 'CIPLOX 500 TAB', 'generic': 'Ciprofloxacin 500mg', 'form': 'tablet', 'strength': '500 mg', 'category': 'Antibiotics', 'mfr': 'CIPL', 'manufacturer': 'Cipla', 'pack': '2S', 'batch': '6EC0267', 'exp': '04/29', 'qty': 2, 'free': 0, 'rate': 54.95, 'mrp': 72.12, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 109.90, 'schedule': 'H'},
    {'name': 'NEXPRO 40 TAB', 'generic': 'Esomeprazole 40mg', 'form': 'tablet', 'strength': '40 mg', 'category': 'Gastrointestinal', 'mfr': 'TORR', 'manufacturer': 'Torrent Pharmaceuticals', 'pack': '15S', 'batch': 'CF25260120', 'exp': '07/29', 'qty': 5, 'free': 0, 'rate': 150.00, 'mrp': 196.87, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049039', 'amount': 750.00, 'schedule': 'H'},
    {'name': 'REBESTRONE', 'generic': 'Allylestrenol 5mg', 'form': 'tablet', 'strength': '5 mg', 'category': 'Gynaecology', 'mfr': 'TORR', 'manufacturer': 'Torrent Pharmaceuticals', 'pack': '10S', 'batch': 'DAF6004B', 'exp': '05/29', 'qty': 5, 'free': 0, 'rate': 44.09, 'mrp': 57.87, 'gst': 5.0, 'disc': 0.0, 'hsn': '30043919', 'amount': 220.45, 'schedule': 'H'},
    {'name': 'ATORVA 10MG', 'generic': 'Atorvastatin 10mg', 'form': 'tablet', 'strength': '10 mg', 'category': 'Cardiovascular', 'mfr': 'ZYDU', 'manufacturer': 'Zydus Healthcare', 'pack': '15S', 'batch': 'IB02014A', 'exp': '07/29', 'qty': 3, 'free': 0, 'rate': 61.06, 'mrp': 80.14, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049079', 'amount': 183.18, 'schedule': 'H'},
    {'name': 'CLOPYLET', 'generic': 'Clopidogrel 75mg', 'form': 'tablet', 'strength': '75 mg', 'category': 'Cardiovascular', 'mfr': 'SUN', 'manufacturer': 'Sun Pharma', 'pack': '15S', 'batch': 'GTH2972A', 'exp': '08/28', 'qty': 3, 'free': 0, 'rate': 81.83, 'mrp': 107.40, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 245.49, 'schedule': 'H'},
    {'name': 'LONAZEP 0.25', 'generic': 'Clonazepam 0.25mg', 'form': 'tablet', 'strength': '0.25 mg', 'category': 'Psychiatry', 'mfr': 'SUN', 'manufacturer': 'Sun Pharma', 'pack': '15S', 'batch': 'SIH1238A', 'exp': '05/28', 'qty': 2, 'free': 0, 'rate': 24.68, 'mrp': 32.39, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049082', 'amount': 49.36, 'schedule': 'H1'},
    {'name': 'LONAZEP 0.5', 'generic': 'Clonazepam 0.5mg', 'form': 'tablet', 'strength': '0.5 mg', 'category': 'Psychiatry', 'mfr': 'SUN', 'manufacturer': 'Sun Pharma', 'pack': '15S', 'batch': 'SIH1453A', 'exp': '06/29', 'qty': 3, 'free': 0, 'rate': 42.35, 'mrp': 55.59, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049082', 'amount': 127.05, 'schedule': 'H1'},
    {'name': 'NEXITO 10MG TAB', 'generic': 'Escitalopram 10mg', 'form': 'tablet', 'strength': '10 mg', 'category': 'Psychiatry', 'mfr': 'SUN', 'manufacturer': 'Sun Pharma', 'pack': '15S', 'batch': 'SIH1258A', 'exp': '05/28', 'qty': 2, 'free': 0, 'rate': 110.59, 'mrp': 145.15, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 221.18, 'schedule': 'H'},
    {'name': 'ROSUVAS 5MG', 'generic': 'Rosuvastatin 5mg', 'form': 'tablet', 'strength': '5 mg', 'category': 'Cardiovascular', 'mfr': 'RANB', 'manufacturer': 'Sun / Ranbaxy', 'pack': '15S', 'batch': 'SIH1441A', 'exp': '01/29', 'qty': 1, 'free': 0, 'rate': 163.81, 'mrp': 215.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 163.81, 'schedule': 'H'},
    {'name': 'SILVEREX IONIC 10GM', 'generic': 'Silver Sulfadiazine + Chlorhexidine', 'form': 'ointment', 'strength': '10 g', 'category': 'Dermatology', 'mfr': 'RANB', 'manufacturer': 'Sun / Ranbaxy', 'pack': '10GM', 'batch': 'RDD0129', 'exp': '05/28', 'qty': 5, 'free': 0, 'rate': 96.00, 'mrp': 126.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049087', 'amount': 480.00, 'schedule': 'OTC'},
    {'name': 'THROMBOPHOB OINT', 'generic': 'Heparin Sodium + Benzyl Nicotinate', 'form': 'ointment', 'strength': '20 g', 'category': 'Topical / Anti-thrombotic', 'mfr': 'ZYDU', 'manufacturer': 'Zydus Healthcare', 'pack': '20GM', 'batch': 'IB02117A', 'exp': '07/29', 'qty': 7, 'free': 1, 'rate': 180.42, 'mrp': 236.80, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 1262.94, 'schedule': 'OTC'},

    # Page 2
    {'name': 'TRYPTOMER 10MG TAB', 'generic': 'Amitriptyline Hydrochloride 10mg', 'form': 'tablet', 'strength': '10 mg', 'category': 'Psychiatry', 'mfr': 'DR R', 'manufacturer': "Dr. Reddy's", 'pack': '30S', 'batch': 'B2600311', 'exp': '07/28', 'qty': 2, 'free': 0, 'rate': 58.58, 'mrp': 76.88, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 117.16, 'schedule': 'H'},
    {'name': 'V WASH PLUS 20ML', 'generic': 'Lactic Acid Intimate Wash', 'form': 'wash', 'strength': '20 ml', 'category': 'Gynaecology / Hygiene', 'mfr': 'K.K', 'manufacturer': 'K.K. Healthcare', 'pack': '20ML', 'batch': 'B162', 'exp': '07/28', 'qty': 10, 'free': 0, 'rate': 37.00, 'mrp': 50.00, 'gst': 18.0, 'disc': 0.0, 'hsn': '34025000', 'amount': 370.00, 'schedule': 'OTC'},
    {'name': 'BETNOVATE GM SKIN CREAM', 'generic': 'Betamethasone + Gentamicin + Miconazole', 'form': 'ointment', 'strength': '20 g', 'category': 'Dermatology', 'mfr': 'GLAX', 'manufacturer': 'GlaxoSmithKline', 'pack': '20GM', 'batch': '224P', 'exp': '08/27', 'qty': 2, 'free': 0, 'rate': 35.53, 'mrp': 46.63, 'gst': 5.0, 'disc': 0.0, 'hsn': '30043200', 'amount': 71.06, 'schedule': 'H'},
    {'name': 'BETNOVATE SKIN CREAM', 'generic': 'Betamethasone Valerate 0.1%', 'form': 'ointment', 'strength': '20 g', 'category': 'Dermatology', 'mfr': 'GLAX', 'manufacturer': 'GlaxoSmithKline', 'pack': '20GM', 'batch': 'AH2U', 'exp': '07/28', 'qty': 2, 'free': 0, 'rate': 17.04, 'mrp': 22.36, 'gst': 5.0, 'disc': 0.0, 'hsn': '30043200', 'amount': 34.08, 'schedule': 'H'},
    {'name': 'COMBIFLAM TAB', 'generic': 'Ibuprofen 400mg + Paracetamol 325mg', 'form': 'tablet', 'strength': '400mg/325mg', 'category': 'Analgesics', 'mfr': 'SANO', 'manufacturer': 'Sanofi India', 'pack': '20S', 'batch': '6GHC4B5', 'exp': '06/28', 'qty': 10, 'free': 0, 'rate': 43.77, 'mrp': 57.45, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049063', 'amount': 437.70, 'schedule': 'OTC'},
    {'name': 'ECOSPRIN 150MG', 'generic': 'Aspirin Gastro-resistant 150mg', 'form': 'tablet', 'strength': '150 mg', 'category': 'Cardiovascular', 'mfr': 'USV', 'manufacturer': 'USV Ltd', 'pack': '14S', 'batch': '04012338', 'exp': '07/28', 'qty': 1, 'free': 0, 'rate': 8.69, 'mrp': 10.55, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 8.69, 'schedule': 'OTC'},
    {'name': 'ECOSPRIN 325MG', 'generic': 'Aspirin Gastro-resistant 325mg', 'form': 'tablet', 'strength': '325 mg', 'category': 'Cardiovascular', 'mfr': 'USV', 'manufacturer': 'USV Ltd', 'pack': '14S', 'batch': '56002236', 'exp': '05/28', 'qty': 10, 'free': 0, 'rate': 8.20, 'mrp': 9.97, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 82.00, 'schedule': 'OTC'},
    {'name': 'ECOSPRIN 75MG', 'generic': 'Aspirin Gastro-resistant 75mg', 'form': 'tablet', 'strength': '75 mg', 'category': 'Cardiovascular', 'mfr': 'USV', 'manufacturer': 'USV Ltd', 'pack': '14S', 'batch': '04012348', 'exp': '07/28', 'qty': 10, 'free': 0, 'rate': 4.34, 'mrp': 5.29, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 43.40, 'schedule': 'OTC'},
    {'name': 'NEOSPORIN POWDER', 'generic': 'Bacitracin + Neomycin + Polymyxin B', 'form': 'powder', 'strength': '10 g', 'category': 'Antibiotics / Topical', 'mfr': 'GLAX', 'manufacturer': 'GlaxoSmithKline', 'pack': '10GM', 'batch': 'NA155', 'exp': '07/28', 'qty': 2, 'free': 0, 'rate': 89.75, 'mrp': 117.80, 'gst': 5.0, 'disc': 0.0, 'hsn': '30042099', 'amount': 179.50, 'schedule': 'H'},
    {'name': 'ULTRACET SEMI', 'generic': 'Tramadol 18.75mg + Paracetamol 162.5mg', 'form': 'tablet', 'strength': 'Semi', 'category': 'Analgesics', 'mfr': 'JJ', 'manufacturer': 'Johnson & Johnson', 'pack': '15S', 'batch': 'J126010', 'exp': '04/28', 'qty': 2, 'free': 0, 'rate': 151.85, 'mrp': 199.30, 'gst': 5.0, 'disc': 0.0, 'hsn': '30042099', 'amount': 303.70, 'schedule': 'H1'},
    {'name': 'ZENTEL SUS', 'generic': 'Albendazole 400mg/10ml', 'form': 'suspension', 'strength': '400mg/10ml', 'category': 'Anthelmintic', 'mfr': 'MEDI', 'manufacturer': 'GSK / Meda', 'pack': '10ML', 'batch': 'NA336', 'exp': '03/29', 'qty': 10, 'free': 0, 'rate': 14.64, 'mrp': 19.22, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049021', 'amount': 146.40, 'schedule': 'H'},
    {'name': 'ZENTEL TAB', 'generic': 'Albendazole 400mg', 'form': 'tablet', 'strength': '400 mg', 'category': 'Anthelmintic', 'mfr': 'MEDI', 'manufacturer': 'GSK / Meda', 'pack': '1S', 'batch': 'A28B', 'exp': '03/29', 'qty': 10, 'free': 0, 'rate': 6.64, 'mrp': 8.72, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049021', 'amount': 66.40, 'schedule': 'H'},
    {'name': 'DERMADEW SOAP', 'generic': 'Aloe Vera + Glycerin Moisturizing Soap', 'form': 'soap', 'strength': '75 g', 'category': 'Dermatology', 'mfr': 'H&H', 'manufacturer': 'H&H Healthcare', 'pack': '75GM', 'batch': 'B5018', 'exp': '07/29', 'qty': 2, 'free': 0, 'rate': 152.38, 'mrp': 200.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '34011190', 'amount': 304.76, 'schedule': 'OTC'},
    {'name': 'CYSTONE TAB', 'generic': 'Didymocarpus + Saxifraga Ayurvedic', 'form': 'tablet', 'strength': '60s', 'category': 'Ayurvedic / Urology', 'mfr': 'HIMA', 'manufacturer': 'Himalaya Wellness', 'pack': '60S', 'batch': '111261150', 'exp': '08/29', 'qty': 1, 'free': 0, 'rate': 185.14, 'mrp': 243.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049011', 'amount': 185.14, 'schedule': 'OTC'},
    {'name': 'DEXORANGE SYP', 'generic': 'Ferric Ammonium Citrate + Folic Acid + B12', 'form': 'syrup', 'strength': '200 ml', 'category': 'Haematinic / Iron', 'mfr': 'FRAN', 'manufacturer': 'Franco-Indian', 'pack': '200ML', 'batch': 'S0166115', 'exp': '12/27', 'qty': 5, 'free': 0, 'rate': 165.56, 'mrp': 217.30, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049010', 'amount': 827.80, 'schedule': 'OTC'},

    # Page 3
    {'name': 'EVION 400MG CAP', 'generic': 'Vitamin E (Tocopheryl Acetate) 400mg', 'form': 'capsule', 'strength': '400 mg', 'category': 'Vitamins / Supplements', 'mfr': 'HIM', 'manufacturer': 'Merck / P&G', 'pack': '30S', 'batch': '372401093', 'exp': '10/27', 'qty': 2, 'free': 0, 'rate': 161.57, 'mrp': 220.31, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049011', 'amount': 323.14, 'schedule': 'OTC'},
    {'name': 'P-100 DROPS', 'generic': 'Paracetamol Paediatric Drops 100mg/ml', 'form': 'drops', 'strength': '15 ml', 'category': 'Paediatrics', 'mfr': 'APEX', 'manufacturer': 'Apex Laboratories', 'pack': '15ML', 'batch': 'PMD26048', 'exp': '09/28', 'qty': 1, 'free': 0, 'rate': 21.48, 'mrp': 28.19, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049031', 'amount': 21.48, 'schedule': 'OTC'},
    {'name': 'SUCRAFIL O GEL', 'generic': 'Sucralfate 1000mg + Oxetacaine 20mg', 'form': 'suspension', 'strength': '200 ml', 'category': 'Gastrointestinal', 'mfr': 'FOUR', 'manufacturer': 'Fourrts Laboratories', 'pack': '200ML', 'batch': 'P0748', 'exp': '06/29', 'qty': 5, 'free': 0, 'rate': 224.76, 'mrp': 295.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049039', 'amount': 1123.80, 'schedule': 'H'},
    {'name': 'SUCRAFIL SYP', 'generic': 'Sucralfate 1000mg/5ml', 'form': 'suspension', 'strength': '200 ml', 'category': 'Gastrointestinal', 'mfr': 'FOUR', 'manufacturer': 'Fourrts Laboratories', 'pack': '200ML', 'batch': 'P0874', 'exp': '07/29', 'qty': 3, 'free': 0, 'rate': 165.34, 'mrp': 217.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049039', 'amount': 496.02, 'schedule': 'H'},
]

suppliers_data.append({
    'supplier': {
        'code': 'SUP-SNMA',
        'name': 'SRI NATARAJA MEDICAL AGENCIES',
        'contact_person': 'Desk',
        'phone': '9952070292, 9342840499',
        'address': '31, Ground Floor, Perumal Sannathi Street, Tirunelveli',
        'gstin': '33AAMFS4546F1Z4',
        'dl_number': 'TNY/2282/20B, TNY/2084/21B',
        'credit_days': 30,
        'active': 1
    },
    'purchase': {
        'invoice_no': 'KSM26099022',
        'invoice_date': '2026-11-26',
        'gross': 9861.62,
        'discount': 493.10,
        'tax': 514.12,
        'net': 9883.00,
        'paid': 0.00,
        'status': 'received',
        'notes': 'SRI NATARAJA MEDICAL AGENCIES Credit Bill #KSM26099022'
    },
    'items': snma_items
})

# ==============================================================================
# 4. SEETHA PHARMACEUTICALS (Invoice A017986, 3 items, Net 1789.00)
# ==============================================================================
seetha_items = [
    {'name': 'VH-3', 'generic': 'Clindamycin + Clotrimazole Vaginal Suppository', 'form': 'tablet', 'strength': '3s', 'category': 'Gynaecology', 'mfr': 'SYST', 'manufacturer': 'Systopic Laboratories', 'pack': '3S', 'batch': 'UIAAP006', 'exp': '12/27', 'qty': 10, 'free': 0, 'rate': 77.85, 'mrp': 102.18, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049029', 'amount': 817.42, 'schedule': 'H'},
    {'name': 'AF KIT TAB', 'generic': 'Fluconazole + Azithromycin + Secnidazole', 'form': 'tablet', 'strength': 'Kit 4s', 'category': 'Gynaecology', 'mfr': 'SYST', 'manufacturer': 'Systopic Laboratories', 'pack': '4S', 'batch': 'AFK2504', 'exp': '04/27', 'qty': 2, 'free': 0, 'rate': 87.61, 'mrp': 115.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049029', 'amount': 183.98, 'schedule': 'H'},
    {'name': 'SYSRON NCR 15', 'generic': 'Norethisterone CR 15mg', 'form': 'tablet', 'strength': '15 mg', 'category': 'Gynaecology', 'mfr': 'SYST', 'manufacturer': 'Systopic Laboratories', 'pack': '5S', 'batch': 'NCR2507', 'exp': '10/27', 'qty': 10, 'free': 0, 'rate': 74.99, 'mrp': 98.43, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049099', 'amount': 787.40, 'schedule': 'H'},
]

suppliers_data.append({
    'supplier': {
        'code': 'SUP-SEETHA',
        'name': 'SEETHA PHARMACEUTICALS',
        'contact_person': 'Sales Desk',
        'phone': '0462-2331869, 7598590447',
        'address': '26A, Perumal Sannathi Street, Tirunelveli Junction - 627 001',
        'gstin': '33AVFPS0536B1Z1',
        'dl_number': 'TNY/2169/20B, TNY/1974/21B, TNY/53/20G',
        'credit_days': 30,
        'active': 1
    },
    'purchase': {
        'invoice_no': 'A017986',
        'invoice_date': '2026-11-26',
        'gross': 1703.62,
        'discount': 0.00,
        'tax': 85.18,
        'net': 1789.00,
        'paid': 0.00,
        'status': 'received',
        'notes': 'SEETHA PHARMACEUTICALS GST Invoice #A017986'
    },
    'items': seetha_items
})

# ==============================================================================
# 5. SRI GUHAN AGENCIES (Invoice A098064, 3 items, Net 4128.00)
# ==============================================================================
sga_items_1 = [
    {'name': 'APEXFER TAB', 'generic': 'Ferrous Ascorbate + Folic Acid + Zinc', 'form': 'tablet', 'strength': '10s', 'category': 'Haematinic / Iron', 'mfr': 'APE', 'manufacturer': 'Apex Laboratories', 'pack': '10S', 'batch': 'AFTTL2603', 'exp': '10/27', 'qty': 10, 'free': 2, 'rate': 148.57, 'mrp': 195.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '21069099', 'amount': 1559.98, 'schedule': 'OTC'},
    {'name': 'EVAZEAL 200SR TABS', 'generic': 'Natural Micronised Progesterone 200mg SR', 'form': 'tablet', 'strength': '200 mg SR', 'category': 'Gynaecology', 'mfr': 'APE', 'manufacturer': 'Apex Laboratories', 'pack': '10S', 'batch': 'EZTSK2507', 'exp': '09/27', 'qty': 5, 'free': 5, 'rate': 399.28, 'mrp': 524.06, 'gst': 5.0, 'disc': 0.0, 'hsn': '30043919', 'amount': 2096.22, 'schedule': 'H'},
    {'name': 'FOLINZ TABS', 'generic': 'L-Methylfolate + Pyridoxal 5-Phosphate + Methylcobalamin', 'form': 'tablet', 'strength': '10s', 'category': 'Vitamins / Gynaecology', 'mfr': 'APE', 'manufacturer': 'Apex Laboratories', 'pack': '10S', 'batch': 'FZT26005', 'exp': '12/27', 'qty': 10, 'free': 2, 'rate': 44.95, 'mrp': 59.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30045090', 'amount': 471.98, 'schedule': 'OTC'},
]

suppliers_data.append({
    'supplier': {
        'code': 'SUP-SGA',
        'name': 'SRI GUHAN AGENCIES',
        'contact_person': 'Sales',
        'phone': '0462-2337356, 9994275338',
        'address': '30/1, Perumal Sannathi Street, Tirunelveli - 627 001',
        'gstin': '33ABXFS0440A1ZG',
        'dl_number': 'TNY/1993/20B, TNY/1801/21B',
        'credit_days': 30,
        'active': 1
    },
    'purchase': {
        'invoice_no': 'A098064',
        'invoice_date': '2026-11-27',
        'gross': 3931.60,
        'discount': 0.00,
        'tax': 196.58,
        'net': 4128.00,
        'paid': 0.00,
        'status': 'received',
        'notes': 'SRI GUHAN AGENCIES Credit Bill #A098064'
    },
    'items': sga_items_1
})

# ==============================================================================
# 6. SRI GUHAN AGENCIES (Invoice A098066, 2 items, Net 1380.00)
# ==============================================================================
sga_items_2 = [
    {'name': 'APEXFER TAB', 'generic': 'Ferrous Ascorbate + Folic Acid + Zinc', 'form': 'tablet', 'strength': '10s', 'category': 'Haematinic / Iron', 'mfr': 'APE', 'manufacturer': 'Apex Laboratories', 'pack': '10S', 'batch': 'AFTTL2602', 'exp': '10/27', 'qty': 7, 'free': 1, 'rate': 148.57, 'mrp': 195.00, 'gst': 5.0, 'disc': 3.0, 'hsn': '21069099', 'amount': 1059.23, 'schedule': 'OTC'},
    {'name': 'FOLINZ TABS', 'generic': 'L-Methylfolate + Pyridoxal 5-Phosphate + Methylcobalamin', 'form': 'tablet', 'strength': '10s', 'category': 'Vitamins / Gynaecology', 'mfr': 'APE', 'manufacturer': 'Apex Laboratories', 'pack': '10S', 'batch': 'FZT26005', 'exp': '12/27', 'qty': 7, 'free': 1, 'rate': 44.95, 'mrp': 59.00, 'gst': 5.0, 'disc': 3.0, 'hsn': '30045090', 'amount': 320.47, 'schedule': 'OTC'},
]

suppliers_data.append({
    'supplier': {
        'code': 'SUP-SGA',
        'name': 'SRI GUHAN AGENCIES',
        'contact_person': 'Sales',
        'phone': '0462-2337356, 9994275338',
        'address': '30/1, Perumal Sannathi Street, Tirunelveli - 627 001',
        'gstin': '33ABXFS0440A1ZG',
        'dl_number': 'TNY/1993/20B, TNY/1801/21B',
        'credit_days': 30,
        'active': 1
    },
    'purchase': {
        'invoice_no': 'A098066',
        'invoice_date': '2026-11-27',
        'gross': 1354.64,
        'discount': 40.64,
        'tax': 65.70,
        'net': 1380.00,
        'paid': 1380.00,
        'status': 'paid',
        'notes': 'SRI GUHAN AGENCIES NEFT Cash Bill #A098066'
    },
    'items': sga_items_2
})

# ==============================================================================
# 7. KUMARAN AGENCIES (Invoice KUN 49199, 4 items, Net 6334.00)
# ==============================================================================
kumaran_items = [
    {'name': 'ESTRO PLUS TAB', 'generic': 'Ethinylestradiol + Levonorgestrel', 'form': 'tablet', 'strength': '21s', 'category': 'Gynaecology / Hormonal', 'mfr': 'ALZ', 'manufacturer': 'Alkem / Alz', 'pack': '21S', 'batch': 'EY26844010', 'exp': '09/28', 'qty': 5, 'free': 1, 'rate': 496.72, 'mrp': 620.90, 'gst': 0.0, 'disc': 0.0, 'hsn': '30066020', 'amount': 2483.60, 'schedule': 'H'},
    {'name': 'HARMONI TAB', 'generic': 'Ethinylestradiol + Gestodene', 'form': 'tablet', 'strength': '21s', 'category': 'Gynaecology / Hormonal', 'mfr': 'ALZ', 'manufacturer': 'Alkem / Alz', 'pack': '21S', 'batch': 'ET26112003', 'exp': '05/28', 'qty': 3, 'free': 0, 'rate': 394.20, 'mrp': 492.75, 'gst': 0.0, 'disc': 0.0, 'hsn': '30066020', 'amount': 1182.60, 'schedule': 'H'},
    {'name': 'CYCLOSET SYRUP', 'generic': 'Ayurvedic Uterine Tonic 300ml', 'form': 'syrup', 'strength': '300 ml', 'category': 'Gynaecology / Uterine', 'mfr': 'ALZ', 'manufacturer': 'Alkem / Alz', 'pack': '300ML', 'batch': 'DK26145045', 'exp': '08/29', 'qty': 8, 'free': 0, 'rate': 272.76, 'mrp': 358.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049011', 'amount': 2182.08, 'schedule': 'OTC'},
    {'name': 'CYCLOSET SYRUP', 'generic': 'Ayurvedic Uterine Tonic 300ml', 'form': 'syrup', 'strength': '300 ml', 'category': 'Gynaecology / Uterine', 'mfr': 'ALZ', 'manufacturer': 'Alkem / Alz', 'pack': '300ML', 'batch': 'DK26145040', 'exp': '07/29', 'qty': 2, 'free': 1, 'rate': 272.76, 'mrp': 358.00, 'gst': 5.0, 'disc': 0.0, 'hsn': '30049011', 'amount': 545.52, 'schedule': 'OTC'},
]

suppliers_data.append({
    'supplier': {
        'code': 'SUP-KUMARAN',
        'name': 'KUMARAN AGENCIES',
        'contact_person': 'Sales',
        'phone': '9443314289',
        'address': '13/7A, (1st Floor), Perumal Sannathi Street, Tirunelveli - 627 001',
        'gstin': '33AAFFK9916J1Z2',
        'dl_number': 'TNY385/20B, TNY351/21B',
        'credit_days': 30,
        'active': 1
    },
    'purchase': {
        'invoice_no': 'KUN 49199',
        'invoice_date': '2026-11-26',
        'gross': 6393.80,
        'discount': 191.82,
        'tax': 132.30,
        'net': 6334.00,
        'paid': 0.00,
        'status': 'received',
        'notes': 'KUMARAN AGENCIES Credit Bill #KUN 49199'
    },
    'items': kumaran_items
})

# Normalize all expiry dates and codes
total_items = 0
for sup in suppliers_data:
    for it in sup['items']:
        total_items += 1
        it['exp'] = norm_exp(it['exp'])
        it['code'] = create_code(it['name'], it.get('strength', ''), it.get('form', ''))

print(f'Total suppliers/invoices: {len(suppliers_data)}, Total items: {total_items}')

with open('data/all_pharmacy_invoices.json', 'w', encoding='utf-8') as f:
    json.dump(suppliers_data, f, indent=2, ensure_ascii=False)

print('Successfully created data/all_pharmacy_invoices.json!')
