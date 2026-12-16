import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Alert } from 'react-native';
import client from '../services/http/client';
import { strokesToSvgMarkup } from '../components/ui/SignaturePad';
import { printHtmlDocument } from './exportReports';

const EMP_CONSENT_KEY = 'talentsphere_emp_consent_v1';
const INSTALL_PV_KEY = 'talentsphere_install_pv_v1';

function svgToDataUrl(svgMarkup) {
  const s = String(svgMarkup || '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) return s;
  const bytes = utf8Bytes(s);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const tri = (b0 << 16) | (b1 << 8) | b2;
    out += chars[(tri >>> 18) & 63];
    out += chars[(tri >>> 12) & 63];
    out += i + 1 < bytes.length ? chars[(tri >>> 6) & 63] : '=';
    out += i + 2 < bytes.length ? chars[tri & 63] : '=';
  }
  return `data:image/svg+xml;base64,${out}`;
}

export const CLAUSES_VERSION = '2026-12-v1';
export const CHECKLIST_VERSION = '2026-12-v1';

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

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function readConsentMap() {
  try {
    const raw = await AsyncStorage.getItem(EMP_CONSENT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function writeConsentMap(map) {
  try {
    await AsyncStorage.setItem(EMP_CONSENT_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function getEmployeeConsentKey(user) {
  return String(user?.employe_id || user?.id || user?.email || 'anon');
}

export async function getLocalEmployeeConsent(user) {
  const map = await readConsentMap();
  return map[getEmployeeConsentKey(user)] || null;
}

export async function fetchEmployeeConsent(user) {
  const local = await getLocalEmployeeConsent(user);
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
      const map = await readConsentMap();
      map[getEmployeeConsentKey(user)] = normalized;
      await writeConsentMap(map);
      return normalized;
    }
    return local;
  } catch {
    return local;
  }
}

export async function saveEmployeeConsent(user, payload) {
  const now = new Date().toISOString();
  const signatureObj = payload.signature || {};
  const svgMarkup =
    signatureObj.svgMarkup ||
    strokesToSvgMarkup(signatureObj.strokes || [], signatureObj.width || 320, signatureObj.height || 160);
  const signatureDataUrl = payload.signature_data_url || svgToDataUrl(svgMarkup);

  const canonicalPayload = JSON.stringify({
    type: 'employee_consent',
    clauses_version: CLAUSES_VERSION,
    employe_id: user?.employe_id || null,
    user_id: user?.id || null,
    nom_complet: payload.nom_complet,
    entreprise_nom: payload.entreprise_nom || user?.entreprise_nom || '',
    clauses_acceptees: EMPLOYEE_CONSENT_CLAUSES.map((c) => c.id),
    signed_at: now,
    signature_digest: sha256HexSync(signatureDataUrl || svgMarkup || ''),
  });
  const integrityHash = sha256HexSync(canonicalPayload);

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
    signature_data_url: signatureDataUrl,
    signature: {
      strokes: signatureObj.strokes || [],
      width: signatureObj.width || 320,
      height: signatureObj.height || 160,
      svgMarkup,
    },
    integrity_hash: integrityHash,
    signed_at: now,
    platform: 'mobile',
    synced: false,
  };

  const map = await readConsentMap();
  const key = getEmployeeConsentKey(user);
  map[key] = record;
  await writeConsentMap(map);

  const empId = user?.employe_id || user?.id;
  let synced = false;
  if (empId) {
    try {
      const { data } = await client.post(`/api/employes/${empId}/consentement`, {
        nom_complet: record.nom_complet,
        clauses_version: record.clauses_version,
        clauses_acceptees: record.clauses_acceptees,
        signature_data_url: record.signature_data_url,
        platform: 'mobile',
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
      await writeConsentMap(map);
    } catch {
      synced = false;
    }
  }
  return { record, synced };
}

function buildEmployeeConsentHtml(record) {
  const signedDate = record.signed_at
    ? new Date(record.signed_at).toLocaleString('fr-FR')
    : new Date().toLocaleString('fr-FR');
  const svgHtml = strokesToSvgMarkup(
    record.signature?.strokes || [],
    record.signature?.width || 320,
    record.signature?.height || 160
  );

  const clausesHtml = EMPLOYEE_CONSENT_CLAUSES.map(
    (c, idx) =>
      `<p style="margin:6px 0;font-size:11.5px;line-height:1.45;"><strong>${idx + 1}. ${escapeHtml(c.title)} :</strong> ${escapeHtml(c.body)}</p>`
  ).join('');

  return `<!DOCTYPE html>
  <html><head><meta charset="utf-8" />
  <style>
    body { font-family: Arial, sans-serif; padding: 22px; color: #0F172A; }
    h1 { color: #1E6FEB; margin: 0 0 4px; font-size: 20px; }
    h2 { margin: 0 0 8px; font-size: 15px; }
    .meta { font-size: 11px; color: #64748B; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { border: 1px solid #CBD5E1; padding: 7px 9px; font-size: 11px; text-align: left; word-break: break-all; }
    th { background: #1E6FEB; color: #fff; }
    .sigBox { width: 280px; height: 110px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px; margin-top: 6px; }
  </style></head>
  <body>
    <h1>TalentSphere</h1>
    <h2>Attestation de Consentement Employé</h2>
    <div class="meta">Signé électroniquement le ${escapeHtml(signedDate)} • Clauses v${escapeHtml(record.clauses_version || CLAUSES_VERSION)}</div>
    <table>
      <tr><th>Information</th><th>Détail</th></tr>
      <tr><td>Nom complet</td><td>${escapeHtml(record.nom_complet || '—')}</td></tr>
      <tr><td>Poste</td><td>${escapeHtml(record.poste || '—')}</td></tr>
      <tr><td>Entreprise</td><td>${escapeHtml(record.entreprise_nom || '—')}</td></tr>
      <tr><td>Version clauses</td><td>${escapeHtml(record.clauses_version || CLAUSES_VERSION)}</td></tr>
      <tr><td>Empreinte SHA-256</td><td>${escapeHtml(record.integrity_hash || '—')}</td></tr>
      <tr><td>Statut</td><td>Accepté et signé électroniquement</td></tr>
    </table>
    <h2 style="font-size:13px;">Engagements acceptés :</h2>
    ${clausesHtml}
    <div style="margin-top:14px;font-size:12px;font-weight:bold;">Signature électronique :</div>
    <div class="sigBox">${svgHtml}</div>
  </body></html>`;
}

export async function exportEmployeeConsentPDF(record) {
  if (!record) return;
  const html = buildEmployeeConsentHtml(record);
  let uri = null;
  try {
    ({ uri } = await Print.printToFileAsync({ html }));
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Consentement employé' });
    } else {
      Alert.alert('PDF généré', uri);
    }
  } catch (e) {
    Alert.alert('Erreur PDF', e.message || 'Impossible de générer le PDF');
  } finally {
    if (uri) {
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

export async function printEmployeeConsent(record) {
  if (!record) return;
  await printHtmlDocument(buildEmployeeConsentHtml(record));
}

export async function getLocalInstallationPvs() {
  try {
    const raw = await AsyncStorage.getItem(INSTALL_PV_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalInstallationPvs(list) {
  try {
    await AsyncStorage.setItem(INSTALL_PV_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export async function fetchInstallationPvs(entrepriseId = '') {
  const local = await getLocalInstallationPvs();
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
      await writeLocalInstallationPvs(merged);
      return entrepriseId
        ? merged.filter((x) => String(x.entreprise_id || '') === String(entrepriseId))
        : merged;
    }
  } catch {
    // ignore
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
      return items
        .map((c, idx) => ({
          id: c.id || c.code || `crit_${idx}`,
          label: c.label || c.libelle || c.nom || '',
          required: Boolean(c.required ?? c.obligatoire),
        }))
        .filter((c) => c.label);
    }
  } catch {
    // Fallback to built-in checklist items
  }
  return INSTALLATION_CHECKLIST_ITEMS;
}

export async function saveInstallationPv(payload) {
  const sigObj = payload.signature || {};
  const svgMarkup =
    sigObj.svgMarkup ||
    strokesToSvgMarkup(sigObj.strokes || [], sigObj.width || 320, sigObj.height || 160);
  const signatureDataUrl = payload.signature_data_url || svgToDataUrl(svgMarkup);
  const signedAt = payload.signed_at || new Date().toISOString();
  const id = payload.id || `pv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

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
    signature_digest: sha256HexSync(signatureDataUrl || svgMarkup || ''),
  });
  const integrityHash = sha256HexSync(canonicalPayload);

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
    signature_data_url: signatureDataUrl,
    signature: {
      strokes: sigObj.strokes || [],
      width: sigObj.width || 320,
      height: sigObj.height || 160,
      svgMarkup,
    },
    integrity_hash: integrityHash,
    signed_at: signedAt,
    platform: 'mobile',
    synced: false,
  };

  const current = await getLocalInstallationPvs();
  let next = [record, ...current.filter((x) => String(x.id) !== String(record.id))];
  await writeLocalInstallationPvs(next);

  let synced = false;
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
    await writeLocalInstallationPvs(next);
  } catch {
    synced = false;
  }

  return { record, synced };
}

export async function syncPendingComplianceRecords(user) {
  let consentsSynced = 0;
  let pvsSynced = 0;

  try {
    const consentMap = await readConsentMap();
    const pendingConsents = Object.entries(consentMap).filter(([, rec]) => rec && rec.synced !== true);
    if (pendingConsents.length > 0) {
      let consentChanged = false;
      for (const [key, rec] of pendingConsents) {
        const empId = rec.employe_id || rec.user_id || user?.employe_id || user?.id;
        if (!empId) continue;
        try {
          await client.post(`/api/employes/${empId}/consentement`, {
            nom_complet: rec.nom_complet,
            clauses_version: rec.clauses_version || CLAUSES_VERSION,
            clauses_acceptees: rec.clauses_acceptees || EMPLOYEE_CONSENT_CLAUSES.map((c) => c.id),
            signature_data_url: rec.signature_data_url || svgToDataUrl(rec.signature?.svgMarkup || ''),
            platform: 'mobile',
          });
          consentMap[key] = { ...rec, synced: true };
          consentChanged = true;
          consentsSynced += 1;
        } catch (err) {
          if (err?.status === 409) {
            consentMap[key] = { ...rec, synced: true };
            consentChanged = true;
          }
        }
      }
      if (consentChanged) await writeConsentMap(consentMap);
    }
  } catch {
    // ignore sync errors
  }

  try {
    const pvList = await getLocalInstallationPvs();
    if (pvList.some((pv) => pv && pv.synced !== true)) {
      let pvChanged = false;
      const updatedPvs = [];
      for (let idx = 0; idx < pvList.length; idx += 1) {
        const pv = pvList[idx];
        if (!pv || pv.synced === true) {
          updatedPvs.push(pv);
          continue;
        }
        try {
          await client.post('/api/installations-pv', {
            ...pv,
            signature_data_url: pv.signature_data_url || svgToDataUrl(pv.signature?.svgMarkup || ''),
          });
          updatedPvs.push({ ...pv, synced: true });
          pvChanged = true;
          pvsSynced += 1;
        } catch (err) {
          if (err?.status === 409) {
            updatedPvs.push({ ...pv, synced: true });
            pvChanged = true;
          } else {
            updatedPvs.push(pv);
          }
        }
      }
      if (pvChanged) await writeLocalInstallationPvs(updatedPvs);
    }
  } catch {
    // ignore sync errors
  }

  return { consentsSynced, pvsSynced };
}

function buildInstallationPvHtml(pv) {
  const dateStr = pv.signed_at
    ? new Date(pv.signed_at).toLocaleString('fr-FR')
    : new Date().toLocaleString('fr-FR');
  const svgHtml = strokesToSvgMarkup(
    pv.signature?.strokes || [],
    pv.signature?.width || 320,
    pv.signature?.height || 160
  );

  const rowsHtml = INSTALLATION_CHECKLIST_ITEMS.map((item) => {
    const ok = Boolean(pv.checklist?.[item.id]);
    return `<tr>
      <td>${escapeHtml(item.label)}</td>
      <td style="text-align:center;font-weight:bold;color:${ok ? '#16A34A' : '#64748B'};">${ok ? 'VALIDÉ' : 'NON COCHÉ'}</td>
    </tr>`;
  }).join('');

  return `<!DOCTYPE html>
  <html><head><meta charset="utf-8" />
  <style>
    body { font-family: Arial, sans-serif; padding: 22px; color: #0F172A; }
    h1 { color: #1E6FEB; margin: 0 0 4px; font-size: 20px; }
    h2 { margin: 0 0 6px; font-size: 15px; }
    .meta { font-size: 11px; color: #64748B; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th, td { border: 1px solid #CBD5E1; padding: 6px 8px; font-size: 10.5px; text-align: left; word-break: break-all; }
    th { background: #0F172A; color: #fff; }
    .sigBox { width: 280px; height: 105px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px; margin-top: 6px; }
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
    <div class="sigBox">${svgHtml}</div>
  </body></html>`;
}

export async function exportInstallationPvPDF(pv) {
  if (!pv) return;
  const html = buildInstallationPvHtml(pv);
  let uri = null;
  try {
    ({ uri } = await Print.printToFileAsync({ html }));
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: "PV d'installation" });
    } else {
      Alert.alert('PDF généré', uri);
    }
  } catch (e) {
    Alert.alert('Erreur PDF', e.message || 'Impossible de générer le PDF');
  } finally {
    if (uri) {
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

export async function printInstallationPv(pv) {
  if (!pv) return;
  await printHtmlDocument(buildInstallationPvHtml(pv));
}
