import * as XLSX from 'xlsx';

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
    const parsed = XLSX.SSF?.parse_date_code?.(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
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

export function rowsFromWorksheet(ws) {
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
  if (!Array.isArray(matrix) || matrix.length === 0) return [];

  // Trouver la ligne d'en-tête (première ligne contenant au moins "nom")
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
        const cleaned = String(val).replace(/[^\d.,-]/g, '').replace(',', '.');
        item[field] = cleaned ? Number(cleaned) || '' : '';
      } else {
        item[field] = String(val).trim();
      }
    });
    if (item.nom || item.prenom || item.matricule) {
      out.push(item);
    }
  }
  return out;
}

export async function parseSpreadsheetFile(file) {
  if (!file) throw new Error('Aucun fichier sélectionné');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames?.[0];
  if (!sheetName) throw new Error('Le fichier ne contient aucune feuille exploitable');
  const ws = wb.Sheets[sheetName];
  const rows = rowsFromWorksheet(ws);
  return { sheetName, rows };
}

export function parseSpreadsheetText(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return { sheetName: 'Texte', rows: [] };
  const wb = XLSX.read(txt, { type: 'string' });
  const sheetName = wb.SheetNames?.[0] || 'Sheet1';
  const ws = wb.Sheets[sheetName];
  return { sheetName, rows: rowsFromWorksheet(ws) };
}

export function downloadEmployeeTemplateXlsx(companyName = 'Entreprise', defaults = {}) {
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

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(16, h.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Employes');

  const helpRows = [
    ['Colonne', 'Obligatoire ?', 'Précisions'],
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
  ];
  const wsHelp = XLSX.utils.aoa_to_sheet(helpRows);
  wsHelp['!cols'] = [{ wch: 22 }, { wch: 16 }, { wch: 62 }];
  XLSX.utils.book_append_sheet(wb, wsHelp, 'Aide_Import');

  const safeName = String(companyName || 'employes')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .toLowerCase();

  XLSX.writeFile(wb, `modele_employes_${safeName || 'import'}.xlsx`);
}
