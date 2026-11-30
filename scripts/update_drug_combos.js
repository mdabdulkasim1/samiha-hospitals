'use strict';
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

function parseEnv(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const res = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      let k = trimmed.slice(0, idx).trim();
      let v = trimmed.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      res[k] = v;
    }
  }
  return res;
}

const SHEET = [
  // Page 1
  { no: 1, pName: "ABMOX CV 625 TAB", combo: "AMOXICILLIN + CLAVULANATE", targets: ["ABMOX-CV 625"] },
  { no: 2, pName: "ACEDAY DM TAB", combo: "ACEBROPHYLLINE DESLORATADINE + MONTELUKAST", targets: ["ACEDAY DM TAB"] },
  { no: 3, pName: "ADN MR TAB", combo: "ACECLOFENAC + PARA + CHLORZOXAZONE", targets: ["ADN-MR"] },
  { no: 4, pName: "AF KIT TAB", combo: "TWO OMIDAZOLE + ONE FLUCONAZOLE + ONE AZITHROMYCIN", targets: ["AF KIT TAB"] },
  { no: 5, pName: "AGL CL SYP", combo: "LEVOSALBUTAMOL + AMBROXOL + GUAIPHENESIN", targets: ["AGL CL SYRUP"] },
  { no: 6, pName: "ALFLAZ 6 SYP", combo: "DEFLAZACORT", targets: ["ALFLAZ 6 SYRUP"] },
  { no: 7, pName: "ALPRAX 0.25 / 0.5 TAB", combo: "ALPRAZOLAM", targets: ["ALPRAX 0.25 TAB", "ALPRAX 0.5 TAB"] },
  { no: 8, pName: "ALREGA NT TAB", combo: "PREGABALIN + NORTRIPTYLINE", targets: ["ALREGA NT TAB"] },
  { no: 9, pName: "AMBOLEV LM TAB", combo: "MONTELUKAST + LEVOCETRIZINE + AMBROXOL", targets: ["AMBOLEV LM TABS"] },
  { no: 10, pName: "AMERIN LS JUNIOR SYP", combo: "LEVOSALBUTAMOL + AMBROXOL + GUAIPHENESIN", targets: ["AMERIN LS JUNIOR SYRUP"] },
  { no: 11, pName: "AMPIFIX 500 CAPS", combo: "AMOXICILLIN", targets: ["AMPIFIX 500 CAPS"] },
  { no: 12, pName: "ANGOFINE 5MG TAB", combo: "AMLODIPINE", targets: ["ANGOFINE 5MG"] },
  { no: 13, pName: "APEXFER TAB", combo: "IRON + VIT C + VIT B12 + FOLIC ACID + GLYCINE", targets: ["APEXFER TAB"] },
  { no: 14, pName: "ATORVA 10 / 80MG TAB", combo: "ATORVASTATIN", targets: ["ATORVA 10MG", "ATORVA 80MG"] },
  { no: 15, pName: "AZIN 250 / 500 TAB", combo: "AZITHROMYCIN", targets: ["AZIN-250", "AZIN-500"] },
  { no: 16, pName: "AZIPRIL 100 SYP", combo: "AZITHROMYCIN", targets: ["AZIPRIL 100 SYP"] },
  { no: 17, pName: "BELFUN SYP", combo: "IRON + VIT C + VIT B12 + FOLIC ACID", targets: ["BELFUN SYP"] },
  { no: 18, pName: "BETNOVATE GM SKIN CREAM", combo: "BETAMETHASONE + GENTAMICIN + MICONAZOLE", targets: ["BETNOVATE GM SKIN CREAM"] },
  { no: 19, pName: "BETNOVAGE SKIN CREAM", combo: "BETAMETHASONE", targets: ["BETNOVATE SKIN CREAM"] },
  { no: 20, pName: "BILASKA M SYP", combo: "BILASTINE + MONTELUKAST", targets: ["BILASKA M SYP"] },
  { no: 21, pName: "BILASKA M TAB", combo: "BILASTINE + MONTELUKAST", targets: ["BILASKA M TAB"] },
  { no: 22, pName: "BREEMAX 0.5 RESP", combo: "BUDESONIDE RESP", targets: ["BREEMAX 0.5 RESP"] },
  { no: 23, pName: "BROMAG SYP", combo: "TERBUTALINE + BROMHEXINE + GUAIPHENESIN", targets: ["BROMAG SYRUP"] },
  { no: 24, pName: "BURNOLIUM CREAM", combo: "SILVER NITRATE", targets: ["BURNOLIUM CREAM"] },
  { no: 25, pName: "BUSCOVENT TAB", combo: "HYOSCYAMINE", targets: ["BUSCOVENT TAB"] },
  { no: 26, pName: "CALA PRO LOTION", combo: "CALAMINE + LIP PARAFFIN", targets: ["CALA PRO LOTION"] },
  { no: 27, pName: "CALACIZ MZ TAB", combo: "CALCIUM + VIT D3", targets: ["CALACIS MZ TAB"] },
  { no: 28, pName: "CALCILYF SYP", combo: "CALCIUM + VIT D3", targets: ["CALCILYF SUSPENSION"] },
  { no: 29, pName: "CALCIWAVE CORAL 500 TAB", combo: "CALCIUM + VIT K2-7 + VIT D3 + METHYLCOBALAMIN + MAGNESIUM + ZINC", targets: ["CALCIWAVE CORAL 500"] },
  { no: 30, pName: "CALLUM D3 NANO SHOT", combo: "CHOLECALCITEROL 60K + VIT D3", targets: ["CALLUM D3 NANO SHOTS"] },
  { no: 31, pName: "CEFTILOX DS DRY SYP", combo: "CEFIXIME", targets: ["CEFTILOX DS DRY SYP"] },
  { no: 32, pName: "CHYMORIDE FORTE TAB", combo: "TRYPRIN CHYMOTRYPSIN", targets: ["CHYMORIDE FORTE TAB"] },
  { no: 33, pName: "CIPLOX EYE DROPS", combo: "CIPROFLOXACIN", targets: ["CIPLOX EYE DROPS"] },
  { no: 34, pName: "CLOPIVAS 300 TAB", combo: "CLOPIDOGREL", targets: ["CLOPIVAS 300 TAB"] },
  { no: 35, pName: "CLOPYLET TAB", combo: "CLOPIDOGREL", targets: ["CLOPYLET"] },

  // Page 2
  { no: 36, pName: "COMBIFLAM TAB", combo: "IBUPROFEN + PARA", targets: ["COMBIFLAM TAB"] },
  { no: 37, pName: "CORTS 100MG VIAL INJ", combo: "HYDROCORTISONE", targets: ["CORTS 100MG INJ VIAL"] },
  { no: 38, pName: "CUTIFEN 120 TAB", combo: "FEXOFENADINE", targets: ["CUTIFEN 120 TAB"] },
  { no: 39, pName: "CYCLOSET SYP", combo: "", targets: ["CYCLOSET SYRUP"] },
  { no: 40, pName: "CYSTONE TAB", combo: "", targets: ["CYSTONE TAB"] },
  { no: 41, pName: "DERMADEW SOAP", combo: "", targets: ["DERMADEW SOAP"] },
  { no: 42, pName: "DEXORANGE SYP", combo: "IRON + FOLIC ACID + VIT B12", targets: ["DEXORANGE SYP"] },
  { no: 43, pName: "DICOVEL FORTE INJ", combo: "DICYCLO + DICLOFENAC", targets: ["DICOVEL FORTE INJ"] },
  { no: 44, pName: "DIXOMOX CV 225 DRY SYP", combo: "AMOXICILLIN + CLAVULANATE", targets: ["DIXOMOX CV DRY SYP", "DIXOMOX CV FORTE SYP", "DIXOMOX CV 625 TAB"] },
  { no: 45, pName: "DOXOFINE LB 100 TAB", combo: "DOXYCYCLINE + LACTIC ACID", targets: ["DOXOFINE LB 100 TAB"] },
  { no: 46, pName: "DUPANTA 20/40 TAB", combo: "PANTOPRAZOLE", targets: ["DUPANTA 40 TAB"] },
  { no: 47, pName: "DUPANTA 40 INJ", combo: "PANTOPRAZOLE", targets: ["DUPANTA 40 INJ"] },
  { no: 48, pName: "ECOSPRIN 75/ 150/ 325 TAB", combo: "ASPRIN", targets: ["ECOSPRIN 75MG", "ECOSPRIN 150MG", "ECOSPRIN 325MG"] },
  { no: 49, pName: "EFIX O TAB", combo: "CEFIXIME + OFLOXACIN", targets: ["EFIX O"] },
  { no: 50, pName: "E MOL 650 TAB", combo: "PARACETAMOL", targets: ["EMOL 650"] },
  { no: 51, pName: "ESTRO PLUS TAB", combo: "DIENOGEST AND ETHINYLESTRADIOL", targets: ["ESTRO PLUS TAB"] },
  { no: 52, pName: "EVAZEAL 200/ SR TAB", combo: "PROGESTERONE 200 AND PROGESTERONE SUSTAINED RELEASE 200", targets: ["EVAZEAL 200SR TABS"] },
  { no: 53, pName: "EVION 400 TAB", combo: "VIT 400", targets: ["EVION 400 CAPS", "EVION 400MG CAP"] },
  { no: 54, pName: "FAXIN 250/ 500 TAB", combo: "CEFUROXIME", targets: ["FAXIN-250", "FAXIN-500"] },
  { no: 55, pName: "FENAK INJ", combo: "DICLOFENAK", targets: ["FENAK INJ 3ML"] },
  { no: 56, pName: "FEXOPIL 120/ 180 TAB", combo: "FEXOFENADINE", targets: ["FEXOPIL 180 TAB"] },
  { no: 57, pName: "FEXOPIL M TAB", combo: "FEXOFENADINE + MONTELUKAST", targets: ["FEXOPIL-M TAB"] },
  { no: 58, pName: "FINERAFT SYP", combo: "SODIUM ALGINATE + SODIUM BICARBONATE + CALCIUM", targets: ["FINERAFT SYP"] },
  { no: 59, pName: "FIXIP LB 50/ 100 SYP", combo: "CEFIXIME", targets: ["FIXIB 100 LB DRY SYP", "FIXIB 200 LB TAB", "FIXIP-O TAB"] },
  { no: 60, pName: "FOLINZ TAB", combo: "ZINC + FOLIC ACID", targets: ["FOLINZ TABS"] },
  { no: 61, pName: "FOLIWAY PLUS SOFT GEL", combo: "METHYLCOBALAMIN DHA + PYRIDOXINE + FOLIC ACID", targets: ["FOLIWAY PLUS SOFT GEL"] },
  { no: 62, pName: "FROTUSS SYP", combo: "LEVOCLOPERASTINE FENDIZOATE", targets: ["FROTUSS SYP"] },
  { no: 63, pName: "FUROTIN SR TAB", combo: "NITROFURANTOIN SR", targets: ["FUROTIN SR TAB"] },
  { no: 64, pName: "FYLOTARD INJ", combo: "", targets: ["FYLOTARD INJ"] },
  { no: 65, pName: "GPRIDE M1 / M2 TAB", combo: "GLIMEPRIDE + METFORMIN", targets: ["GPRIDE M1 TAB", "GPRIDE M2 TAB"] },
  { no: 66, pName: "HARMONI TAB", combo: "CYPROTERONE + ETHINYLESTRADIOL", targets: ["HARMONI TAB"] },
  { no: 67, pName: "INTRAMOTO TAB", combo: "TRYPRIN CHYMOTRYPSIN", targets: ["INTRAMOTO TABS"] },

  // Page 3
  { no: 68, pName: "JASNAAC SP TAB", combo: "ACECLO + PARA + SERRA", targets: ["JASNAAC SP"] },
  { no: 69, pName: "JASPAN 40 TAB", combo: "PANTOPRAZOLE", targets: ["JASPAN-40"] },
  { no: 70, pName: "JASPAN DSR TAB", combo: "PANTOPRAZOLE + DOMPERIDONE", targets: ["JASPAN-DSR"] },
  { no: 71, pName: "KETOFAST SHAMPOO/ SOAP", combo: "KETOKONAZOLE", targets: ["KETOFAST SHAMPOO"] },
  { no: 72, pName: "LAIZAL 5/ 10 TAB", combo: "LEVOCETIRIZINE", targets: ["LAIZAL 5MG", "LAIZAL M KID TAB"] },
  { no: 73, pName: "LAIZAL SYP", combo: "LEVOCETIRIZINE", targets: ["LAIZAL SYRUP", "LAIZAL DX SYRUP"] },
  { no: 74, pName: "LANSOFIX 15 TAB", combo: "LANSOPRAZOLE", targets: ["LANSOFIX 15 TAB"] },
  { no: 75, pName: "LEVOJAS M TAB", combo: "LEVOCETIRIZINE + MONTELUKAST", targets: ["LEVOJAS-M"] },
  { no: 76, pName: "LIPOMUST GOLD TAB", combo: "IRON + VIT C + VIT B12 + FOLIC ACID + GLYCINE", targets: ["LIPOMUST GOLD TAB"] },
  { no: 77, pName: "LODICAINE GEL", combo: "LIGNOCAINE", targets: ["LODICAINE GEL"] },
  { no: 78, pName: "LONAZEP 0.25/ 0.5 TAB", combo: "CLONAZEPAM", targets: ["LONAZEP 0.25", "LONAZEP 0.5"] },
  { no: 79, pName: "LUZICON CREAM 30G", combo: "LULICONAZOLE", targets: ["LUZICON CREAM"] },
  { no: 80, pName: "MEECO G TAB", combo: "GABAPENTIN + METHYLCOBALAMIN", targets: ["MEECO-G"] },
  { no: 81, pName: "MORBIFIX 100 DT TAB", combo: "CEFIXIME", targets: ["MORBIFIX 100 DT"] },
  { no: 82, pName: "MUCOBAT AB TAB", combo: "ACEBROPHYLLIN + ACETYLCYSTEINE", targets: ["MUCOBAT AB TAB"] },
  { no: 83, pName: "MUPIRUN CREAM 10G", combo: "MUPIROCIN", targets: ["MUPIRUN CREAM"] },
  { no: 84, pName: "NAPRONIC D TAB", combo: "NAPROXEN + DOMPERIDONE", targets: ["NAPRONIC D TAB"] },
  { no: 85, pName: "NAZOHEAL COLD SYP", combo: "PHENYLEPHRINE + CPM", targets: ["NAZOHEAL COLD SYP"] },
  { no: 86, pName: "NEOSPRIN POWDER", combo: "NEOMYCIN + POLYMYXIN B SULFATES + BACITRACIN ZINC OPHTHALMIC", targets: ["NEOSPORIN POWDER"] },
  { no: 87, pName: "NEXITO 10 TAB", combo: "ESCITALOPRAM", targets: ["NEXITO 10MG TAB"] },
  { no: 88, pName: "NEXPRO 40 TAB", combo: "ESOMEPRAZOLE", targets: ["NEXPRO 40 TAB"] },
  { no: 89, pName: "NITOFRESH MOUTH ULCER GEL", combo: "CHOLINE SALICYLATE + LIGNOCAINE", targets: ["NITOFRESH MOUTH ULSER GEL 1S"] },
  { no: 90, pName: "NORESTONE 5/ 10CR TAB", combo: "NORETHISTERONE", targets: ["NORESTON 5 TAB", "NORESTON 10CR"] },
  { no: 91, pName: "NUROTAL LC TAB", combo: "L CARNITINE + METHYCOBALAMIN + FOLIC ACID", targets: ["NUROTAL LC TAB"] },
  { no: 92, pName: "OVACEIVE TAB", combo: "VIT D2 + ASTAXANTHIN + FOLIC ACID + VIT B6 + VIT B12 MELATONIN + CO ENZIME Q10 + N ACETYL L CYSTEINE", targets: ["OVACEIVE TAB"] },
  { no: 93, pName: "P 100 DROPS", combo: "PARACETAMOL", targets: ["P-100 DROPS"] },
  { no: 94, pName: "PETALIFE D TAB", combo: "PANTOPRAZOLE + DOMPERIDONE", targets: ["PETALIFE D TAB"] },
  { no: 95, pName: "PIREXIL INJ", combo: "PIROXICAM", targets: ["PIREXIL INJ"] },
  { no: 96, pName: "PIVOLACT SOLU", combo: "LACTULOS", targets: ["PIVOLACT SOLUTION"] },
  { no: 97, pName: "POVIFIX OINT", combo: "POVIDONE", targets: ["POVIFIX OINT"] },
  { no: 98, pName: "POVIFIX SF OINT", combo: "POVIDONE + SUCRALFATE", targets: ["POVIFIX SF OINT"] },
  { no: 99, pName: "PRIMOTAKE TAB", combo: "OMEGA 3 FATTY ACID + EVENING PRIMROSE OIL + VIT E", targets: ["PRIMOTAKE"] },

  // Page 4
  { no: 100, pName: "PROBILIFE DRY SYP", combo: "PRE PROBIOTIC", targets: ["PROBILIFE DRY SYP"] },
  { no: 101, pName: "PROBILIFE PLUS TAB", combo: "PRE PROBIOTIC", targets: ["PROBILIFE PLUS TAB"] },
  { no: 102, pName: "PROBILIFE ZN SACH", combo: "PRE PROBIOTIC", targets: ["PROBILIFE ZN SACH"] },
  { no: 103, pName: "RABAMIN 20 TAB", combo: "RABEPRAZOLE", targets: ["RABAMIN 20 TAB", "RABINTA 20 TAB"] },
  { no: 104, pName: "RABAMIN DSR TAB", combo: "RABEPRAZOLE + DOMPERIDONE", targets: ["RABAMIN 20 TAB"] },
  { no: 105, pName: "RACELON 100 TAB", combo: "RACECORTIL", targets: ["RACELON 100 CAPS"] },
  { no: 106, pName: "RANINILUM 150 TAB", combo: "RANITIDINE", targets: ["RANILIUM 150 TAB"] },
  { no: 107, pName: "RATICON 100/ 200 TAB", combo: "INTRACONAZOLE", targets: ["RATICON 200 CAPS"] },
  { no: 108, pName: "REGESTRONE TAB", combo: "NORETHISTERONE", targets: ["SYSRON NCR 15"] },
  { no: 109, pName: "ROZUVAS 5 TAB", combo: "ROSUVASTINE", targets: ["ROSUVAS 5MG", "ROSUVAS 10MG"] },
  { no: 110, pName: "RT LITE MSM TAB", combo: "DIACEREIN 50 + GLUCOSAMINE 750 + METHYL SULFONYL", targets: ["RT LITE MSM TABS"] },
  { no: 111, pName: "RYPSIN BRD TAB", combo: "TRYPSIN BROMETAIN + RUTOSIDE TRIHYDRATE + DICLO", targets: ["RYPSIN-BRD"] },
  { no: 112, pName: "SILVEREX IONIC 10G", combo: "SILVER NITRATE", targets: ["SILVEREX IONIC 10GM"] },
  { no: 113, pName: "SPASMOVENT TAB", combo: "DICYCLOMINE + PARA", targets: ["SPASMOVENT TAB"] },
  { no: 114, pName: "STOP TAB", combo: "ACECLO + PARA", targets: ["STOP"] },
  { no: 115, pName: "SUCRADIL O SYP", combo: "SUCRALFATE + OXETACAINE", targets: ["SUCRADIL O SYRUP"] },
  { no: 116, pName: "SUCRAFIL SYP", combo: "SUCRALFATE", targets: ["SUCRAFIL SYP"] },
  { no: 117, pName: "TELMIWAL 20/ 40/ H/ AM TAB", combo: "TELMISARTAN + HYDROCHLOROTHIAZIDE + AMLODIPINE", targets: ["TELMIWAL-H TAB", "TELMIWAL AM TAB", "TELMIDOZ 20 MG"] },
  { no: 118, pName: "THIABOAST INJ", combo: "THIAMINE", targets: ["THIABOAST INJ"] },
  { no: 119, pName: "THROMBOPHOB OINT", combo: "HEPARIN SODIUM + BENZYL NICOTINATE", targets: ["THROMBOPHOB OINT"] },
  { no: 120, pName: "TRAMATAS INJ", combo: "TRAMADOL", targets: ["TRAMATAS INJ 2ML"] },
  { no: 121, pName: "TROPINE INJ 1G", combo: "ATROPINE", targets: ["TROPINE  INJ 1ML"] },
  { no: 122, pName: "TRUQUIL AM SYP", combo: "DEXTROMETHORPHAN + CPM + PHENYLEPHRINE + MENTHOL + AMBROXOL", targets: ["TRUQUIL AM SYP"] },
  { no: 123, pName: "TRYPTOMER 10 TAB", combo: "AMITRIPTYLINE", targets: ["TRYPTOMER 10MG TAB"] },
  { no: 124, pName: "ULTRASET SEMI", combo: "TRAMADOL", targets: ["ULTRACET SEMI"] },
  { no: 125, pName: "URIDOC 200 TAB", combo: "FLAVOXATE", targets: ["URIDOC 200"] },
  { no: 126, pName: "UTIDOZ SYP", combo: "D MANNOSE + CRANBERRY + MAGNESIUM CITRATE", targets: ["UTIDOZ SYRUP"] },
  { no: 127, pName: "V WAHS SOLU", combo: "EXPERT INTIMATE + HYGIENE UNIQUE + PH BALANCE + LACTIC ACID", targets: ["V WASH PLUS 20ML"] },
  { no: 128, pName: "VENTOKAST LC JUNIOUR TAB", combo: "LEVOCETIRIZINE + MONTELUKAST", targets: ["VENTOKAST LC J TAB"] },
  { no: 129, pName: "VERTIBIN 8/ 16 TAB", combo: "BETAHISTINE", targets: ["VERTIBIN 8 MG", "VERTIBIN 16MG"] },
  { no: 130, pName: "VH 3", combo: "CLINDAMYCIN + CLOTRIMAZOLE VAGINAL SUPP.,", targets: ["VH-3"] },
  { no: 131, pName: "VILDAFIX M TAB", combo: "VILDAGLIPTIN 50 + METFORMIN 500", targets: ["VILDAFIX M TAB"] },
  { no: 132, pName: "VISCOWIN IL RESP", combo: "LEVOSALBUTAMOL + IPRATROPIUM BROMIDE RESP", targets: ["VISCOWIN IL RESP"] },

  // Page 5
  { no: 133, pName: "VITWAY OK SYP", combo: "MULTI VIT", targets: ["VITWAY OK SYRUP"] },
  { no: 134, pName: "VITWAY TAB", combo: "MULTI VIT", targets: ["VITWAY TAB"] },
  { no: 135, pName: "VOGLIVENT MG2 TAB", combo: "GLIMEPRIDE + METFORMIN + SUSTAINED RELEASE + VOGLIBOSE", targets: ["VOGLIVENT MG2 TAB"] },
  { no: 136, pName: "VOLZERY SPRAY", combo: "DICLOFENAC", targets: ["VOLZERY SPRAY"] },
  { no: 137, pName: "XYMOR SYP", combo: "FUNGAL DIASTASTE + PEPSIN", targets: ["XYMOR SYRUP (F)"] },
  { no: 138, pName: "ZENTOL TAB", combo: "ALBENDAZOLE", targets: ["ZENTEL TAB"] },
  { no: 139, pName: "ZENTOL SYP", combo: "ALBENDAZOLE", targets: ["ZENTEL SUS"] },
  { no: 140, pName: "ZITHROSET 100/ 200 SR SYP", combo: "AZITHROMYCIN", targets: ["ZITHROSET 200 XL DRY SYP"] },
];

