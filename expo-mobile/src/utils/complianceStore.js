import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';
import client from '../services/http/client';
import { strokesToSvgMarkup } from '../components/ui/SignaturePad';

const EMP_CONSENT_KEY = 'talentsphere_emp_consent_v1';
const INSTALL_PV_KEY = 'talentsphere_install_pv_v1';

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
  if (!empId) return local;
  try {
    const { data } = await client.get(`/api/employes/${empId}/consentement`);
    const record = data?.consentement || (data?.signed_at ? data : null);
    if (record) {
      const map = await readConsentMap();
      map[getEmployeeConsentKey(user)] = record;
      await writeConsentMap(map);
      return record;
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

  const record = {
    id: `consent_${Date.now()}`,
    employe_id: user?.employe_id || null,
    user_id: user?.id || null,
    nom_complet: payload.nom_complet,
    poste: user?.employe_poste || '',
    entreprise_nom: payload.entreprise_nom || user?.entreprise_nom || '',
    clauses_acceptees: EMPLOYEE_CONSENT_CLAUSES.map((c) => c.id),
    accepte: true,
    signature: {
      strokes: signatureObj.strokes || [],
      width: signatureObj.width || 320,
      height: signatureObj.height || 160,
      svgMarkup,
    },
    signed_at: now,
    platform: 'mobile',
  };

  const map = await readConsentMap();
  map[getEmployeeConsentKey(user)] = record;
  await writeConsentMap(map);

  const empId = user?.employe_id || user?.id;
  let synced = false;
  if (empId) {
    try {
      await client.post(`/api/employes/${empId}/consentement`, record);
      synced = true;
    } catch {
      synced = false;
    }
  }
  return { record, synced };
}

export async function exportEmployeeConsentPDF(record) {
  if (!record) return;
  const signedDate = record.signed_at
    ? new Date(record.signed_at).toLocaleString('fr-FR')
    : new Date().toLocaleString('fr-FR');
  const svgHtml =
    record.signature?.svgMarkup ||
    strokesToSvgMarkup(record.signature?.strokes || [], record.signature?.width || 320, record.signature?.height || 160);

  const clausesHtml = EMPLOYEE_CONSENT_CLAUSES.map(
    (c, idx) =>
      `<p style="margin:6px 0;font-size:11.5px;line-height:1.45;"><strong>${idx + 1}. ${escapeHtml(c.title)} :</strong> ${escapeHtml(c.body)}</p>`
  ).join('');

  const html = `<!DOCTYPE html>
  <html><head><meta charset="utf-8" />
  <style>
    body { font-family: Arial, sans-serif; padding: 22px; color: #0F172A; }
    h1 { color: #1E6FEB; margin: 0 0 4px; font-size: 20px; }
    h2 { margin: 0 0 8px; font-size: 15px; }
    .meta { font-size: 11px; color: #64748B; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { border: 1px solid #CBD5E1; padding: 7px 9px; font-size: 11.5px; text-align: left; }
    th { background: #1E6FEB; color: #fff; }
    .sigBox { width: 280px; height: 110px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px; margin-top: 6px; }
  </style></head>
  <body>
    <h1>TalentSphere</h1>
    <h2>Attestation de Consentement Employé</h2>
    <div class="meta">Signé électroniquement le ${escapeHtml(signedDate)}</div>
    <table>
      <tr><th>Information</th><th>Détail</th></tr>
      <tr><td>Nom complet</td><td>${escapeHtml(record.nom_complet || '—')}</td></tr>
      <tr><td>Poste</td><td>${escapeHtml(record.poste || '—')}</td></tr>
      <tr><td>Entreprise</td><td>${escapeHtml(record.entreprise_nom || '—')}</td></tr>
      <tr><td>Statut</td><td>Accepté et signé électroniquement</td></tr>
    </table>
    <h2 style="font-size:13px;">Engagements acceptés :</h2>
    ${clausesHtml}
    <div style="margin-top:14px;font-size:12px;font-weight:bold;">Signature électronique :</div>
    <div class="sigBox">${svgHtml}</div>
  </body></html>`;

  try {
    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Consentement employé' });
    } else {
      Alert.alert('PDF généré', uri);
    }
  } catch (e) {
    Alert.alert('Erreur PDF', e.message || 'Impossible de générer le PDF');
  }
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
    const remoteList = Array.isArray(data) ? data : data?.items || [];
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

export async function saveInstallationPv(payload) {
  const sigObj = payload.signature || {};
  const svgMarkup =
    sigObj.svgMarkup ||
    strokesToSvgMarkup(sigObj.strokes || [], sigObj.width || 320, sigObj.height || 160);

  const record = {
    id: payload.id || `pv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    entreprise_id: payload.entreprise_id || null,
    entreprise_nom: payload.entreprise_nom || '',
    site_id: payload.site_id || null,
    site_nom: payload.site_nom || '',
    equipement_serial: payload.equipement_serial || '',
    installateur_nom: payload.installateur_nom || '',
    installateur_role: payload.installateur_role || '',
    client_nom: payload.client_nom || '',
    client_fonction: payload.client_fonction || 'Gérant / Chef d’entreprise',
    checklist: payload.checklist || {},
    commentaires: payload.commentaires || '',
    signature: {
      strokes: sigObj.strokes || [],
      width: sigObj.width || 320,
      height: sigObj.height || 160,
      svgMarkup,
    },
    signed_at: payload.signed_at || new Date().toISOString(),
    platform: 'mobile',
  };

  const current = await getLocalInstallationPvs();
  const next = [record, ...current.filter((x) => String(x.id) !== String(record.id))];
  await writeLocalInstallationPvs(next);

  let synced = false;
  try {
    await client.post('/api/installations-pv', record);
    synced = true;
  } catch {
    synced = false;
  }

  return { record, synced };
}

export async function exportInstallationPvPDF(pv) {
  if (!pv) return;
  const dateStr = pv.signed_at
    ? new Date(pv.signed_at).toLocaleString('fr-FR')
    : new Date().toLocaleString('fr-FR');
  const svgHtml =
    pv.signature?.svgMarkup ||
    strokesToSvgMarkup(pv.signature?.strokes || [], pv.signature?.width || 320, pv.signature?.height || 160);

  const rowsHtml = INSTALLATION_CHECKLIST_ITEMS.map((item) => {
    const ok = Boolean(pv.checklist?.[item.id]);
    return `<tr>
      <td>${escapeHtml(item.label)}</td>
      <td style="text-align:center;font-weight:bold;color:${ok ? '#16A34A' : '#64748B'};">${ok ? 'VALIDÉ' : 'NON COCHÉ'}</td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
  <html><head><meta charset="utf-8" />
  <style>
    body { font-family: Arial, sans-serif; padding: 22px; color: #0F172A; }
    h1 { color: #1E6FEB; margin: 0 0 4px; font-size: 20px; }
    h2 { margin: 0 0 6px; font-size: 15px; }
    .meta { font-size: 11px; color: #64748B; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th, td { border: 1px solid #CBD5E1; padding: 6px 8px; font-size: 11px; text-align: left; }
    th { background: #0F172A; color: #fff; }
    .sigBox { width: 280px; height: 105px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px; margin-top: 6px; }
  </style></head>
  <body>
    <h1>TalentSphere</h1>
    <h2>Procès-Verbal de Réception d'Installation</h2>
    <div class="meta">Établi et signé le ${escapeHtml(dateStr)}</div>
    <table>
      <tr><th style="background:#1E6FEB;">Rubrique</th><th style="background:#1E6FEB;">Détail</th></tr>
      <tr><td>Entreprise cliente</td><td>${escapeHtml(pv.entreprise_nom || '—')}</td></tr>
      <tr><td>Site installé</td><td>${escapeHtml(pv.site_nom || '—')}</td></tr>
      <tr><td>Équipement / Code BIOS</td><td>${escapeHtml(pv.equipement_serial || '—')}</td></tr>
      <tr><td>Installateur</td><td>${escapeHtml(pv.installateur_nom || '—')} (${escapeHtml(pv.installateur_role || 'Technicien')})</td></tr>
      <tr><td>Représentant client</td><td>${escapeHtml(pv.client_nom || '—')} — ${escapeHtml(pv.client_fonction || 'Gérant')}</td></tr>
    </table>
    <table>
      <tr><th>Points vérifiés par le gérant / chef d’entreprise</th><th style="width:90px;text-align:center;">Statut</th></tr>
      ${rowsHtml}
    </table>
    ${pv.commentaires ? `<p style="font-size:11.5px;"><strong>Observations :</strong> ${escapeHtml(pv.commentaires)}</p>` : ''}
    <div style="margin-top:10px;font-size:12px;font-weight:bold;">Signature du client (${escapeHtml(pv.client_nom || 'Gérant')}) :</div>
    <div class="sigBox">${svgHtml}</div>
  </body></html>`;

  try {
    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: "PV d'installation" });
    } else {
      Alert.alert('PDF généré', uri);
    }
  } catch (e) {
    Alert.alert('Erreur PDF', e.message || 'Impossible de générer le PDF');
  }
}
