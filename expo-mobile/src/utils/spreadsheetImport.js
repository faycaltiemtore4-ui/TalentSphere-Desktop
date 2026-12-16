import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  base64ToBytes,
  buildXlsxBase64,
  excelSerialToIsoDate,
  parseDelimitedText,
  parseXlsxBase64,
} from './xlsxPure';

export const MAX_IMPORT_ROWS = 500;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function parseSalaryValue(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : '';
  let s = String(val ?? '').trim().replace(/[\s\u00A0\u202F]/g, '').replace(/[^\d.,-]/g, '');
  if (!s) return '';
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = s.split(',');
    s = parts.length === 2 && parts[1].length <= 2 ? `${parts[0]}.${parts[1]}` : s.replace(/,/g, '');
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length >= 1)) {
      s = s.replace(/\./g, '');
    }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : '';
}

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
  mode_remuneration: ['mode_remuneration', 'remuneration', 'mode_paie', 'mode'],
  salaire_base: ['salaire_base', 'salaire', 'montant', 'taux', 'tarif'],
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
    const iso = excelSerialToIsoDate(val);
    if (iso) return iso;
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
  if (n.includes('mois') || n === 'mensuel') return 'mensuel';
  if (n.includes('sem') || n.includes('hebdo')) return 'hebdomadaire';
  if (n.includes('heur') || n === 'horaire') return 'horaire';
  if (n.includes('tach') || n.includes('piece')) return 'tache';
  return '';
}

function normalizeContrat(raw) {
  const n = normalizeHeader(raw);
  if (!n) return '';
  if (n === 'cdi') return 'CDI';
  if (n === 'cdd') return 'CDD';
  if (n.includes('stage')) return 'Stage';
  if (n.includes('interim')) return 'Intérim';
  if (n.includes('presta') || n.includes('freelance')) return 'Prestataire';
  return String(raw).trim();
}

export function rowsFromMatrix(matrix) {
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
      const val = row[cIdx];
      if (val === null || val === undefined) return;
      if (field === 'date_embauche') {
        item[field] = normalizeExcelDate(val);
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
      if (out.length >= MAX_IMPORT_ROWS) break;
    }
  }
  return out;
}

export async function pickAndParseSpreadsheet() {
  const res = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'text/comma-separated-values',
      'application/csv',
    ],
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  try {
    if (asset.size && asset.size > MAX_IMPORT_BYTES) {
      throw new Error('Fichier trop volumineux (max 5 Mo)');
    }
    const b64 = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (b64.length > Math.ceil(MAX_IMPORT_BYTES * 1.4)) {
      throw new Error('Fichier trop volumineux (max 5 Mo)');
    }
    const lowerName = String(asset.name || '').toLowerCase();
    let sheetName = 'Sheet1';
    let matrix = [];
    if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt')) {
      const bytes = base64ToBytes(b64);
      const txt =
        typeof TextDecoder !== 'undefined'
          ? new TextDecoder('utf-8').decode(bytes)
          : String.fromCharCode(...bytes);
      matrix = parseDelimitedText(txt);
      sheetName = 'CSV';
    } else {
      const wb = parseXlsxBase64(b64);
      sheetName = wb.sheetNames?.[0];
      if (!sheetName) throw new Error('Le fichier ne contient aucune feuille exploitable');
      matrix = wb.sheets[sheetName] || [];
    }
    return {
      fileName: asset.name || 'import',
      sheetName,
      rows: rowsFromMatrix(matrix),
    };
  } finally {
    if (asset?.uri) {
      FileSystem.deleteAsync(asset.uri, { idempotent: true }).catch(() => {});
    }
  }
}

export function parseSpreadsheetText(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return { sheetName: 'Texte', rows: [] };
  const matrix = parseDelimitedText(txt);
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
  const rows = [
    headers,
    [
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
    ],
    [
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
    ],
  ];

  const b64 = buildXlsxBase64([{ name: 'Employes', rows }]);

  const safeName = String(companyName || 'employes')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .toLowerCase();
  const fileName = `modele_employes_${safeName || 'import'}.xlsx`;
  const uri = `${FileSystem.cacheDirectory}${fileName}`;
  try {
    await FileSystem.writeAsStringAsync(uri, b64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: fileName,
      });
    }
  } finally {
    FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}