async function ensureComboColumn(conn, dbName) {
  const [cols] = await conn.query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [dbName, 'drugs', 'combo']
  );
  if (cols.length === 0) {
    console.log(`[${dbName}] Adding 'combo' column to drugs table...`);
    await conn.query('ALTER TABLE `drugs` ADD COLUMN `combo` TEXT NULL AFTER `generic_name`');
    console.log(`[${dbName}] Added 'combo' column.`);
  } else {
    console.log(`[${dbName}] 'combo' column already exists.`);
  }
}

async function updateDb(conn, dbName) {
  console.log(`\n========================================`);
  console.log(`Updating Database: ${dbName}`);
  console.log(`========================================`);

  await ensureComboColumn(conn, dbName);

  const [drugs] = await conn.query('SELECT id, code, name, generic_name, combo FROM drugs');
  const drugMap = new Map();
  for (const d of drugs) {
    drugMap.set(d.name.toUpperCase().trim(), d);
  }

  let totalUpdated = 0;
  const updatedIds = new Set();

  for (const entry of SHEET) {
    if (!entry.combo) continue;
    for (const target of entry.targets) {
      const match = drugMap.get(target.toUpperCase().trim());
      if (match) {
        // Update both combo and generic_name
        await conn.query(
          'UPDATE drugs SET combo = ?, generic_name = ? WHERE id = ?',
          [entry.combo, entry.combo, match.id]
        );
        updatedIds.add(match.id);
        totalUpdated++;
      } else {
        console.warn(`[${dbName}] Warning: Target "${target}" not found in drugs table!`);
      }
    }
  }

  console.log(`[${dbName}] Completed updates for ${updatedIds.size} distinct drugs (${totalUpdated} updates executed).`);
}

