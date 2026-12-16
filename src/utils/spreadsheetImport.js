<<<<<<< HEAD
import { makeXlsx } from './xlsxWriter';
import { readFirstWorksheet } from './xlsxReader';
=======
import ExcelJS from 'exceljs';
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c

function normalizeHeader(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const HEADER_ALIASES = {
  nom: ['nom', 'name', 'last_name', 'lastname', 'nom_famille', 'nom_de_famille'],
  prenom: ['prenom', 'prenoms', 'first_name', 'firstname', 'given_name'],
  poste: ['poste', 'fonction', 'job', 'titre', 'emploi'],
  matricule: ['matricule', 'code', 'code_employe', 'badge', 'id_employe'],
  telephone: ['telephone', 'tel', 'numero', 'numero_telephone', 'phone', 'mobile', 'contact'],
  email: ['email', 'e_mail', 'mail', 'courriel', 'adresse_email'],
  date_embauche: ['date_embauche', 'date_d_embauche', 'embauche', 'hire_date', 'date_entree'],
  type_contrat: ['type_contrat', 'type_de_contrat', 'contrat', 'contract'],
  site: ['site', 'site_nom', 'site_d_affectation', 'lieu', 'agence'],
  departement: ['departement', 'departement_nom', 'dept', 'service', 'direction'],
  horaire: ['horaire', 'horaire_nom', 'planning', 'shift', 'equipe'],
  mode_remuneration: ['mode_remuneration', 'type_remuneration', 'remuneration', 'mode_paie', 'mode'],
<<<<<<< HEAD
  salaire_base: ['salaire_base', 'salaire_de_base', 'salaire', 'montant', 'taux', 'tarif'],
=======
  salaire_base: ['salaire_base', 'salaire', 'montant', 'taux', 'tarif'],
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
};

function mapColumnKey(headerStr) {
  const norm = normalizeHeader(headerStr);
  if (!norm) return null;
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(norm)) return field;
  }
  return null;
}

