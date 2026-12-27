'use strict';
/**
 * Units, reference intervals and what each test is.
 *
 * The clinic's catalogue had a hundred and ninety tests with no unit and no
 * interval against them. Most could never have one — a culture, a biopsy, a
 * dengue card — and reading all of them as gaps hid the ones that were:
 * roughly a hundred hormones, enzymes and markers where a result would be
 * reported as a bare number and nothing would flag it.
 *
 * Three rules were followed in writing this, and they matter more than the
 * figures:
 *
 *   1. A sex-dependent interval is printed, not flagged. Testosterone,
 *      ferritin, prolactin and PSA differ between men and women by more
 *      than the width of either interval. One pair of limits would flag
 *      half the patients wrongly, so those carry the text — which the
 *      report prints in full — and no numeric bounds. A flag the bench
 *      learns to ignore is worse than no flag.
 *   2. A test that is not a number is marked as not a number, rather than
 *      given an interval it cannot have. "Negative" is the expected result
 *      of a dengue card; "No growth after 48 hours" is the expected result
 *      of a culture. Those are printed as the reference and nothing is
 *      flagged against them.
 *   3. Nothing here is the clinic's own interval, and the system does not
 *      pretend otherwise. These are the ordinary adult intervals in common
 *      use. NABH asks a laboratory to verify the intervals it reports
 *      against its own analysers, methods and population, and to have the
 *      pathologist in charge authorise them; `ref_verified_at` records
 *      when that has been done, and any figure the clinic sets itself is
 *      never overwritten by an update.
 *
 * Fields, all optional: unit, low, high, text (printed interval), method,
 * sample, kind ('numeric' | 'qualitative' | 'descriptive'), discipline.
 */

/* The sections a report is divided into, in the order they print. */
const DISCIPLINES = [
  'Haematology',
  'Clinical Biochemistry',
  'Serology & Immunology',
  'Clinical Pathology',
  'Microbiology',
  'Molecular Biology',
  'Histopathology & Cytology',
  'Cardiology',
  'Radiology',
];

const HAEM = 'Haematology';
const BIO = 'Clinical Biochemistry';
const SERO = 'Serology & Immunology';
const PATH = 'Clinical Pathology';
const MICRO = 'Microbiology';
const MOL = 'Molecular Biology';
const HISTO = 'Histopathology & Cytology';

/* Shorthand for the three shapes a result comes in. */
const num = (unit, low, high, rest = {}) => ({ unit, low, high, kind: 'numeric', ...rest });
const txt = (text, rest = {}) => ({ text, kind: 'qualitative', ...rest });
const desc = (text, rest = {}) => ({ text, kind: 'descriptive', ...rest });

