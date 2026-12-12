import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import client from '../services/http/client';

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
  if (!empId) return local;
  try {
    const { data } = await client.get(`/api/employes/${empId}/consentement`);
    const record = data?.consentement || (data?.signed_at ? data : null);
    if (record) {
      const map = readConsentMap();
      map[getEmployeeConsentKey(user)] = record;
      writeConsentMap(map);
      return record;
    }
    return local;
  } catch {
    return local;
  }
}

export async function saveEmployeeConsent(user, payload) {
  const now = new Date().toISOString();
  const record = {
    id: `consent_${Date.now()}`,
    employe_id: user?.employe_id || null,
    user_id: user?.id || null,
    nom_complet: payload.nom_complet,
    poste: user?.employe_poste || '',
    entreprise_nom: payload.entreprise_nom || user?.entreprise_nom || '',
    clauses_acceptees: EMPLOYEE_CONSENT_CLAUSES.map((c) => c.id),
    accepte: true,
    signature_data_url: payload.signature_data_url,
    signed_at: now,
    platform: 'web',
  };

  const map = readConsentMap();
  map[getEmployeeConsentKey(user)] = record;
  writeConsentMap(map);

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
  doc.text(`Signé électroniquement le ${signedDate}`, 14, 32);

  autoTable(doc, {
    startY: 38,
    head: [['Information employé', 'Détail']],
    body: [
      ['Nom complet', record.nom_complet || '—'],
      ['Poste', record.poste || '—'],
      ['Entreprise', record.entreprise_nom || '—'],
      ['Statut', 'Accepté et signé électroniquement'],
    ],
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 3 },
    headStyles: { fillColor: [30, 111, 235] },
  });

  let y = (doc.lastAutoTable?.finalY || 72) + 8;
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
    const remoteList = Array.isArray(data) ? data : data?.items || [];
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

export async function saveInstallationPv(payload) {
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
    signature_data_url: payload.signature_data_url || '',
    signed_at: payload.signed_at || new Date().toISOString(),
    platform: 'web',
  };

  const current = getLocalInstallationPvs();
  const next = [record, ...current.filter((x) => String(x.id) !== String(record.id))];
  writeLocalInstallationPvs(next);

  let synced = false;
  try {
    await client.post('/api/installations-pv', record);
    synced = true;
  } catch {
    synced = false;
  }

  return { record, synced };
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
  doc.text(`Établi et signé le ${dateStr}`, 14, 32);

  autoTable(doc, {
    startY: 37,
    head: [['Rubrique', 'Détail']],
    body: [
      ['Entreprise cliente', pv.entreprise_nom || '—'],
      ['Site installé', pv.site_nom || '—'],
      ['Équipement / Code BIOS', pv.equipement_serial || '—'],
      ['Installateur', `${pv.installateur_nom || '—'} (${pv.installateur_role || 'Technicien'})`],
      ['Représentant client', `${pv.client_nom || '—'} — ${pv.client_fonction || 'Gérant'}`],
    ],
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.8 },
    headStyles: { fillColor: [30, 111, 235] },
  });

  const checkRows = INSTALLATION_CHECKLIST_ITEMS.map((item) => [
    item.label,
    pv.checklist?.[item.id] ? 'VALIDÉ' : 'NON COCHÉ',
  ]);

  autoTable(doc, {
    startY: (doc.lastAutoTable?.finalY || 82) + 6,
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