function normalizeExcelDate(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    const utcDays = Math.floor(val - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const frMatch = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (frMatch) {
    return `${frMatch[3]}-${frMatch[2].padStart(2, '0')}-${frMatch[1].padStart(2, '0')}`;
  }
  return '';
}

function normalizeModeRemun(raw) {
  const n = normalizeHeader(raw);
  if (!n) return '';
  if (n.includes('mois') || n === 'mensuel' || n === 'monthly') return 'mensuel';
  if (n.includes('sem') || n.includes('hebdo') || n === 'weekly') return 'hebdomadaire';
  if (n.includes('heur') || n === 'horaire' || n === 'hourly') return 'horaire';
  if (n.includes('tach') || n.includes('piece') || n === 'task') return 'tache';
  return '';
}

function normalizeContrat(raw) {
  const n = normalizeHeader(raw);
  if (!n) return '';
  if (n === 'cdi') return 'CDI';
  if (n === 'cdd') return 'CDD';
  if (n.includes('stage') || n.includes('intern')) return 'Stage';
  if (n.includes('interim') || n.includes('temp')) return 'Intérim';
  if (n.includes('presta') || n.includes('freelance')) return 'Prestataire';
  return String(raw).trim();
}

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ROWS = 500;

function parseSalaryValue(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : '';
  const raw = String(val ?? '')
    .replace(/[\s\u00A0\u202F']/g, '')
    .replace(/[^\d.,-]/g, '');
  if (!raw) return '';

  const hasComma = raw.includes(',');
  const hasDot = raw.includes('.');
  let normalized = raw;

  if (hasComma && hasDot) {
    if (raw.lastIndexOf(',') > raw.lastIndexOf('.')) {
      normalized = raw.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = raw.replace(/,/g, '');
    }
  } else if (hasComma) {
    if (/^-?\d{1,3}(,\d{3})+$/.test(raw) || (raw.match(/,/g) || []).length > 1) {
      normalized = raw.replace(/,/g, '');
    } else {
      normalized = raw.replace(',', '.');
    }
  } else if (hasDot) {
    if (/^-?\d{1,3}(\.\d{3})+$/.test(raw) || (raw.match(/\./g) || []).length > 1) {
      normalized = raw.replace(/\./g, '');
    }
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : '';
}

function parseDelimitedMatrix(rawText) {
  const txt = String(rawText || '').replace(/^\uFEFF/, '');
  if (!txt.trim()) return [];
  const firstLine = txt.split(/\r?\n/, 1)[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delim =
    tabCount >= semiCount && tabCount >= commaCount && tabCount > 0
      ? '\t'
      : semiCount >= commaCount && semiCount > 0
        ? ';'
        : ',';

  const matrix = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < txt.length; i += 1) {
    const ch = txt[i];
    if (inQuotes) {
      if (ch === '"') {
        if (txt[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (txt[i + 1] === '\n') i += 1;
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }
  return matrix;
}

function extractCellValue(raw) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'object' && !(raw instanceof Date)) {
    if (raw.text !== undefined) return raw.text;
    if (raw.result !== undefined) return raw.result;
    if (Array.isArray(raw.richText)) return raw.richText.map((r) => r.text || '').join('');
  }
  return raw;
}

<<<<<<< HEAD
export function rowsFromMatrix(matrix, excelEpochOffset = 0) {
=======
export function rowsFromMatrix(matrix) {
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  if (!Array.isArray(matrix) || matrix.length === 0) return [];

  let headerIdx = 0;
  for (let i = 0; i < Math.min(matrix.length, 5); i += 1) {
    const mapped = (matrix[i] || []).map(mapColumnKey);
    if (mapped.includes('nom')) {
      headerIdx = i;
      break;
    }
  }

  const rawHeaders = matrix[headerIdx] || [];
  const colFields = rawHeaders.map(mapColumnKey);

  const out = [];
  for (let r = headerIdx + 1; r < matrix.length; r += 1) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.every((c) => String(c ?? '').trim() === '')) continue;
    const item = { _rowNumber: r + 1 };
    colFields.forEach((field, cIdx) => {
      if (!field) return;
      const val = extractCellValue(row[cIdx]);
      if (val === null || val === undefined || val === '') return;
      if (field === 'date_embauche') {
        item[field] = normalizeExcelDate(typeof val === "number" ? val + excelEpochOffset : val);
      } else if (field === 'mode_remuneration') {
        item[field] = normalizeModeRemun(val);
      } else if (field === 'type_contrat') {
        item[field] = normalizeContrat(val);
      } else if (field === 'salaire_base') {
        item[field] = parseSalaryValue(val);
      } else {
        item[field] = String(val).trim();
      }
    });
    if (item.nom || item.prenom || item.matricule) {
      out.push(item);
      if (out.length > MAX_IMPORT_ROWS) {
        throw new Error(`Le fichier dépasse la limite autorisée de ${MAX_IMPORT_ROWS} employés par import.`);
      }
    }
  }
  return out;
}

export async function parseSpreadsheetFile(file) {
  if (!file) throw new Error('Aucun fichier sélectionné');
  if (Number(file.size || 0) > MAX_IMPORT_BYTES) {
    throw new Error('Fichier trop volumineux (limite maximale : 5 Mo).');
  }
  const nameLower = String(file.name || '').toLowerCase();
  if (nameLower.endsWith('.csv') || nameLower.endsWith('.tsv') || nameLower.endsWith('.txt')) {
    const text = await file.text();
    const matrix = parseDelimitedMatrix(text);
    return { sheetName: 'CSV', rows: rowsFromMatrix(matrix) };
  }

  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
<<<<<<< HEAD
  if (!isZip && nameLower.endsWith('.xls')) throw new Error('Enregistrez ce classeur au format .xlsx ou CSV avant de l’importer.');
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  if (!isZip) {
    const text = new TextDecoder('utf-8').decode(bytes);
    const matrix = parseDelimitedMatrix(text);
    return { sheetName: 'Texte', rows: rowsFromMatrix(matrix) };
  }

<<<<<<< HEAD
  const sheet = readFirstWorksheet(bytes);
  return { sheetName: sheet.name, rows: rowsFromMatrix(sheet.matrix, sheet.epochOffset) };
=======
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets?.[0];
  if (!ws) throw new Error('Le fichier ne contient aucune feuille exploitable');

  const matrix = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals = [];
    for (let c = 1; c <= row.cellCount; c += 1) {
      vals.push(extractCellValue(row.getCell(c).value));
    }
    matrix.push(vals);
  });

  return { sheetName: ws.name || 'Feuille1', rows: rowsFromMatrix(matrix) };
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
}

export function parseSpreadsheetText(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return { sheetName: 'Texte', rows: [] };
  if (txt.length > MAX_IMPORT_BYTES) {
    throw new Error('Données collées trop volumineuses (limite maximale : 5 Mo).');
  }
  const matrix = parseDelimitedMatrix(txt);
  return { sheetName: 'Texte', rows: rowsFromMatrix(matrix) };
}

export async function downloadEmployeeTemplateXlsx(companyName = 'Entreprise', defaults = {}) {
  const headers = [
    'Prénom',
    'Nom',
    'Poste',
    'Site',
    'Département',
    'Horaire',
    'Matricule',
    'Téléphone',
    'Email',
    'Date embauche',
    'Type contrat',
    'Mode rémunération',
    'Salaire de base',
  ];
  const sampleSite = defaults.siteNom || '';
  const sampleDept = defaults.deptNom || '';
  const sampleHoraire = defaults.horaireNom || '';

<<<<<<< HEAD
  const employeeRows = [
    [
=======
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TalentSphere';
  const ws = wb.addWorksheet('Employes');
  const hRow = ws.addRow(headers);
  hRow.font = { bold: true };
  ws.addRow([
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
    'Aminata',
    'Ouédraogo',
    'Assistante RH',
    sampleSite,
    sampleDept,
    sampleHoraire,
    '',
    '+226 70 00 00 01',
    'aminata@exemple.com',
    '2025-01-15',
    'CDI',
    'mensuel',
    180000,
<<<<<<< HEAD
],
    [
=======
  ]);
  ws.addRow([
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
    'Moussa',
    'Kaboré',
    'Technicien',
    sampleSite,
    sampleDept,
    sampleHoraire,
    '',
    '+226 70 00 00 02',
    '',
    '',
    'CDD',
    'horaire',
    1500,
<<<<<<< HEAD
],
  ];
  const helpHeaders = ['Colonne', 'Obligatoire ?', 'Précisions'];
=======
  ]);
  ws.columns = headers.map((h) => ({ width: Math.max(16, h.length + 4) }));

  const wsHelp = wb.addWorksheet('Aide_Import');
  const helpHeader = wsHelp.addRow(['Colonne', 'Obligatoire ?', 'Précisions']);
  helpHeader.font = { bold: true };
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const helpRows = [
    ['Nom', 'Oui', 'Nom de famille de l’employé'],
    ['Prénom', 'Recommandé', 'Prénom(s)'],
    ['Poste', 'Facultatif', 'Fonction ou intitulé de poste'],
    ['Site / Département', 'Facultatif', 'Doit correspondre au nom d’un site ou département existant'],
    ['Horaire', 'Recommandé', 'Nom exact de l’horaire, sinon celui du département/site ou par défaut sera utilisé'],
    ['Matricule', 'Facultatif', 'Généré automatiquement selon le nom de l’entreprise si vide'],
    ['Téléphone / Email', 'Facultatif', 'Coordonnées de contact'],
    ['Date embauche', 'Facultatif', 'Format AAAA-MM-JJ ou JJ/MM/AAAA'],
    ['Type contrat', 'Facultatif', 'CDI, CDD, Stage, Intérim, Prestataire'],
    ['Mode rémunération', 'Facultatif', 'mensuel, hebdomadaire, horaire ou tache'],
    ['Salaire de base', 'Facultatif', 'Montant numérique (sans texte)'],
<<<<<<< HEAD
];
  const makeSheet = (name, head, rows) => ({ name, headers: head, rows: [
    { values: head, bold: true }, ...rows.map((values) => ({ values, bold: false })),
  ] });
=======
  ];
  helpRows.forEach((r) => wsHelp.addRow(r));
  wsHelp.columns = [{ width: 22 }, { width: 16 }, { width: 62 }];
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c

  const safeName = String(companyName || 'employes')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .toLowerCase();

<<<<<<< HEAD
  const buf = makeXlsx([makeSheet("Employes",headers,employeeRows),makeSheet("Aide_Import",helpHeaders,helpRows)]);
=======
  const buf = await wb.xlsx.writeBuffer();
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `modele_employes_${safeName || 'import'}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