async function run() {
  const localEnv = parseEnv(path.join(__dirname, '../.env'));
  const prodEnv = parseEnv(path.join(__dirname, '../.env.production'));

  // 1. Local DB
  const localConn = await mysql.createConnection({
    host: localEnv.DB_HOST || 'localhost',
    port: parseInt(localEnv.DB_PORT || '3306'),
    user: localEnv.DB_USER || 'root',
    password: localEnv.DB_PASSWORD || '',
    database: localEnv.DB_NAME || 'samiha-polyclinic',
  });

  // 2. Prod DB
  const prodConn = await mysql.createConnection({
    host: prodEnv.DB_HOST,
    port: parseInt(prodEnv.DB_PORT || '3306'),
    user: prodEnv.DB_USER,
    password: prodEnv.DB_PASSWORD,
    database: prodEnv.DB_NAME,
  });

  try {
    await updateDb(localConn, localEnv.DB_NAME || 'samiha-polyclinic');
    await updateDb(prodConn, prodEnv.DB_NAME);

    // Verify sample from local DB
    console.log('\n--- Verification Sample (Local DB) ---');
    const [sampleLocal] = await localConn.query(
      'SELECT id, name, combo, generic_name FROM drugs WHERE combo IS NOT NULL LIMIT 5'
    );
    console.table(sampleLocal);

    // Verify sample from prod DB
    console.log('\n--- Verification Sample (Prod DB) ---');
    const [sampleProd] = await prodConn.query(
      'SELECT id, name, combo, generic_name FROM drugs WHERE combo IS NOT NULL LIMIT 5'
    );
    console.table(sampleProd);

    // Verify counts
    const [localCount] = await localConn.query('SELECT count(*) as c FROM drugs WHERE combo IS NOT NULL');
    const [prodCount] = await prodConn.query('SELECT count(*) as c FROM drugs WHERE combo IS NOT NULL');
    console.log(`\nLocal DB: ${localCount[0].c} drugs have combo filled.`);
    console.log(`Prod DB: ${prodCount[0].c} drugs have combo filled.`);

  } finally {
    await localConn.end();
    await prodConn.end();
  }
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
