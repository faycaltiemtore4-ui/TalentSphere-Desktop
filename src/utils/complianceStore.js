import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import client from '../services/http/client';
import { escapeHtml, printHtmlDocument } from './exportReports';

const EMP_CONSENT_KEY = 'talentsphere_emp_consent_v1';
const INSTALL_PV_KEY = 'talentsphere_install_pv_v1';

export const CLAUSES_VERSION = '2026-12-v1';
export const CHECKLIST_VERSION = '2026-12-v1';

function safeImageDataUrl(raw) {
  const s = String(raw || '').trim();
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) {
    return s;
  }
  return '';
}

export const EMPLOYEE_CONSENT_CLAUSES = [
  {
    id: 'presences',
    title: 'Suivi du temps de présence',
    body: "J'accepte l'enregistrement de mes heures d'entrée, de sortie, retards et justifications dans le système de gestion des présences de mon entreprise.",
  },
  {
    id: 'geolocalisation_qr',
    title: 'Vérification de présence sur site (GPS lors du scan QR)',
    body: "Lorsque j'effectue un pointage par QR Code sur mon téléphone, ma position GPS est vérifiée uniquement à l'instant du scan pour confirmer que je suis bien sur le site autorisé (aucun suivi continu en arrière-plan).",
  },
  {
    id: 'device_biometrie',
    title: "Liaison sécurisée de l'appareil / identifiants de pointage",
    body: "J'autorise l'association de l'identifiant technique unique de mon téléphone (enrôlement QR), et le cas échéant de mon badge RFID ou gabarit d'empreinte sécurisé, afin d'empêcher tout pointage frauduleux par un tiers.",
  },
  {
    id: 'confidentialite',
    title: 'Confidentialité & droits',
    body: "Ces données sont exclusivement utilisées pour la gestion administrative des présences et de la paie au sein de mon entreprise. Je peux demander des informations ou la mise à jour de mon dossier auprès de la direction RH.",
  },
];

export const INSTALLATION_CHECKLIST_ITEMS = [
  {
    id: 'materiel_installe',
    label: "L'équipement (pointeuse biométrique, lecteur RFID et/ou affichage QR) a été installé conformément aux attentes",
    required: true,
  },
  {
    id: 'fonctionne_devant_client',
    label: "L'appareil s'allume, communique en ligne et fonctionne normalement devant moi",
    required: true,
  },
  {
    id: 'test_pointage_reussi',
    label: 'Des tests de pointage en direct (empreinte, badge RFID et/ou scan QR avec GPS) ont réussi devant moi',
    required: true,
  },
  {
    id: 'parametrage_site_horaires',
    label: "Les sites, départements, horaires et premiers employés de l'entreprise ont été configurés et vérifiés",
    required: false,
  },
  {
    id: 'formation_admin_rh',
    label: "Le gérant / responsable RH a été formé à l'utilisation complète (employés, présences, exports, retards)",
    required: true,
  },
  {
    id: 'formation_equipe',
    label: 'Les employés présents ont reçu les explications pour pointer et utiliser la plateforme',
    required: false,
  },
  {
    id: 'consignes_support',
    label: 'Les bonnes pratiques réseau, entretien du matériel et contacts de support ont été transmis',
    required: false,
  },
];

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const arr = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    arr[i] = encoded.charCodeAt(i);
  }
  return arr;
}

function sha256HexSync(str) {
  const bytes = utf8Bytes(String(str ?? ''));
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

async function computeSha256Hex(payloadStr) {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
      const buf = await crypto.subtle.digest('SHA-256', utf8Bytes(payloadStr));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback to pure JS implementation
  }
  return sha256HexSync(payloadStr);
}