const INTERVALS = {
  // ----------------------------------------------------------- haematology
  'SO-PCV': num('%', null, null, { text: 'Male: 40 – 50 · Female: 36 – 46', discipline: HAEM,
    method: 'Calculated', sample: 'EDTA blood' }),
  'SO-RETICULOCY': num('%', 0.5, 2.5, { discipline: HAEM, method: 'Supravital stain',
    sample: 'EDTA blood' }),
  'SO-APTT': num('seconds', 25, 35, { discipline: HAEM, method: 'Coagulometry',
    sample: 'Citrated plasma' }),
  'SO-BLEEDINGTI': num('minutes', 2, 7, { discipline: HAEM, method: 'Duke method',
    sample: 'Capillary blood' }),
  'SO-CLOTTINGTI': num('minutes', 4, 9, { discipline: HAEM, method: 'Capillary tube',
    sample: 'Capillary blood' }),
  'SO-FIBRINOGEN': num('mg/dL', 200, 400, { discipline: HAEM, method: 'Clauss',
    sample: 'Citrated plasma' }),
  'SO-DDIMER': num('ng/mL FEU', null, 500, { discipline: HAEM, method: 'Immunoturbidimetry',
    sample: 'Citrated plasma',
    high: 500,
    interpretation: 'A D-dimer below the cut-off makes venous thromboembolism unlikely in a '
      + 'patient already judged low risk. It is a test for ruling out, not for ruling in.',
    highNote: 'Raised in thrombosis, but also in infection, pregnancy, surgery, malignancy and '
      + 'old age. A raised figure on its own does not diagnose a clot.' }),
  'SO-ANTITHROMB': num('%', 80, 120, { discipline: HAEM, method: 'Chromogenic',
    sample: 'Citrated plasma' }),
  'SO-PROTIENC': num('%', 70, 140, { discipline: HAEM, method: 'Chromogenic',
    sample: 'Citrated plasma' }),
  'SO-PROTIENS': num('%', 60, 140, { discipline: HAEM, method: 'Chromogenic',
    sample: 'Citrated plasma' }),
  'SO-LUPURANTIC': txt('Negative', { discipline: HAEM, method: 'dRVVT',
    sample: 'Citrated plasma' }),
  'SO-PERIPHERAL': desc('Reported as findings', { discipline: HAEM,
    method: 'Leishman stain, light microscopy', sample: 'EDTA blood' }),
  'SO-PERIPHER2': desc('Reported as findings', { discipline: HAEM,
    method: 'Leishman stain, light microscopy', sample: 'EDTA blood' }),
  'SO-PERIPHER3': desc('Reported as findings', { discipline: HAEM,
    method: 'Leishman and supravital stain', sample: 'EDTA blood' }),
  'SO-BONEMARROW': desc('Reported as findings', { discipline: HAEM,
    method: 'Aspiration smear, light microscopy', sample: 'Bone marrow aspirate' }),
  'SO-HBELECTROP': desc('Reported as findings, with the fractions quantified', {
    discipline: HAEM, method: 'HPLC', sample: 'EDTA blood' }),
  'SO-ELECTROPHO': desc('Reported as findings, with the fractions quantified', {
    discipline: HAEM, method: 'Capillary electrophoresis', sample: 'Serum' }),
  'SO-DIRECTCOOM': txt('Negative', { discipline: HAEM, method: 'Column agglutination',
    sample: 'EDTA blood' }),
  'SO-INDIRECTCO': txt('Negative', { discipline: HAEM, method: 'Column agglutination',
    sample: 'Serum' }),
  'SO-CELLCOUNT': desc('Reported as a count with the differential', { discipline: PATH,
    method: 'Microscopy, counting chamber', sample: 'Body fluid' }),
  'SO-KARRYOTYPI': desc('Reported as the karyotype found', { discipline: MOL,
    method: 'G-banding', sample: 'Heparinised blood' }),

  // --------------------------------------------------- clinical biochemistry
  'SO-SGOT': num('U/L', null, 40, { discipline: BIO, method: 'IFCC without P5P',
    sample: 'Serum', low: 5 }),
  'SO-SGPT': num('U/L', null, 41, { discipline: BIO, method: 'IFCC without P5P',
    sample: 'Serum', low: 5 }),
  'SO-GAMMAGLUTA': num('U/L', null, null, { discipline: BIO, method: 'IFCC', sample: 'Serum',
    text: 'Male: up to 55 · Female: up to 38' }),
  'SO-SERUMBILIR': num('mg/dL', 0.2, 1.2, { discipline: BIO, method: 'Diazo', sample: 'Serum' }),
  'SO-TOTALPROTE': num('g/dL', 6.4, 8.3, { discipline: BIO, method: 'Biuret', sample: 'Serum' }),
  'SO-TOTALCHOLE': num('mg/dL', null, 200, { discipline: BIO, method: 'CHOD-PAP',
    sample: 'Serum (fasting preferred)',
    text: 'Desirable: < 200 · Borderline high: 200 – 239 · High: ≥ 240' }),
  'SO-TRIGLICRID': num('mg/dL', null, 150, { discipline: BIO, method: 'GPO-PAP',
    sample: 'Serum (12 h fasting)',
    text: 'Normal: < 150 · Borderline high: 150 – 199 · High: 200 – 499 · Very high: ≥ 500' }),
  'SO-AMYLASE': num('U/L', 28, 100, { discipline: BIO, method: 'CNPG3', sample: 'Serum' }),
  'SO-LIPASE': num('U/L', 13, 60, { discipline: BIO, method: 'Colorimetric', sample: 'Serum' }),
  'SO-LDH': num('U/L', 140, 280, { discipline: BIO, method: 'IFCC', sample: 'Serum' }),
  'SO-CPKTOTAL': num('U/L', null, null, { discipline: BIO, method: 'IFCC', sample: 'Serum',
    text: 'Male: 39 – 308 · Female: 26 – 192' }),
  'SO-CPKMB': num('U/L', null, 25, { discipline: BIO, method: 'Immunoinhibition',
    sample: 'Serum' }),
  'SO-CKMB': num('ng/mL', null, 5, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),
  'SO-MAGNESIUM': num('mg/dL', 1.7, 2.2, { discipline: BIO, method: 'Xylidyl blue',
    sample: 'Serum' }),
  'SO-PHOSPHORUS': num('mg/dL', 2.5, 4.5, { discipline: BIO, method: 'Phosphomolybdate',
    sample: 'Serum' }),
  'SO-POTTASSIUM': num('mmol/L', 3.5, 5.1, { discipline: BIO, method: 'ISE', sample: 'Serum',
    lowNote: 'Weakness, cramps and arrhythmia. Check for diuretics, vomiting and diarrhoea.',
    highNote: 'Confirm on a fresh, unhaemolysed sample before acting — haemolysis in the tube '
      + 'raises potassium on its own.' }),
  'ELEC-SER': {
    kind: 'descriptive', discipline: BIO, sample: 'Serum',
    interpretation:
      'Serum electrolytes are essential for maintaining fluid balance, acid-base status, and neuromuscular function. '
      + 'Sodium (Na) reflects water balance and osmolarity; elevated levels suggest dehydration or hyperaldosteronism, '
      + 'while reduced levels may indicate hyponatremia due to renal, endocrine, or fluid overload states. '
      + 'Potassium (K) is critical for cardiac and muscle function; hyperkalemia may result from renal impairment or tissue breakdown, '
      + 'whereas hypokalemia is often due to gastrointestinal losses or diuretic use. '
      + 'Chloride (Cl) helps regulate acid-base equilibrium; abnormalities often parallel sodium changes or indicate metabolic disturbances. '
      + 'Bicarbonate (HCO3) represents the metabolic component of acid-base balance; low levels are seen in metabolic acidosis, '
      + 'while elevated levels occur in metabolic alkalosis or compensatory states. '
      + 'Interpretation should always be integrated with clinical findings and arterial blood gas analysis when acid-base disorders are suspected.',
  },
  'ELEC-NA': num('mmol/L', 135.0, 145.0, { discipline: BIO, method: 'ISE', sample: 'Serum' }),
  'ELEC-K': num('mmol/L', 3.5, 5.3, { discipline: BIO, method: 'ISE', sample: 'Serum' }),
  'ELEC-CL': num('mEq/L', 95, 105, { discipline: BIO, method: 'ISE', sample: 'Serum' }),
  'ELEC-HCO3': num('mEq/L', 20, 26, { discipline: BIO, method: 'ISE', sample: 'Serum' }),
  'SO-ACIDPHOSPH': num('U/L', null, 6.5, { discipline: BIO, method: 'Colorimetric',
    sample: 'Serum' }),
  'SO-AMMONIA': num('µmol/L', 11, 51, { discipline: BIO, method: 'Enzymatic',
    sample: 'EDTA plasma, on ice' }),
  'SO-LACTATE': num('mmol/L', 0.5, 2.2, { discipline: BIO, method: 'Enzymatic',
    sample: 'Fluoride plasma' }),
  'SO-CERULOPLAS': num('mg/dL', 20, 60, { discipline: BIO, method: 'Immunoturbidimetry',
    sample: 'Serum' }),
  'SO-HOMOCYSTIN': num('µmol/L', 5, 15, { discipline: BIO, method: 'CLIA',
    sample: 'EDTA plasma' }),
  'SO-SRZINC': num('µg/dL', 70, 120, { discipline: BIO, method: 'Colorimetric',
    sample: 'Trace-element tube' }),
  'SO-LITHIUM': num('mmol/L', 0.6, 1.2, { discipline: BIO, method: 'ISE', sample: 'Serum',
    text: 'Therapeutic: 0.6 – 1.2 · Toxic: > 1.5',
    highNote: 'Above 1.5 mmol/L is toxic. Tremor, vomiting and confusion — tell the '
      + 'clinician the same day.' }),
  'SO-MICROALBUM': num('mg/L', null, 20, { discipline: BIO, method: 'Immunoturbidimetry',
    sample: 'Serum' }),
  'SO-URINEMICRO': num('mg/L', null, 30, { discipline: BIO, method: 'Immunoturbidimetry',
    sample: 'Random urine',
    text: 'Normal: < 30 · Microalbuminuria: 30 – 300 · Macroalbuminuria: > 300' }),
  'SO-URINESODIU': num('mmol/L', 40, 220, { discipline: BIO, method: 'ISE',
    sample: '24-hour urine' }),
  'SO-URINEPCR': num('mg/g', null, 150, { discipline: BIO, method: 'Calculated ratio',
    sample: 'Random urine', text: 'Normal: < 150 mg/g creatinine' }),
  'SO-HSCRP': num('mg/L', null, 3, { discipline: BIO, method: 'Immunoturbidimetry',
    sample: 'Serum',
    text: 'Low risk: < 1 · Average risk: 1 – 3 · High risk: > 3',
    interpretation: 'High-sensitivity CRP is used to grade cardiovascular risk in a patient '
      + 'who is otherwise well. It is not the test for an acute infection, where ordinary CRP '
      + 'is both cheaper and more useful.',
    highNote: 'Any current infection or inflammation raises it. Repeat when the patient is '
      + 'well before reading it as a cardiovascular risk.' }),
  'SO-PROCALCITO': num('ng/mL', null, 0.5, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Systemic infection unlikely: < 0.5 · Possible: 0.5 – 2 · Likely: > 2',
    highNote: 'Rises in bacterial sepsis and stays low in most viral illness, which is what '
      + 'makes it useful; surgery and major trauma also raise it.' }),
  'SO-MYOGLOBIN': num('ng/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: 28 – 72 · Female: 25 – 58' }),
  'SO-TROPI': num('ng/mL', null, 0.04, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    interpretation: 'Troponin I is the marker of choice for myocardial injury. A single '
      + 'reading inside the interval early in the illness does not exclude it — the test is '
      + 'repeated after three to six hours.',
    highNote: 'Raised in infarction, and also in myocarditis, pulmonary embolism, sepsis and '
      + 'renal failure. Read it with the history and the tracing.' }),
  'SO-TROPONINT': num('ng/mL', null, 0.014, { discipline: BIO, method: 'CLIA',
    sample: 'Serum' }),
  'SO-BILESALT': txt('Absent', { discipline: PATH, method: 'Hay sulphur', sample: 'Urine' }),
  'SO-BILEPIGMEN': txt('Absent', { discipline: PATH, method: "Fouchet's", sample: 'Urine' }),
  'SO-REDUCINGSU': txt("Absent (Benedict's: blue)", { discipline: PATH,
    method: "Benedict's", sample: 'Urine' }),
  'SO-URINEACETO': txt('Negative', { discipline: PATH, method: 'Nitroprusside',
    sample: 'Urine' }),
  'SO-URINEBENCE': txt('Negative', { discipline: PATH, method: 'Heat and acetic acid',
    sample: 'Urine' }),
  'SO-URINEANALY': desc('Reported parameter by parameter', { discipline: PATH,
    method: 'Dipstick and microscopy', sample: 'Random urine' }),
  'SO-STONEANALY': desc('Reported as the composition found', { discipline: BIO,
    method: 'Chemical analysis', sample: 'Calculus' }),
  'SO-SERUMELECT': desc('Reported as the fractions, with any abnormal band described', {
    discipline: BIO, method: 'Capillary electrophoresis', sample: 'Serum' }),

  // ------------------------------------------------------- hormones & markers
  'SO-TSH': num('µIU/mL', 0.4, 4.0, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Adult: 0.4 – 4.0 · First trimester: 0.1 – 2.5 · Second: 0.2 – 3.0 · Third: 0.3 – 3.0',
    interpretation: 'TSH is the first-line test of thyroid function and moves in the opposite '
      + 'direction to the hormone. It is read with FT4 before any treatment is changed.',
    lowNote: 'Suggests an overactive thyroid, or over-replacement in a patient already on '
      + 'thyroxine.',
    highNote: 'Suggests an underactive thyroid, or under-replacement. Confirm with FT4 and '
      + 'repeat after six weeks before changing a dose.' }),
  'SO-T4': num('µg/dL', 4.5, 12.0, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),
  'SO-FT3': num('pg/mL', 2.3, 4.2, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),
  'SO-FT4': num('ng/dL', 0.8, 1.8, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),
  'SO-FT3FT4TSH': desc('Reported parameter by parameter', { discipline: BIO, method: 'CLIA',
    sample: 'Serum' }),
  'SO-THYROGLOBU': num('ng/mL', 1.4, 78, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),
  'SO-TPO': num('IU/mL', null, 34, { discipline: SERO, method: 'CLIA', sample: 'Serum' }),
  'SO-ANTITPOANT': num('IU/mL', null, 34, { discipline: SERO, method: 'CLIA',
    sample: 'Serum' }),
  'SO-ANTITHYROG': num('IU/mL', null, 115, { discipline: SERO, method: 'CLIA',
    sample: 'Serum' }),
  'SO-FSH': num('mIU/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: 1.5 – 12.4 · Female follicular: 3.5 – 12.5 · Mid-cycle: 4.7 – 21.5 · '
      + 'Luteal: 1.7 – 7.7 · Post-menopausal: 25.8 – 134.8' }),
  'SO-LH': num('mIU/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: 1.7 – 8.6 · Female follicular: 2.4 – 12.6 · Mid-cycle: 14 – 95.6 · '
      + 'Luteal: 1.0 – 11.4 · Post-menopausal: 7.7 – 58.5' }),
  'SO-PROLACTIN': num('ng/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: 4.0 – 15.2 · Female, non-pregnant: 4.8 – 23.3',
    highNote: 'Stress and a difficult venepuncture raise it. Confirm on a rested, repeat '
      + 'sample before investigating further.' }),
  'SO-PROGESTERO': num('ng/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Follicular: < 1.4 · Luteal: 3.3 – 25.6 · Post-menopausal: < 0.7' }),
  'SO-ESTRADIOL': num('pg/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: 11 – 44 · Female follicular: 21 – 251 · Mid-cycle: 38 – 649 · '
      + 'Luteal: 21 – 312 · Post-menopausal: < 28' }),
  'SO-FREETESTOS': num('pg/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: 8.7 – 54.7 · Female: 0.3 – 4.0' }),
  'SO-DHEASULPHA': num('µg/dL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: 80 – 560 · Female: 35 – 430' }),
  'SO-17OHPROGES': num('ng/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: 0.3 – 2.0 · Female follicular: 0.2 – 1.0 · Luteal: 0.5 – 3.5' }),
  'SO-ANTIMULLER': num('ng/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Female, reproductive age: 1.0 – 4.0 · Low ovarian reserve: < 1.0' }),
  'SO-CORTISOLMO': num('µg/dL', 6.2, 19.4, { discipline: BIO, method: 'CLIA',
    sample: 'Serum, 8 a.m.', text: '8 a.m.: 6.2 – 19.4 · 4 p.m.: 2.3 – 11.9' }),
  'SO-SERUMCORTI': num('µg/dL', 6.2, 19.4, { discipline: BIO, method: 'CLIA',
    sample: 'Serum, 8 a.m.', text: '8 a.m.: 6.2 – 19.4 · 4 p.m.: 2.3 – 11.9' }),
  'SO-GROWTHHORM': num('ng/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Male: < 1.0 · Female: < 8.0 (random, fasting)' }),
  'SO-INSULIN': num('µIU/mL', 2.6, 24.9, { discipline: BIO, method: 'CLIA',
    sample: 'Serum, fasting' }),
  'SO-CPEPTIDE': num('ng/mL', 1.1, 4.4, { discipline: BIO, method: 'CLIA',
    sample: 'Serum, fasting' }),
  'SO-FOLICACID': num('ng/mL', 3.0, 17.0, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),
  'SO-GTT': desc('Reported at each time point against the pregnancy or diagnostic criteria', {
    discipline: BIO, method: 'Hexokinase', sample: 'Fluoride plasma' }),
  'SO-OGCT': num('mg/dL', null, 140, { discipline: BIO, method: 'Hexokinase',
    sample: 'Fluoride plasma',
    text: 'Normal: < 140 at 1 hour after 50 g glucose · Proceed to OGTT if ≥ 140' }),
  'SO-IRONPROFIL': desc('Reported parameter by parameter', { discipline: BIO,
    method: 'Colorimetric', sample: 'Serum' }),
  'SO-IRONTIBCRA': num('%', 20, 50, { discipline: BIO, method: 'Calculated', sample: 'Serum' }),
  'SO-BETA2MICRO': num('mg/L', 0.8, 2.2, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),

  // --------------------------------------------------------- tumour markers
  'SO-ALPHAFETOP': num('ng/mL', null, 10, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    highNote: 'Raised in hepatocellular carcinoma and germ-cell tumours, and physiologically '
      + 'in pregnancy. Not a screening test on its own.' }),
  'SO-CEACARCINO': num('ng/mL', null, 5, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Non-smoker: < 3.8 · Smoker: < 5.5' }),
  'SO-CA125': num('U/mL', null, 35, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    highNote: 'Raised in ovarian malignancy, and also in endometriosis, fibroids, pregnancy '
      + 'and any peritoneal inflammation.' }),
  'SO-CA153': num('U/mL', null, 31.3, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),
  'SO-CA199': num('U/mL', null, 37, { discipline: BIO, method: 'CLIA', sample: 'Serum' }),
  'SO-FREEPSA': num('ng/mL', null, null, { discipline: BIO, method: 'CLIA', sample: 'Serum',
    text: 'Reported with total PSA as the free:total ratio · Ratio > 25% favours benign disease' }),
  'SO-IL6': num('pg/mL', null, 7, { discipline: SERO, method: 'CLIA', sample: 'Serum' }),
  'SO-IGE': num('IU/mL', null, 100, { discipline: SERO, method: 'CLIA', sample: 'Serum' }),
  'SO-IMMUNOGLOB': num('IU/mL', null, 100, { discipline: SERO, method: 'CLIA',
    sample: 'Serum' }),
  'SO-IGG': num('mg/dL', 700, 1600, { discipline: SERO, method: 'Immunoturbidimetry',
    sample: 'Serum' }),
  'SO-IGM': num('mg/dL', 40, 230, { discipline: SERO, method: 'Immunoturbidimetry',
    sample: 'Serum' }),
  'SO-C3LEVEL': num('mg/dL', 90, 180, { discipline: SERO, method: 'Radial immunodiffusion',
    sample: 'Serum' }),
  'SO-C4': num('mg/dL', 10, 40, { discipline: SERO, method: 'Immunoturbidimetry',
    sample: 'Serum' }),

  // ------------------------------------------------------ serology, qualitative
  'SO-ASOTITRE': num('IU/mL', null, 200, { discipline: SERO, method: 'Immunoturbidimetry',
    sample: 'Serum', text: 'Adult: up to 200 · Child: up to 150' }),
  'SO-RAFACTOR': num('IU/mL', null, 14, { discipline: SERO, method: 'Immunoturbidimetry',
    sample: 'Serum' }),
  'SO-ANTICCP': num('U/mL', null, 17, { discipline: SERO, method: 'CLIA', sample: 'Serum' }),
  'SO-ANAELISA': txt('Negative', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-ANAIF': txt('Negative — a positive is reported with the pattern and titre', {
    discipline: SERO, method: 'Indirect immunofluorescence', sample: 'Serum' }),
  'SO-ANABLOT': desc('Reported antigen by antigen', { discipline: SERO,
    method: 'Line immunoassay', sample: 'Serum' }),
  'SO-ENAPROFILE': desc('Reported antigen by antigen', { discipline: SERO,
    method: 'Line immunoassay', sample: 'Serum' }),
  'SO-ANCAELISA': txt('Negative', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-CANCA': txt('Negative', { discipline: SERO, method: 'Indirect immunofluorescence',
    sample: 'Serum' }),
  'SO-PANCA': txt('Negative', { discipline: SERO, method: 'Indirect immunofluorescence',
    sample: 'Serum' }),
  'SO-ANTICARDIO': txt('Negative', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-CARDIOLIPI': txt('Negative', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-ANTIPHOSPH': txt('Negative', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-BETA2GLYCO': txt('Negative', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-HLAB27': txt('Negative', { discipline: MOL, method: 'PCR', sample: 'EDTA blood' }),
  'SO-ALLERGITES': desc('Reported allergen by allergen', { discipline: SERO,
    method: 'Immunoblot', sample: 'Serum' }),
  'SO-CANTIBODY': txt('Negative', { discipline: SERO, method: 'Column agglutination',
    sample: 'Serum' }),

  'SO-DENGUENS1A': txt('Negative', { discipline: SERO, method: 'Rapid immunochromatography',
    sample: 'Serum' }),
  'SO-DENGUEANTI': txt('Negative', { discipline: SERO, method: 'Rapid immunochromatography',
    sample: 'Serum' }),
  'SO-DENGUEAN2': txt('Negative', { discipline: SERO, method: 'Rapid immunochromatography',
    sample: 'Serum' }),
  'SO-DENGUELISA': txt('Negative', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-LEPTOSPIRA': txt('Negative', { discipline: SERO, method: 'Rapid immunochromatography',
    sample: 'Serum' }),
  'SO-SCRUBTYPHU': txt('Negative', { discipline: SERO, method: 'Rapid immunochromatography',
    sample: 'Serum' }),
  'SO-TRIPLEHRAP': txt('Negative for all three', { discipline: SERO,
    method: 'Rapid immunochromatography', sample: 'Serum' }),
  'SO-TORCHPANEL': desc('Reported organism by organism', { discipline: SERO, method: 'ELISA',
    sample: 'Serum' }),
  'SO-TORCHPAN2': desc('Reported organism by organism', { discipline: SERO, method: 'ELISA',
    sample: 'Serum' }),
  'SO-HSVIIIIGMI': desc('Reported for each of IgM and IgG', { discipline: SERO,
    method: 'ELISA', sample: 'Serum' }),
  'SO-HIVELISA': txt('Non-reactive', { discipline: SERO, method: 'ELISA, fourth generation',
    sample: 'Serum',
    interpretation: 'A reactive screen is not a diagnosis. It is confirmed on a second sample '
      + 'by a different assay, and the result is given to the patient by a counsellor.' }),
  'SO-WESTERNBLO': desc('Reported as the bands present, with the interpretation', {
    discipline: SERO, method: 'Western blot', sample: 'Serum' }),
  'SO-HCVELISA': txt('Non-reactive', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-HBEAG': txt('Non-reactive', { discipline: SERO, method: 'CLIA', sample: 'Serum' }),
  'SO-HAVIGG': txt('Non-reactive', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-HEVIGG': txt('Non-reactive', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-HEVIGM': txt('Non-reactive', { discipline: SERO, method: 'ELISA', sample: 'Serum' }),
  'SO-TPHA': txt('Non-reactive', { discipline: SERO, method: 'Particle agglutination',
    sample: 'Serum' }),
  'SO-STS': txt('Non-reactive', { discipline: SERO, method: 'RPR', sample: 'Serum' }),
  'SO-TBGOLD': txt('Negative', { discipline: SERO, method: 'Interferon-gamma release assay',
    sample: 'Lithium heparin blood' }),
  'SO-DOUBLEMARK': desc('Reported as risk, with the MoM values', { discipline: SERO,
    method: 'CLIA with risk software', sample: 'Serum, 11 – 13 weeks' }),
  'SO-QUARDRUPLE': desc('Reported as risk, with the MoM values', { discipline: SERO,
    method: 'CLIA with risk software', sample: 'Serum, 15 – 20 weeks' }),

  // ------------------------------------------------------------- microbiology
  'SO-BLOODCULTU': desc('No growth after 5 days of incubation', { discipline: MICRO,
    method: 'Automated culture', sample: 'Blood culture bottle' }),
  'SO-BLOODCUL2': desc('No growth after 5 days of incubation', { discipline: MICRO,
    method: 'Conventional culture', sample: 'Blood culture bottle' }),
  'SO-FUNGALCULT': desc('No fungal growth after 4 weeks', { discipline: MICRO,
    method: "Sabouraud's culture", sample: 'As collected' }),
  'SO-TBCULTURE': desc('No growth of mycobacteria after 6 weeks', { discipline: MICRO,
    method: 'MGIT liquid culture', sample: 'As collected' }),
  'SO-STOOLCS': desc('No enteric pathogen isolated', { discipline: MICRO,
    method: 'Culture and sensitivity', sample: 'Stool' }),
  'SO-SWABPUSCS': desc('No growth after 48 hours', { discipline: MICRO,
    method: 'Culture and sensitivity', sample: 'Swab or pus' }),
  'SO-THEATRESWA': desc('No growth after 48 hours', { discipline: MICRO,
    method: 'Culture', sample: 'Environmental swab' }),
  'SO-ROWATERCS': desc('Within the limits for purified water', { discipline: MICRO,
    method: 'Membrane filtration', sample: 'Water' }),
  'SO-GRAMSTAIN': desc('Reported as the organisms and cells seen', { discipline: MICRO,
    method: 'Gram stain, light microscopy', sample: 'As collected' }),
  'SO-AFBSTAIN': desc('No acid-fast bacilli seen', { discipline: MICRO,
    method: 'Ziehl-Neelsen stain', sample: 'As collected' }),
  'SO-ADAMTB': num('U/L', null, 30, { discipline: BIO, method: 'Colorimetric',
    sample: 'Body fluid',
    text: 'Pleural fluid: > 40 supports tuberculosis · Ascitic: > 39 · CSF: > 10' }),
  'SO-OVACYST': desc('No ova or cysts seen', { discipline: MICRO,
    method: 'Saline and iodine mount', sample: 'Stool' }),

  // --------------------------------------------------------- molecular biology
  'SO-TBPCR': txt('Not detected', { discipline: MOL, method: 'Real-time PCR',
    sample: 'As collected' }),
  'SO-HCVQUALITA': txt('Not detected', { discipline: MOL, method: 'Real-time PCR',
    sample: 'EDTA plasma' }),
  'SO-HCVQUANTIT': num('IU/mL', null, null, { discipline: MOL, method: 'Real-time PCR',
    sample: 'EDTA plasma', text: 'Below the limit of detection when not detected' }),
  'SO-HBVDNAPCRQ': num('IU/mL', null, null, { discipline: MOL, method: 'Real-time PCR',
    sample: 'EDTA plasma', text: 'Below the limit of detection when not detected' }),

  // --------------------------------------------- histopathology and cytology
  'SO-PAPSMEARSL': desc('Reported to the Bethesda system', { discipline: HISTO,
    method: 'Pap stain, light microscopy', sample: 'Cervical smear' }),
  'SO-LIPOMASPEC': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Excised specimen' }),
  'SO-TRUCUTBIOP': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Core biopsy' }),
  'SO-OGDSCOPYBI': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Endoscopic biopsy' }),
  'SO-SMALLWIDEL': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Excised specimen' }),
  'SO-ONCOLOGYSP': desc('Reported with the tumour type, grade and margins', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Resection specimen' }),
  'SO-MRMWITHAXI': desc('Reported with the tumour type, grade, margins and node status', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Mastectomy specimen' }),
  'SO-ORCHIDECTO': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Orchidectomy specimen' }),
  'SO-OVARIANCYS': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Cystectomy specimen' }),
  'SO-UTERUSCERV': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Hysterectomy specimen' }),
  'SO-UTERUSCE2': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Hysterectomy specimen' }),
  'SO-TOTALTHYRO': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Thyroidectomy specimen' }),
  'SO-RESECTIONA': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Resection specimen' }),
  'SO-APPENDIXBI': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Appendicectomy specimen' }),
  'SO-BIOPSY': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Biopsy' }),
  'SO-CERVIXBIOP': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Cervical biopsy' }),
  'SO-CIRCUMCISI': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Excised specimen' }),
  'SO-COLONBIOPS': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Endoscopic biopsy' }),
  'SO-DERMOIDCYS': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Cystectomy specimen' }),
  'SO-ENDOMETRIU': desc('Reported with the phase of the endometrium and any pathology', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Endometrial curettings' }),
  'SO-ENDOMETR2': desc('Reported with the phase of the endometrium and any pathology', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Endometrial curettings' }),
  'SO-FALLOPIANT': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Excised specimen' }),
  'SO-GALLBLADDE': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Cholecystectomy specimen' }),
  'SO-HEMITHYROI': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Thyroid lobectomy specimen' }),
  'SO-INCISIONAL': desc('Reported as the gross and microscopic findings, with a diagnosis', {
    discipline: HISTO, method: 'Paraffin section, H&E', sample: 'Skin biopsy' }),
  'SO-FNAC': desc('Reported as the cytological findings, with an opinion', {
    discipline: HISTO, method: 'Fine needle aspiration, Pap and Giemsa stain',
    sample: 'Aspirate' }),
  'SO-FNACSLIDES': desc('Reported as the cytological findings, with an opinion', {
    discipline: HISTO, method: 'Slide review, Pap and Giemsa stain', sample: 'Prepared slides' }),
  'SO-CYTOLOGY': desc('Reported as the cytological findings, with an opinion', {
    discipline: HISTO, method: 'Pap stain, light microscopy', sample: 'As collected' }),
  'SO-FLUIDCYTOL': desc('Reported as the cell count, type and any malignant cells', {
    discipline: HISTO, method: 'Cytospin, Pap and Giemsa stain', sample: 'Body fluid' }),
  'SO-BODYFLUIDC': desc('No growth after 48 hours', { discipline: MICRO,
    method: 'Culture and sensitivity', sample: 'Body fluid' }),
  'SO-ACETONE': txt('Negative', { discipline: PATH, method: 'Nitroprusside',
    sample: 'Urine or serum' }),
  'SO-BENCEJONES': txt('Negative', { discipline: PATH, method: 'Heat and acetic acid',
    sample: 'Urine' }),
  'SO-GCT': num('mg/dL', null, 140, { discipline: BIO, method: 'Hexokinase',
    sample: 'Fluoride plasma',
    text: 'Normal: < 140 at 1 hour after 50 g glucose · Proceed to OGTT if ≥ 140' }),
};

/**
 * Put it on the catalogue.
 *
 * Runs on every boot and never overwrites the clinic. A unit, an interval
 * or a note the laboratory has set itself is the laboratory's — it is the
 * pathologist who authorises what this clinic reports, and an update that
 * quietly moved an interval back to the shipped figure would be the worst
 * bug this system could have. So each field is filled only where it is
 * still empty.
 *
 * What it does set unconditionally is the kind of result a test gives,
 * because that is a fact about the test rather than a decision about it: a
 * culture does not become numeric because somebody typed a number once.
 */
function sync(db, { quiet = false } = {}) {
  const out = { units: 0, ranges: 0, kinds: 0, methods: 0, disciplines: 0 };

  /*
   * Imaging and ECG first, by category rather than one by one: a scan is a
   * narrative in every case, and the rate card was showing "not set"
   * against a hundred and seventy of them as though somebody had forgotten
   * to fill in a number that does not exist.
   */
  out.kinds += db.prepare(
    `UPDATE lab_tests SET result_kind = 'descriptive',
            discipline = COALESCE(discipline, CASE WHEN category = 'cardiology'
              THEN 'Cardiology' ELSE 'Radiology' END)
      WHERE category IN ('radiology', 'cardiology') AND result_kind != 'descriptive'`).run().changes;

  const byCode = db.prepare('SELECT * FROM lab_tests WHERE code = ?');
  const write = db.transaction(() => {
    for (const [code, spec] of Object.entries(INTERVALS)) {
      const row = byCode.get(code);
      if (!row) continue;

      const sets = [];
      const args = [];
      const fill = (column, value) => {
        if (value === undefined || value === null || value === '') return false;
        sets.push(`${column} = ?`);
        args.push(value);
        return true;
      };

      // Only where the clinic has not said otherwise.
      if (!row.unit && fill('unit', spec.unit)) out.units += 1;
      if (row.ref_low == null && row.ref_high == null && !row.ref_text) {
        const a = fill('ref_low', spec.low);
        const b = fill('ref_high', spec.high);
        const c = fill('ref_text', spec.text);
        if (a || b || c) out.ranges += 1;
      }
      if (!row.method && fill('method', spec.method)) out.methods += 1;
      if (!row.sample_type) fill('sample_type', spec.sample);
      if (!row.discipline && fill('discipline', spec.discipline)) out.disciplines += 1;
      if (!row.interpretation) fill('interpretation', spec.interpretation);
      if (!row.low_note) fill('low_note', spec.lowNote);
      if (!row.high_note) fill('high_note', spec.highNote);

      // The kind of result is a fact about the test, not a preference.
      if (spec.kind && spec.kind !== row.result_kind) {
        sets.push('result_kind = ?');
        args.push(spec.kind);
        out.kinds += 1;
      }
      if (!sets.length) continue;
      db.prepare(`UPDATE lab_tests SET ${sets.join(', ')} WHERE id = ?`).run(...args, row.id);
    }

    /*
     * And everything the table above does not name, worked out from what
     * the catalogue already says about it.
     *
     * This is where the rest of the "not set" noise came from. A health
     * package, a liver function test and an HIV screen were all filed as
     * numeric with no interval, so the rate card asked the clinic to put a
     * lower and upper limit on a package of fourteen tests. The rules
     * below are the same three a person would apply reading the list:
     *
     *   - something with tests inside it reports through them;
     *   - a reference that reads "Negative" or "No growth" is an answer,
     *     not a number;
     *   - anything with a unit or a bound is a number.
     */
    const QUALITATIVE =
      /^(negative|positive|non-?reactive|reactive|not detected|detected|no growth|absent|present|nil|abo)\b/i;
    for (const t of db.prepare(
      `SELECT id, code, unit, ref_low, ref_high, ref_text, result_kind FROM lab_tests`).all()) {
      if (INTERVALS[t.code]) continue;        // already said, above
      const holds = db.prepare(
        `SELECT 1 FROM lab_tests WHERE component_of = ?
          UNION SELECT 1 FROM lab_package_items WHERE package_code = ?`).get(t.code, t.code);
      /*
       * Holding other tests does not stop a test being measured itself.
       * An HbA1c carries a percentage and an estimated average glucose
       * hangs off it; calling it descriptive because it has something
       * underneath would drop the figure the whole test is for.
       */
      const measured = Boolean(t.unit) || t.ref_low != null || t.ref_high != null;
      const kind = QUALITATIVE.test(String(t.ref_text || '').trim()) ? 'qualitative'
        : (measured ? 'numeric' : (holds ? 'descriptive'
          : 'descriptive'));
      if (kind !== t.result_kind) {
        db.prepare('UPDATE lab_tests SET result_kind = ? WHERE id = ?').run(kind, t.id);
        out.kinds += 1;
      }
    }

    /*
     * A discipline for everything the table above did not name.
     *
     * A report is read section by section, so every line needs a heading
     * to sit under. The bill group gets most of it right — the urine and
     * stool work is clinical pathology, the biopsies are histopathology —
     * and what is left is the blood, where the haematology and the
     * serology have to be picked out of the biochemistry by name.
     */
    const BY_GROUP = {
      'Urine & stool': 'Clinical Pathology',
      'Histopathology & cytology': 'Histopathology & Cytology',
      'X-ray': 'Radiology',
      'Ultrasound & Doppler': 'Radiology',
      'ECG & heart': 'Cardiology',
      'Health packages': 'Clinical Biochemistry',
    };
    const HAEMATOLOGY = new RegExp([
      'h[ae]moglobin', 'h[ae]matocrit', '\\bhb\\b', '\\bcbc\\b', 'complete blood',
      'blood count', '\\besr\\b', 'platelet', 'leu[ck]ocyte', 'lymphocyte', 'neutrophil',
      'eosinophil', 'basophil', 'monocyte', '\\brbc\\b', '\\bwbc\\b', '\\bmcv\\b',
      '\\bmch\\b', '\\bmchc\\b', '\\brdw\\b', 'reticulocyte', 'prothrombin',
      '\\binr\\b', '\\baptt\\b', 'clotting', 'bleeding time', 'smear', 'blood group',
      'coombs', 'malaria', '\\bpcv\\b',
    ].join('|'), 'i');
    const SEROLOGY = new RegExp([
      'widal', '\\bvdrl\\b', '\\brpr\\b', '\\bhiv\\b', 'hbsag', '\\bhcv\\b',
      'dengue', 'typhi', 'lepto', 'scrub', 'antibod', 'antigen', '\\bcrp\\b', '\\baso\\b',
      'rheumatoid', 'ra ?- ?factor', 'serolog', 'immunoglobulin', '\\bige\\b',
    ].join('|'), 'i');
    const MICROBIOLOGY = new RegExp([
      'culture', 'sensitivity', 'gram stain', '\\bafb\\b', 'fungal', 'sputum', 'ova ?& ?cyst',
    ].join('|'), 'i');

    for (const t of db.prepare(
      'SELECT id, name, bill_group, category FROM lab_tests WHERE discipline IS NULL').all()) {
      /*
       * A culture is microbiology wherever the sample came from. The
       * bill group files a urine culture under "Urine & stool" because
       * that is where a cashier looks for it, which is a different
       * question from which bench runs it — so the name is read first.
       */
      let d = null;
      if (t.category === 'radiology') d = 'Radiology';
      else if (t.category === 'cardiology') d = 'Cardiology';
      else if (MICROBIOLOGY.test(t.name)) d = 'Microbiology';
      else d = BY_GROUP[t.bill_group];
      if (!d) {
        if (HAEMATOLOGY.test(t.name)) d = 'Haematology';
        else if (SEROLOGY.test(t.name)) d = 'Serology & Immunology';
        else d = 'Clinical Biochemistry';
      }
      db.prepare('UPDATE lab_tests SET discipline = ? WHERE id = ?').run(d, t.id);
      out.disciplines += 1;
    }
  });
  write();

  if (!quiet && (out.units || out.ranges || out.kinds)) {
    console.log(`[intervals] ${out.units} unit(s) and ${out.ranges} reference interval(s) set, `
      + `${out.kinds} test(s) marked by the kind of result they give.`);
  }
  return out;
}

module.exports = { INTERVALS, DISCIPLINES, sync };