function readConsentMap() {
  try {
    const raw = window.localStorage.getItem(EMP_CONSENT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeConsentMap(map) {
  try {
    window.localStorage.setItem(EMP_CONSENT_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getEmployeeConsentKey(user) {
  return String(user?.employe_id || user?.id || user?.email || 'anon');
}

export function getLocalEmployeeConsent(user) {
  const map = readConsentMap();
  const key = getEmployeeConsentKey(user);
  return map[key] || null;
}

export async function fetchEmployeeConsent(user) {
  const local = getLocalEmployeeConsent(user);
  const empId = user?.employe_id || user?.id;
  const isSelf = user?.role === 'employe';
  if (!empId && !isSelf) return local;
  try {
    let data = null;
    if (isSelf) {
      try {
        const res = await client.get('/api/employes/mon-consentement');
        data = res.data;
      } catch {
        if (empId) {
          const res = await client.get(`/api/employes/${empId}/consentement`);
          data = res.data;
        }
      }
    } else if (empId) {
      const res = await client.get(`/api/employes/${empId}/consentement`);
      data = res.data;
    }
    const remote = data?.consentement || (data?.signed_at ? data : null);
    if (remote) {
      const normalized = { ...remote, synced: true };
      const map = readConsentMap();
      map[getEmployeeConsentKey(user)] = normalized;
      writeConsentMap(map);
      return normalized;
    }
    return local;
  } catch {
    return local;
  }
}

export async function saveEmployeeConsent(user, payload) {
  const now = new Date().toISOString();
  const isDesktop =
    typeof window !== 'undefined' &&
    (Boolean(window.talentsphereDesktop) || window.location?.protocol === 'file:');
  const platformName = isDesktop ? 'desktop' : 'web';
  const canonicalPayload = JSON.stringify({
    type: 'employee_consent',
    clauses_version: CLAUSES_VERSION,
    employe_id: user?.employe_id || null,
    user_id: user?.id || null,
    nom_complet: payload.nom_complet,
    entreprise_nom: payload.entreprise_nom || user?.entreprise_nom || '',
    clauses_acceptees: EMPLOYEE_CONSENT_CLAUSES.map((c) => c.id),
    signed_at: now,
    signature_digest: sha256HexSync(payload.signature_data_url || ''),
  });
  const integrityHash = await computeSha256Hex(canonicalPayload);

  const record = {
    id: `consent_${Date.now()}`,
    employe_id: user?.employe_id || null,
    user_id: user?.id || null,
    nom_complet: payload.nom_complet,
    poste: user?.employe_poste || '',
    entreprise_nom: payload.entreprise_nom || user?.entreprise_nom || '',
    clauses_version: CLAUSES_VERSION,
    clauses_acceptees: EMPLOYEE_CONSENT_CLAUSES.map((c) => c.id),
    accepte: true,
    signature_data_url: payload.signature_data_url,
    integrity_hash: integrityHash,
    signed_at: now,
    platform: platformName,
    synced: false,
  };

  const map = readConsentMap();
  const key = getEmployeeConsentKey(user);
  map[key] = record;
  writeConsentMap(map);

  const empId = user?.employe_id || user?.id;
  let synced = false;
  let syncError = '';
  if (empId) {
    try {
      const { data } = await client.post(`/api/employes/${empId}/consentement`, {
        nom_complet: record.nom_complet,
        clauses_version: record.clauses_version,
        clauses_acceptees: record.clauses_acceptees,
        signature_data_url: record.signature_data_url,
        platform: platformName,
      });
      const srv = data?.consentement || data;
      synced = true;
      record.synced = true;
      if (srv?.integrity_hash) {
        record.integrity_hash = srv.integrity_hash;
      }
      if (srv?.signed_at) {
        record.signed_at = srv.signed_at;
      }
      if (srv?.id) {
        record.id = srv.id;
      }
      map[key] = record;
      writeConsentMap(map);
    } catch (err) {
      synced = false;
      syncError = err?.response?.data?.error || err?.message || 'Serveur inaccessible';
    }
  } else {
    syncError = 'Identifiant employé manquant pour la synchronisation serveur.';
  }
  return { record, synced, syncError };
}

export function exportEmployeeConsentPDF(record) {
  if (!record) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxW = pageWidth - 28;

  doc.setFontSize(18);
  doc.setTextColor(30, 111, 235);
  doc.text('TalentSphere', 14, 18);

  doc.setFontSize(14);
  doc.setTextColor(27, 36, 48);
  doc.text('Attestation de Consentement Employé', 14, 26);

  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  const signedDate = record.signed_at
    ? new Date(record.signed_at).toLocaleString('fr-FR')
    : new Date().toLocaleString('fr-FR');
  doc.text(
    `Signé électroniquement le ${signedDate} • Clauses v${record.clauses_version || CLAUSES_VERSION}`,
    14,
    32
  );

  autoTable(doc, {
    startY: 38,
    head: [['Information employé', 'Détail']],
    body: [
      ['Nom complet', record.nom_complet || '—'],
      ['Poste', record.poste || '—'],
      ['Entreprise', record.entreprise_nom || '—'],
      ['Version clauses', record.clauses_version || CLAUSES_VERSION],
      ['Empreinte SHA-256', record.integrity_hash || '—'],
      ['Statut', 'Accepté et signé électroniquement'],
    ],
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.8 },
    headStyles: { fillColor: [30, 111, 235] },
  });

  let y = (doc.lastAutoTable?.finalY || 82) + 8;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Engagements et clauses acceptés :', 14, y);
  y += 6;

  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  EMPLOYEE_CONSENT_CLAUSES.forEach((clause, idx) => {
    const line = `${idx + 1}. ${clause.title} : ${clause.body}`;
    const lines = doc.splitTextToSize(line, maxW);
    doc.text(lines, 14, y);
    y += lines.length * 4.5 + 3;
  });

  y += 4;
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Signature électronique de ${record.nom_complet || "l'employé"} :`, 14, y);
  y += 4;

  doc.setDrawColor(203, 213, 225);
  doc.rect(14, y, 86, 32);
  if (record.signature_data_url) {
    try {
      doc.addImage(record.signature_data_url, 'PNG', 16, y + 2, 82, 28);
    } catch {
      // ignore invalid image
    }
  }

  doc.save(`consentement_employe_${(record.nom_complet || 'employe').replace(/\s+/g, '_')}.pdf`);
}

export function printEmployeeConsent(record) {
  if (!record) return;
  const signedDate = record.signed_at
    ? new Date(record.signed_at).toLocaleString('fr-FR')
    : new Date().toLocaleString('fr-FR');
  const clausesHtml = EMPLOYEE_CONSENT_CLAUSES.map(
    (c, idx) =>
      `<p style="margin:6px 0;font-size:11.5px;line-height:1.45;"><strong>${idx + 1}. ${escapeHtml(c.title)} :</strong> ${escapeHtml(c.body)}</p>`
  ).join('');
  const safeSig = safeImageDataUrl(record.signature_data_url);
  const sigImg = safeSig
    ? `<img src="${safeSig}" alt="Signature" style="max-width:100%;max-height:100px;object-fit:contain;" />`
    : '<span style="color:#64748B;font-size:11px;">Signature non disponible</span>';

  const html = `<!DOCTYPE html>
  <html lang="fr"><head><meta charset="utf-8" />
  <title>Attestation de Consentement Employé</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 14px; color: #0F172A; }
    h1 { color: #1E6FEB; margin: 0 0 4px; font-size: 20px; }
    h2 { margin: 0 0 8px; font-size: 15px; }
    .meta { font-size: 11px; color: #64748B; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { border: 1px solid #CBD5E1; padding: 7px 9px; font-size: 11px; text-align: left; word-break: break-all; }
    th { background: #1E6FEB; color: #fff; }
    .sigBox { width: 280px; height: 110px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px; margin-top: 6px; display: flex; align-items: center; justify-content: center; }
  </style></head>
  <body>
    <h1>TalentSphere</h1>
    <h2>Attestation de Consentement Employé</h2>
    <div class="meta">Signé électroniquement le ${escapeHtml(signedDate)} • Clauses v${escapeHtml(record.clauses_version || CLAUSES_VERSION)}</div>
    <table>
      <tr><th>Information employé</th><th>Détail</th></tr>
      <tr><td>Nom complet</td><td>${escapeHtml(record.nom_complet || '—')}</td></tr>
      <tr><td>Poste</td><td>${escapeHtml(record.poste || '—')}</td></tr>
      <tr><td>Entreprise</td><td>${escapeHtml(record.entreprise_nom || '—')}</td></tr>
      <tr><td>Version clauses</td><td>${escapeHtml(record.clauses_version || CLAUSES_VERSION)}</td></tr>
      <tr><td>Empreinte SHA-256</td><td>${escapeHtml(record.integrity_hash || '—')}</td></tr>
      <tr><td>Statut</td><td>Accepté et signé électroniquement</td></tr>
    </table>
    <h2 style="font-size:13px;">Engagements et clauses acceptés :</h2>
    ${clausesHtml}
    <div style="margin-top:14px;font-size:12px;font-weight:bold;">Signature électronique de ${escapeHtml(record.nom_complet || "l'employé")} :</div>
    <div class="sigBox">${sigImg}</div>
  </body></html>`;

  printHtmlDocument(html, 'Attestation de Consentement Employé');
}

export function getLocalInstallationPvs() {
  try {
    const raw = window.localStorage.getItem(INSTALL_PV_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalInstallationPvs(list) {
  try {
    window.localStorage.setItem(INSTALL_PV_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export async function fetchInstallationPvs(entrepriseId = '') {
  const local = getLocalInstallationPvs();
  try {
    const { data } = await client.get('/api/installations-pv', {
      params: entrepriseId ? { entreprise_id: entrepriseId } : undefined,
    });
    const remoteList = (Array.isArray(data) ? data : data?.items || []).map((r) => ({
      ...r,
      synced: true,
    }));
    if (remoteList.length > 0) {
      const seen = new Set(remoteList.map((r) => String(r.id)));
      const merged = [...remoteList, ...local.filter((l) => !seen.has(String(l.id)))];
      writeLocalInstallationPvs(merged);
      return entrepriseId
        ? merged.filter((x) => String(x.entreprise_id || '') === String(entrepriseId))
        : merged;
    }
  } catch {
    // Fallback gracefully to local storage
  }
  return entrepriseId
    ? local.filter((x) => String(x.entreprise_id || '') === String(entrepriseId))
    : local;
}

export async function fetchInstallationCriteria() {
  try {
    const { data } = await client.get('/api/installations/criteres');
    const items = Array.isArray(data) ? data : data?.criteres || data?.items || [];
    if (items.length > 0) {
      return items.map((c, idx) => ({
        id: c.id || c.code || `crit_${idx}`,
        label: c.label || c.libelle || c.nom || '',
        required: Boolean(c.required ?? c.obligatoire),
      })).filter((c) => c.label);
    }
  } catch {
    // Fallback to built-in checklist items
  }
  return INSTALLATION_CHECKLIST_ITEMS;
}

export async function saveInstallationPv(payload) {
  const signedAt = payload.signed_at || new Date().toISOString();
  const id = payload.id || `pv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const isDesktop =
    typeof window !== 'undefined' &&
    (Boolean(window.talentsphereDesktop) || window.location?.protocol === 'file:');
  const platformName = isDesktop ? 'desktop' : 'web';
  const canonicalPayload = JSON.stringify({
    type: 'installation_pv',
    checklist_version: CHECKLIST_VERSION,
    id,
    entreprise_id: payload.entreprise_id || null,
    site_id: payload.site_id || null,
    equipement_serial: payload.equipement_serial || '',
    installateur_nom: payload.installateur_nom || '',
    client_nom: payload.client_nom || '',
    checklist: payload.checklist || {},
    commentaires: payload.commentaires || '',
    signed_at: signedAt,
    signature_digest: sha256HexSync(payload.signature_data_url || ''),
  });
  const integrityHash = await computeSha256Hex(canonicalPayload);

  const record = {
    id,
    entreprise_id: payload.entreprise_id || null,
    entreprise_nom: payload.entreprise_nom || '',
    site_id: payload.site_id || null,
    site_nom: payload.site_nom || '',
    equipement_serial: payload.equipement_serial || '',
    installateur_nom: payload.installateur_nom || '',
    installateur_role: payload.installateur_role || '',
    client_nom: payload.client_nom || '',
    client_fonction: payload.client_fonction || 'Gérant / Chef d’entreprise',
    checklist_version: CHECKLIST_VERSION,
    checklist: payload.checklist || {},
    commentaires: payload.commentaires || '',
    signature_data_url: payload.signature_data_url || '',
    integrity_hash: integrityHash,
    signed_at: signedAt,
    platform: platformName,
    synced: false,
  };

  const current = getLocalInstallationPvs();
  let next = [record, ...current.filter((x) => String(x.id) !== String(record.id))];
  writeLocalInstallationPvs(next);

  let synced = false;
  let syncError = '';
  try {
    const { data } = await client.post('/api/installations-pv', record);
    const srv = data?.pv || data;
    synced = true;
    record.synced = true;
    if (srv?.integrity_hash) {
      record.integrity_hash = srv.integrity_hash;
    }
    if (srv?.signed_at) {
      record.signed_at = srv.signed_at;
    }
    if (srv?.id) {
      record.id = srv.id;
    }
    next = [record, ...current.filter((x) => String(x.id) !== String(record.id))];
    writeLocalInstallationPvs(next);
  } catch (err) {
    synced = false;
    syncError = err?.response?.data?.error || err?.message || 'Serveur inaccessible';
  }

  return { record, synced, syncError };
}

export async function syncPendingComplianceRecords(user) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { consentsSynced: 0, pvsSynced: 0, failedCount: 0, lastError: 'Appareil hors ligne' };
  }
  let consentsSynced = 0;
  let pvsSynced = 0;
  let failedCount = 0;
  let lastError = '';

  try {
    const consentMap = readConsentMap();
    let consentChanged = false;
    for (const [key, rec] of Object.entries(consentMap)) {
      if (!rec || rec.synced === true) continue;
      const empId = rec.employe_id || rec.user_id || user?.employe_id || user?.id;
      if (!empId) continue;
      try {
        await client.post(`/api/employes/${empId}/consentement`, rec);
        consentMap[key] = { ...rec, synced: true };
        consentChanged = true;
        consentsSynced += 1;
      } catch (err) {
        if (err?.status === 409) {
          consentMap[key] = { ...rec, synced: true };
          consentChanged = true;
        } else {
          failedCount += 1;
          lastError = err?.response?.data?.error || err?.message || 'Échec synchronisation consentement';
        }
      }
    }
    if (consentChanged) writeConsentMap(consentMap);
  } catch (err) {
    failedCount += 1;
    lastError = err?.message || 'Erreur locale consentements';
  }

  try {
    const pvList = getLocalInstallationPvs();
    let pvChanged = false;
    const updatedPvs = [];
    for (const pv of pvList) {
      if (!pv || pv.synced === true) {
        updatedPvs.push(pv);
        continue;
      }
      try {
        await client.post('/api/installations-pv', pv);
        updatedPvs.push({ ...pv, synced: true });
        pvChanged = true;
        pvsSynced += 1;
      } catch (err) {
        if (err?.status === 409) {
          updatedPvs.push({ ...pv, synced: true });
          pvChanged = true;
        } else {
          updatedPvs.push(pv);
          failedCount += 1;
          lastError = err?.response?.data?.error || err?.message || 'Échec synchronisation PV';
        }
      }
    }
    if (pvChanged) writeLocalInstallationPvs(updatedPvs);
  } catch (err) {
    failedCount += 1;
    lastError = err?.message || 'Erreur locale PV';
  }

  return { consentsSynced, pvsSynced, failedCount, lastError };
}

export function exportInstallationPvPDF(pv) {
  if (!pv) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxW = pageWidth - 28;

  doc.setFontSize(18);
  doc.setTextColor(30, 111, 235);
  doc.text('TalentSphere', 14, 18);

  doc.setFontSize(14);
  doc.setTextColor(27, 36, 48);
  doc.text("Procès-Verbal de Réception d'Installation", 14, 26);

  const dateStr = pv.signed_at
    ? new Date(pv.signed_at).toLocaleString('fr-FR')
    : new Date().toLocaleString('fr-FR');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Établi et signé le ${dateStr} • Modèle v${pv.checklist_version || CHECKLIST_VERSION}`,
    14,
    32
  );

  autoTable(doc, {
    startY: 37,
    head: [['Rubrique', 'Détail']],
    body: [
      ['Entreprise cliente', pv.entreprise_nom || '—'],
      ['Site installé', pv.site_nom || '—'],
      ['Équipement / Code BIOS', pv.equipement_serial || '—'],
      ['Installateur', `${pv.installateur_nom || '—'} (${pv.installateur_role || 'Technicien'})`],
      ['Représentant client', `${pv.client_nom || '—'} — ${pv.client_fonction || 'Gérant'}`],
      ['Empreinte SHA-256', pv.integrity_hash || '—'],
    ],
    theme: 'grid',
    styles: { fontSize: 8.8, cellPadding: 2.6 },
    headStyles: { fillColor: [30, 111, 235] },
  });

  const checkRows = INSTALLATION_CHECKLIST_ITEMS.map((item) => [
    item.label,
    pv.checklist?.[item.id] ? 'VALIDÉ' : 'NON COCHÉ',
  ]);

  autoTable(doc, {
    startY: (doc.lastAutoTable?.finalY || 86) + 6,
    head: [['Points vérifiés par le gérant / chef d’entreprise', 'Statut']],
    body: checkRows,
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    columnStyles: { 1: { cellWidth: 32, halign: 'center', fontStyle: 'bold' } },
    headStyles: { fillColor: [15, 23, 42] },
  });

  let y = (doc.lastAutoTable?.finalY || 145) + 7;
  if (pv.commentaires) {
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Observations / réserves du client :', 14, y);
    y += 5;
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(String(pv.commentaires), maxW);
    doc.text(wrapped, 14, y);
    y += wrapped.length * 4.5 + 5;
  }

  if (y > 245) {
    doc.addPage();
    y = 20;
  }

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Signature du client (${pv.client_nom || 'Gérant'}) :`, 14, y);
  y += 4;
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, y, 86, 30);
  if (pv.signature_data_url) {
    try {
      doc.addImage(pv.signature_data_url, 'PNG', 16, y + 2, 82, 26);
    } catch {
      // ignore invalid image
    }
  }

  const safeEnt = (pv.entreprise_nom || 'client').replace(/\s+/g, '_');
  doc.save(`PV_installation_${safeEnt}.pdf`);
}

export function printInstallationPv(pv) {
  if (!pv) return;
  const dateStr = pv.signed_at
    ? new Date(pv.signed_at).toLocaleString('fr-FR')
    : new Date().toLocaleString('fr-FR');
  const rowsHtml = INSTALLATION_CHECKLIST_ITEMS.map((item) => {
    const ok = Boolean(pv.checklist?.[item.id]);
    return `<tr>
      <td>${escapeHtml(item.label)}</td>
      <td style="text-align:center;font-weight:bold;color:${ok ? '#16A34A' : '#64748B'};">${ok ? 'VALIDÉ' : 'NON COCHÉ'}</td>
    </tr>`;
  }).join('');
  const safeSig = safeImageDataUrl(pv.signature_data_url);
  const sigImg = safeSig
    ? `<img src="${safeSig}" alt="Signature client" style="max-width:100%;max-height:95px;object-fit:contain;" />`
    : '<span style="color:#64748B;font-size:11px;">Signature non disponible</span>';

  const html = `<!DOCTYPE html>
  <html lang="fr"><head><meta charset="utf-8" />
  <title>PV de Réception d'Installation</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 14px; color: #0F172A; }
    h1 { color: #1E6FEB; margin: 0 0 4px; font-size: 20px; }
    h2 { margin: 0 0 6px; font-size: 15px; }
    .meta { font-size: 11px; color: #64748B; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th, td { border: 1px solid #CBD5E1; padding: 6px 8px; font-size: 10.5px; text-align: left; word-break: break-all; }
    th { background: #0F172A; color: #fff; }
    .sigBox { width: 280px; height: 105px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px; margin-top: 6px; display: flex; align-items: center; justify-content: center; }
  </style></head>
  <body>
    <h1>TalentSphere</h1>
    <h2>Procès-Verbal de Réception d'Installation</h2>
    <div class="meta">Établi et signé le ${escapeHtml(dateStr)} • Modèle v${escapeHtml(pv.checklist_version || CHECKLIST_VERSION)}</div>
    <table>
      <tr><th style="background:#1E6FEB;">Rubrique</th><th style="background:#1E6FEB;">Détail</th></tr>
      <tr><td>Entreprise cliente</td><td>${escapeHtml(pv.entreprise_nom || '—')}</td></tr>
      <tr><td>Site installé</td><td>${escapeHtml(pv.site_nom || '—')}</td></tr>
      <tr><td>Équipement / Code BIOS</td><td>${escapeHtml(pv.equipement_serial || '—')}</td></tr>
      <tr><td>Installateur</td><td>${escapeHtml(pv.installateur_nom || '—')} (${escapeHtml(pv.installateur_role || 'Technicien')})</td></tr>
      <tr><td>Représentant client</td><td>${escapeHtml(pv.client_nom || '—')} — ${escapeHtml(pv.client_fonction || 'Gérant')}</td></tr>
      <tr><td>Empreinte SHA-256</td><td>${escapeHtml(pv.integrity_hash || '—')}</td></tr>
    </table>
    <table>
      <tr><th>Points vérifiés par le gérant / chef d’entreprise</th><th style="width:90px;text-align:center;">Statut</th></tr>
      ${rowsHtml}
    </table>
    ${pv.commentaires ? `<p style="font-size:11.5px;"><strong>Observations :</strong> ${escapeHtml(pv.commentaires)}</p>` : ''}
    <div style="margin-top:10px;font-size:12px;font-weight:bold;">Signature du client (${escapeHtml(pv.client_nom || 'Gérant')}) :</div>
    <div class="sigBox">${sigImg}</div>
  </body></html>`;

  printHtmlDocument(html, "PV d'Installation TalentSphere");
}
