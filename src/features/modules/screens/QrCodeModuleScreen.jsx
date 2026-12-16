import { QrRhInbox } from '../../../components/QrRhEnrollment';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import {
  QrCode,
  Smartphone,
  Copy,
  Link2,
  Camera,
  ChevronDown,
  ChevronUp,
  FileDown,
  Printer,
  Unlink,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { pointagesApi } from '../../pointages/api';
import { employesApi } from '../../employes/api';
import PointagesScreen from '../../pointages/screens/PointagesScreen';
import { useAuth } from '../../../hooks/useAuth';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import { ROLES } from '../../../config/roles';
import { normalizeModuleList } from '../../../modules/registry';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import PairedPointagesTable from '../../../components/PairedPointagesTable';
import RealQrCode from '../../../components/ui/RealQrCode';
import QrCameraScannerModal from '../../../components/QrCameraScannerModal';
import {
  getOrCreateDeviceId,
  getMobilePlatformName,
  generateClockEventId,
  getBrowserPosition,
  haversineDistanceMeters,
  getPublicQrBaseUrl,
  setPublicQrBaseUrl,
  buildUniversalQrUrl,
  parseQrPayload,
  getEnrolledMobileInfo,
  saveEnrolledMobileInfo,
  getOfflineClockQueue,
  enqueueOfflineClock,
  removeOfflineClockById,
} from '../../../utils/deviceGeo';
import {
  pairPointagesIntoSessions,
  sortPairedSessions,
} from '../../../utils/pointagePairing';
import { escapeHtml, printHtmlDocument } from '../../../utils/exportReports';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { isMobilePhoneDevice } from '../../../utils/platform';
import { colors } from '../../../theme/colors';

function formatClockTime(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isTodayClock(raw) {
  if (!raw) return false;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

async function downloadSitePosterPdf({ entrepriseNom, site, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl);
  if (!qrContent) throw new Error("Configurez d’abord l’adresse Web HTTPS de TalentSphere.");
  const dataUrl = await QRCode.toDataURL(String(qrContent), {
    width: 720,
    margin: 4,
    errorCorrectionLevel: 'M',
  });
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();

  doc.setFillColor(13, 148, 136);
  doc.rect(0, 0, w, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('TalentSphere • Borne de pointage QR', w / 2, 16, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  if (entrepriseNom) {
    doc.text(String(entrepriseNom), w / 2, 40, { align: 'center' });
  }
  doc.setFontSize(22);
  doc.text(String(site.nom || 'Site'), w / 2, 52, { align: 'center' });

  const sub = site.adresse || site.ville || '';
  if (sub) {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(11);
    doc.text(String(sub), w / 2, 60, { align: 'center' });
  }

  const qrSize = 115;
  const qrX = (w - qrSize) / 2;
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(qrX - 6, 70, qrSize + 12, qrSize + 12, 4, 4, 'S');
  doc.addImage(dataUrl, 'PNG', qrX, 76, qrSize, qrSize);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(
    'Scannez ce QR Code avec Google Lens, la caméra du téléphone ou TalentSphere',
    w / 2,
    206,
    { align: 'center' }
  );

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(9);
  doc.text(`Code secours : ${payload}`, w / 2, 218, { align: 'center' });

  const slug = String(site.nom || 'site')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`affiche-qr-${slug || 'site'}.pdf`);
}

async function printSitePosterHtml({ entrepriseNom, site, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl);
  if (!qrContent) throw new Error("Configurez d’abord l’adresse Web HTTPS de TalentSphere.");
  const dataUrl = await QRCode.toDataURL(String(qrContent), {
    width: 720,
    margin: 4,
    errorCorrectionLevel: 'M',
  });
  const html = `
    <!DOCTYPE html>
    <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(`Affiche QR - ${site.nom || 'Site'}`)}</title>
        <style>
          @page { size: A4 portrait; margin: 16mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; text-align: center; margin: 0; }
          .banner { background: #0D9488; color: #fff; padding: 18px; border-radius: 10px; font-size: 20px; font-weight: 700; margin-bottom: 24px; }
          .ent { font-size: 14px; color: #475569; margin-bottom: 6px; }
          .site { font-size: 26px; font-weight: 700; margin: 0 0 6px; }
          .addr { font-size: 13px; color: #64748B; margin-bottom: 24px; }
          .box { display: inline-block; padding: 16px; border: 2px solid #E2E8F0; border-radius: 16px; background: #fff; margin-bottom: 22px; }
          .box img { width: 320px; height: 320px; display: block; }
          .hint { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
          .meta { font-size: 11px; color: #64748B; word-break: break-all; }
        </style>
      </head>
      <body>
        <div class="banner">TalentSphere • Borne de pointage QR</div>
        ${entrepriseNom ? `<div class="ent">${escapeHtml(entrepriseNom)}</div>` : ''}
        <div class="site">${escapeHtml(site.nom || 'Site')}</div>
        ${site.adresse || site.ville ? `<div class="addr">${escapeHtml(site.adresse || site.ville)}</div>` : '<div class="addr"></div>'}
        <div class="box"><img src="${dataUrl}" alt="QR Code" /></div>
        <div class="hint">Scannez ce QR Code avec Google Lens, la caméra du téléphone ou TalentSphere</div>
        <div class="meta">Code secours : ${escapeHtml(payload)}</div>
      </body>
    </html>
  `;
  printHtmlDocument(html, `Affiche QR - ${site.nom || 'Site'}`);
}

async function downloadEmployeeEnrollPdf({ entrepriseNom, emp, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl);
  if (!qrContent) throw new Error("Configurez d’abord l’adresse Web HTTPS de TalentSphere.");
  const dataUrl = await QRCode.toDataURL(String(qrContent), {
    width: 680,
    margin: 4,
    errorCorrectionLevel: 'M',
  });
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const fullName = [emp?.prenom, emp?.nom].filter(Boolean).join(' ') || `Employé #${emp?.id || ''}`;

  doc.setFillColor(30, 111, 235);
  doc.rect(0, 0, w, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text('TalentSphere • Enrôlement mobile personnel', w / 2, 16, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  if (entrepriseNom) {
    doc.text(String(entrepriseNom), w / 2, 40, { align: 'center' });
  }
  doc.setFontSize(22);
  doc.text(fullName, w / 2, 52, { align: 'center' });

  const subParts = [emp?.matricule ? `Matricule : ${emp.matricule}` : null, emp?.poste || null].filter(Boolean);
  if (subParts.length > 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(11);
    doc.text(subParts.join(' • '), w / 2, 60, { align: 'center' });
  }

  const qrSize = 105;
  const qrX = (w - qrSize) / 2;
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(qrX - 6, 70, qrSize + 12, qrSize + 12, 4, 4, 'S');
  doc.addImage(dataUrl, 'PNG', qrX, 76, qrSize, qrSize);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11.5);
  doc.text(
    'Scannez ce QR avec Google Lens, la caméra du téléphone ou TalentSphere pour lier votre appareil',
    w / 2,
    196,
    { align: 'center' }
  );
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8.5);
  doc.text(`Code secours : ${payload}`, w / 2, 208, { align: 'center' });

  const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  doc.save(`qr-enrolement-${slug || emp?.id || 'employe'}.pdf`);
}

async function printEmployeeEnrollCard({ entrepriseNom, emp, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl);
  if (!qrContent) throw new Error("Configurez d’abord l’adresse Web HTTPS de TalentSphere.");
  const dataUrl = await QRCode.toDataURL(String(qrContent), {
    width: 680,
    margin: 4,
    errorCorrectionLevel: 'M',
  });
  const fullName = [emp?.prenom, emp?.nom].filter(Boolean).join(' ') || `Employé #${emp?.id || ''}`;
  const subParts = [emp?.matricule ? `Matricule : ${emp.matricule}` : null, emp?.poste || null].filter(Boolean);
  const html = `
    <!DOCTYPE html>
    <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(`QR Enrôlement - ${fullName}`)}</title>
        <style>
          @page { size: A4 portrait; margin: 16mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; text-align: center; margin: 0; }
          .banner { background: #1E6FEB; color: #fff; padding: 18px; border-radius: 10px; font-size: 19px; font-weight: 700; margin-bottom: 24px; }
          .ent { font-size: 14px; color: #475569; margin-bottom: 6px; }
          .emp { font-size: 25px; font-weight: 700; margin: 0 0 6px; }
          .sub { font-size: 13px; color: #64748B; margin-bottom: 22px; }
          .box { display: inline-block; padding: 16px; border: 2px solid #E2E8F0; border-radius: 16px; background: #fff; margin-bottom: 22px; }
          .box img { width: 300px; height: 300px; display: block; }
          .hint { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
          .meta { font-size: 11px; color: #64748B; word-break: break-all; }
        </style>
      </head>
      <body>
        <div class="banner">TalentSphere • QR d&apos;enrôlement mobile personnel</div>
        ${entrepriseNom ? `<div class="ent">${escapeHtml(entrepriseNom)}</div>` : ''}
        <div class="emp">${escapeHtml(fullName)}</div>
        ${subParts.length > 0 ? `<div class="sub">${escapeHtml(subParts.join(' • '))}</div>` : '<div class="sub"></div>'}
        <div class="box"><img src="${dataUrl}" alt="QR Enrôlement" /></div>
        <div class="hint">Scannez ce QR Code avec Google Lens, votre caméra ou TalentSphere pour lier cet appareil</div>
        <div class="meta">Code secours : ${escapeHtml(payload)}</div>
      </body>
    </html>
  `;
  printHtmlDocument(html, `QR Enrôlement - ${fullName}`);
}

export default function QrCodeModuleScreen({ activeTab = 'sites_qr', onNavigateAdmin }) {
  const qc = useQueryClient();
  const { user, modules: sessionModules = [], refreshProfile } = useAuth();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );
  const canUsePhoneQrClockIn = isMobilePhoneDevice();
  const isEmployee = user?.role === ROLES.EMPLOYE;
  const employeeSelfId = user?.employe_id ?? user?.employee_id ?? user?.employe?.id ?? null;
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
  const { selectedSiteId, selectedDeptId, selectSite } = useScope();

  const entreprises = useEntreprisesWithModules();
  const allEnts = useMemo(() => entreprises.data || [], [entreprises.data]);
  const subscribedEnts = useMemo(
    () => allEnts.filter((e) => (e.modules_actifs || []).includes('qrcode')),
    [allEnts]
  );

  const effectiveEntId = useResolvedEntId(subscribedEnts, { allowAll: false });
  const targetEntId = effectiveEntId || (!isGlobal ? String(user?.entreprise_id || '') : '');
  const selectedEntObj = subscribedEnts.find((e) => String(e.id) === String(targetEntId));
  const entrepriseNom = selectedEntObj?.nom || user?.entreprise_nom || '';
  const hasSessionQrModule =
    !isGlobal && normalizeModuleList(sessionModules).includes('qrcode') && Boolean(targetEntId);

  const [pointerSiteId, setPointerSiteId] = useState('');
  const [scannedQrValue, setScannedQrValue] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState('auto');
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [typePointage, setTypePointage] = useState('entree');
  const manualTypeRef = useRef(false);
  const justUnlinkedRef = useRef(false);
  const [feedback, setFeedback] = useState(null);
  const [confirmUnlinkLocal, setConfirmUnlinkLocal] = useState(false);
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [enrolledInfo, setEnrolledInfo] = useState(() => getEnrolledMobileInfo());
  const [offlineQueue, setOfflineQueue] = useState(() => getOfflineClockQueue());
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [checkingLocation, setCheckingLocation] = useState(false);
  const [publicQrUrl, setPublicQrUrl] = useState(() => getPublicQrBaseUrl());
  const [publicQrUrlDraft, setPublicQrUrlDraft] = useState(() => getPublicQrBaseUrl());
  const [recentSortKey, setRecentSortKey] = useState('date');
  const [recentSortDir, setRecentSortDir] = useState('desc');

  const enrolledMatchesEnt = Boolean(
    enrolledInfo &&
      (!enrolledInfo.entreprise_id ||
        !targetEntId ||
        String(enrolledInfo.entreprise_id) === String(targetEntId))
  );
  const resolvedEmployeId =
    (enrolledMatchesEnt && enrolledInfo?.employe_id) ||
    (isEmployee ? employeeSelfId : null) ||
    undefined;

  useEffect(() => {
    if (enrolledInfo || !deviceId || justUnlinkedRef.current) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const userDev =
          user?.mobile_device_id || user?.employe?.mobile_device_id || user?.device_id;
        if (userDev && String(userDev) === String(deviceId) && employeeSelfId) {
          const restored = {
            employe_id: employeeSelfId,
            entreprise_id: user?.employe?.entreprise_id || user?.entreprise_id || targetEntId,
            matricule: user?.employe?.matricule || user?.matricule || '',
            nom:
              [user?.employe?.prenom || user?.employe_prenom, user?.employe?.nom || user?.employe_nom]
                .filter(Boolean)
                .join(' '),
            device_id: deviceId,
            enrolled_at: new Date().toISOString(),
          };
          saveEnrolledMobileInfo(restored);
          if (!cancelled) setEnrolledInfo(restored);
          return;
        }

        let emp = await employesApi.findByDevice(deviceId).catch(() => null);
        if (!emp && isEmployee && employeeSelfId) {
          const selfEmp = await employesApi.get(employeeSelfId).catch(() => null);
          const selfDev = selfEmp?.mobile_device_id || selfEmp?.device_id;
          if (selfEmp && selfDev && String(selfDev) === String(deviceId)) {
            emp = selfEmp;
          }
        }
        if (emp && emp.id && !cancelled) {
          const restored = {
            employe_id: emp.id,
            entreprise_id: emp.entreprise_id || targetEntId,
            matricule: emp.matricule || '',
            nom: [emp.prenom, emp.nom].filter(Boolean).join(' '),
            device_id: deviceId,
            enrolled_at: new Date().toISOString(),
          };
          saveEnrolledMobileInfo(restored);
          if (!cancelled) setEnrolledInfo(restored);
        }
      } catch {
        // ignore silent lookup failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enrolledInfo, deviceId, user, isEmployee, employeeSelfId, targetEntId]);

  useEffect(() => {
    setScannedQrValue('');
  }, [targetEntId]);

  const sitesQuery = useQuery({
    queryKey: ['qr-sites', targetEntId],
    queryFn: () =>
      pointeusesApi.sitesForEntreprise(targetEntId || undefined).catch(() => []),
    enabled: activeTab !== 'pointages',
  });

  const recentClocksQuery = useQuery({
    queryKey: ['qr-recent-clocks', targetEntId, resolvedEmployeId || 'all'],
    queryFn: async () => {
      try {
        const res = await pointagesApi.list({
          methode: 'qrcode',
          limit: 100,
          ...(targetEntId ? { entreprise_id: targetEntId } : {}),
          ...(resolvedEmployeId ? { employe_id: resolvedEmployeId } : {}),
        });
        return res.items || [];
      } catch {
        return [];
      }
    },
    enabled: activeTab === 'pointer' && Boolean(targetEntId),
  });

  useEffect(() => {
    if (manualTypeRef.current) return;
    const list = recentClocksQuery.data || [];
    const todayLatest = list.find((pt) =>
      isTodayClock(pt.date_heure || pt.horodatage || pt.date || pt.created_at)
    );
    if (!todayLatest) return;
    const lastType = String(todayLatest.type_pointage || todayLatest.type || '').toLowerCase();
    if (lastType === 'entree') {
      setTypePointage('sortie');
    } else if (lastType === 'sortie') {
      setTypePointage('entree');
    }
  }, [recentClocksQuery.data]);

  const sites = useMemo(
    () =>
      (sitesQuery.data || []).filter(
        (s) => !allowedSiteSet || allowedSiteSet.has(String(s.id))
      ),
    [sitesQuery.data, allowedSiteSet]
  );

  useEffect(() => {
    if (selectedSiteId && sites.some((s) => String(s.id) === String(selectedSiteId))) {
      setPointerSiteId(String(selectedSiteId));
    } else if (sites.length > 0 && !sites.some((s) => String(s.id) === String(pointerSiteId))) {
      setPointerSiteId(String(sites[0].id));
    } else if (sites.length === 0 && pointerSiteId) {
      setPointerSiteId('');
    }
  }, [sites, selectedSiteId, pointerSiteId]);

  const parsedQr = parseQrPayload(scannedQrValue);
  const isEnrollQr = parsedQr.kind === 'enroll';

  const scannedSiteFallback =
    !isEnrollQr && parsedQr.site_id
      ? {
          id: parsedQr.site_id,
          entreprise_id: parsedQr.entreprise_id || targetEntId || undefined,
          nom: `Site #${parsedQr.site_id}`,
          latitude: null,
          longitude: null,
        }
      : null;

  const matchedSite =
    sites.find((s) => String(s.id) === String((!isEnrollQr && parsedQr.site_id) || pointerSiteId)) ||
    scannedSiteFallback ||
    sites.find((s) => String(s.id) === String(pointerSiteId));

  const enrollMobileMutation = useMutation({
    mutationFn: ({ employeId, payload }) => employesApi.enrollMobile(employeId, payload),
    onSuccess: (res, vars) => {
      qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['org-employes'] });
      qc.invalidateQueries({ queryKey: ['employes-lookup'] });
      const resolvedNom =
        vars.nom ||
        [res?.employe?.prenom || res?.prenom, res?.employe?.nom || res?.nom]
          .filter(Boolean)
          .join(' ') ||
        '';
      const nextInfo = {
        employe_id: vars.employeId,
        entreprise_id: vars.entrepriseId || targetEntId,
        matricule: vars.matricule || res?.matricule || res?.employe?.matricule || '',
        nom: resolvedNom,
        device_id: deviceId,
        enrolled_at: new Date().toISOString(),
      };
      if (vars.saveLocal) {
        justUnlinkedRef.current = false;
        saveEnrolledMobileInfo(nextInfo);
        setEnrolledInfo(nextInfo);
      }
      setScannedQrValue('');
      const msg =
        res?.message ||
        `Téléphone inscrit avec succès pour ${resolvedNom || `l'employé #${vars.employeId}`} (sans MQTT).`;
      setFeedback({ type: 'success', message: msg });
      markLocalEntityMutation('enrolement', vars.employeId);
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Téléphone enrôlé avec succès',
        message: resolvedNom || `Employé #${vars.employeId}`,
      });
    },
    onError: (err) => {
      const msg =
        err.status === 404
          ? "L'endpoint serveur POST /api/employes/:id/enroll-mobile n'est pas encore déployé sur le backend."
          : err.message;
      setFeedback({ type: 'error', message: msg });
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec de l’enrôlement mobile',
        message: msg,
      });
    },
  });

  const unlinkMobileMutation = useMutation({
    mutationFn: (emp) => {
      const empId = typeof emp === 'object' ? emp.id : emp;
      return employesApi.revokeMobileDevice(empId, typeof emp === 'object' ? emp : null);
    },
    onSuccess: (_, emp) => {
      const empId = typeof emp === 'object' ? emp.id : emp;
      qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['org-employes'] });
      qc.invalidateQueries({ queryKey: ['employes-lookup'] });
      if (
        (enrolledInfo && String(enrolledInfo.employe_id) === String(empId)) ||
        (employeeSelfId && String(employeeSelfId) === String(empId))
      ) {
        justUnlinkedRef.current = true;
        saveEnrolledMobileInfo(null);
        setEnrolledInfo(null);
      }
      setConfirmUnlinkLocal(false);
      refreshProfile?.().catch(() => {});
      setFeedback({ type: 'success', message: 'Téléphone dissocié avec succès. L’employé peut désormais enrôler un nouvel appareil.' });
    },
    onError: (err) => {
      setConfirmUnlinkLocal(false);
      const msg =
        err?.status === 403 && isEmployee
          ? "Seul un responsable RH ou administrateur peut révoquer un téléphone lié (sécurité anti-fraude). Contactez votre RH pour changer d'appareil."
          : err.message || 'Impossible de dissocier cet appareil.';
      setFeedback({ type: 'error', message: msg });
    },
  });

  const isTransientOfflineError = (err) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    return !err?.status || err.status >= 500 || err.code === 'ECONNABORTED';
  };

  const flushOfflineQueue = useCallback(
    async ({ silent = false } = {}) => {
      const current = getOfflineClockQueue();
      setOfflineQueue(current);
      if (current.length === 0 || syncingOffline) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!silent) {
          setFeedback({ type: 'error', message: 'Connexion internet toujours indisponible.' });
        }
        return;
      }
      setSyncingOffline(true);
      let synced = 0;
      let stoppedOffline = false;
      try {
        for (const item of current) {
          try {
            await pointagesApi.pointageMobile(item.payload);
            const next = removeOfflineClockById(item.id);
            setOfflineQueue(next);
            synced += 1;
          } catch (err) {
            if (!err?.status || err.status >= 500 || err.code === 'ECONNABORTED') {
              stoppedOffline = true;
              break;
            }
            if (err.status !== 404) {
              const next = removeOfflineClockById(item.id);
              setOfflineQueue(next);
            }
          }
        }
        if (synced > 0) {
          qc.invalidateQueries({ queryKey: ['qr-recent-clocks'] });
          qc.invalidateQueries({ queryKey: ['pointages'] });
          qc.invalidateQueries({ queryKey: ['presences'] });
          setFeedback({
            type: 'success',
            message: `${synced} pointage(s) QR hors ligne synchronisé(s) avec succès.`,
          });
        } else if (!silent && stoppedOffline) {
          setFeedback({
            type: 'error',
            message: 'Serveur injoignable. Les pointages restent sauvegardés localement.',
          });
        }
      } finally {
        setSyncingOffline(false);
      }
    },
    [qc, syncingOffline]
  );

  useEffect(() => {
    if (activeTab === 'pointer') {
      flushOfflineQueue({ silent: true });
    }
    const handleOnline = () => flushOfflineQueue({ silent: true });
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      return () => window.removeEventListener('online', handleOnline);
    }
    return undefined;
  }, [activeTab, flushOfflineQueue]);

  const clockMutation = useMutation({
    mutationFn: (payload) => pointagesApi.pointageMobile(payload),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['qr-recent-clocks'] });
      qc.invalidateQueries({ queryKey: ['pointages'] });
      qc.invalidateQueries({ queryKey: ['presences'] });
      setScannedQrValue('');
      if (!enrolledInfo && res?.employe?.id) {
        const restored = {
          employe_id: res.employe.id,
          entreprise_id: res.employe.entreprise_id || targetEntId,
          matricule: res.employe.matricule || '',
          nom: [res.employe.prenom, res.employe.nom].filter(Boolean).join(' '),
          device_id: deviceId,
          enrolled_at: new Date().toISOString(),
        };
        saveEnrolledMobileInfo(restored);
        setEnrolledInfo(restored);
      }
      const msg = res?.message || `Pointage QR (${typePointage}) validé sur site !`;
      setFeedback({ type: 'success', message: msg });
      markLocalEntityMutation('pointage');
      const isLate = Boolean(res?.en_retard || res?.retard_minutes > 0 || res?.statut_presence === 'retard');
      notify({
        nature: isLate ? 'retard' : 'pointage',
        tone: isLate ? 'warning' : 'success',
        title: isLate ? `Pointage QR en retard (${typePointage})` : `Pointage QR validé (${typePointage})`,
        message: matchedSite?.nom || msg,
      });
    },
    onError: (err, payload) => {
      if (isTransientOfflineError(err)) {
        const queued = enqueueOfflineClock({
          site_nom: matchedSite?.nom || 'Site',
          payload: { ...payload, horodatage: payload?.horodatage || new Date().toISOString() },
        });
        setOfflineQueue(queued);
        const offlineMsg = 'Connexion indisponible — pointage QR enregistré localement et prêt à synchroniser.';
        setFeedback({ type: 'success', message: offlineMsg });
        notify({
          nature: 'pointage',
          tone: 'warning',
          title: 'Pointage QR sauvegardé hors ligne',
          message: matchedSite?.nom || offlineMsg,
        });
        return;
      }
      const msg =
        err.status === 404
          ? "L'endpoint serveur POST /api/pointages/mobile n'est pas encore déployé sur le backend."
          : err.message;
      setFeedback({ type: 'error', message: msg });
      notify({
        nature: 'pointage',
        tone: 'error',
        title: 'Échec du pointage QR',
        message: msg,
      });
    },
  });

  const handleQrScanned = useCallback(
    async (rawCode) => {
      setScannerOpen(false);
      const code = String(rawCode || '').trim();
      if (!code) return;
      setFeedback(null);

      const parsed = parseQrPayload(code);
      if (parsed.expired) {
        setFeedback({
          type: 'error',
          message: 'Ce QR Code signé a expiré. Demandez au RH ou régénérez le QR Code.',
        });
        return;
      }
      if (parsed.entreprise_id && targetEntId && String(parsed.entreprise_id) !== String(targetEntId)) {
        setFeedback({
          type: 'error',
          message: 'Ce QR Code appartient à une autre entreprise que celle sélectionnée.',
        });
        return;
      }

      setScannedQrValue(code);

      if (parsed.kind === 'enroll') {
        if (!parsed.employe_id) {
          setFeedback({ type: 'error', message: "QR Code d'inscription invalide." });
          return;
        }
        const mobilePlatform = getMobilePlatformName();
        if (mobilePlatform !== 'android' && mobilePlatform !== 'ios') {
          setFeedback({
            type: 'error',
            message: "L'enrôlement mobile est réservé aux smartphones Android ou iOS.",
          });
          return;
        }
        enrollMobileMutation.mutate({
          employeId: parsed.employe_id,
          entrepriseId: parsed.entreprise_id || targetEntId,
          matricule: parsed.matricule,
          saveLocal: true,
          payload: {
            device_id: deviceId,
<<<<<<< HEAD
            qr_token: parsed.raw || code,
=======
            qr_token: code,
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
            platform: mobilePlatform,
            entreprise_id: parsed.entreprise_id || targetEntId || undefined,
          },
        });
        return;
      }

      if (parsed.site_id) {
        setPointerSiteId(String(parsed.site_id));
        selectSite(String(parsed.site_id));
      }

      const siteFound =
        sites.find((s) => String(s.id) === String(parsed.site_id)) ||
        (parsed.site_id
          ? {
              id: parsed.site_id,
              entreprise_id: parsed.entreprise_id || targetEntId || undefined,
              nom: `Site #${parsed.site_id}`,
            }
          : null);

      if (!siteFound) {
        setFeedback({ type: 'error', message: 'QR Code de site non reconnu.' });
        return;
      }

      setFeedback({
        type: 'success',
        message: `QR du site « ${siteFound.nom} » scanné. Appuyez sur « Valider mon pointage » pour vérifier votre présence sur site.`,
      });
    },
    [
      deviceId,
      enrollMobileMutation,
      selectSite,
      sites,
      targetEntId,
    ]
  );

  const validateScannedQr = useCallback(
    (rawCode) => {
      const parsed = parseQrPayload(rawCode);
      if (parsed.expired) {
        return 'Ce QR Code signé a expiré. Demandez au RH de le régénérer.';
      }
      if (!parsed.valid || parsed.kind === 'unknown') {
        return "Ce QR Code n'est pas un QR TalentSphere valide.";
      }
      if (scannerMode === 'enroll' && parsed.kind !== 'enroll') {
        return 'Visez votre QR Code personnel fourni par les RH.';
      }
      if (scannerMode === 'clock' && parsed.kind !== 'clock') {
        return 'Visez le QR Code affiché sur le site.';
      }
      if (parsed.entreprise_id && targetEntId && String(parsed.entreprise_id) !== String(targetEntId)) {
        return 'Ce QR Code appartient à une autre entreprise.';
      }
      return null;
    },
    [scannerMode, targetEntId]
  );

  if (activeTab === 'pointages') {
    return <PointagesScreen defaultMethode="qrcode" />;
  }

  if (entreprises.isLoading || entreprises.isModulesLoading) {
    return <Loading />;
  }

  if (subscribedEnts.length === 0 && !hasSessionQrModule) {
    return (
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <QrCode size={22} color={colors.teal} />
          <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
            Module QR Code & Mobile
          </div>
        </div>
        <div style={{ fontSize: 14, color: colors.textMuted, lineHeight: '20px', marginBottom: 12 }}>
          {isGlobal ? (
            <>
              Aucune entreprise n&apos;a encore le module <strong>QR Code</strong> activé. Activez-le
              pour une entreprise cliente dans <strong>Administration &gt; Équipements &amp; Licences</strong>.
            </>
          ) : (
            <>
              Le module <strong>QR Code &amp; Mobile</strong> n&apos;est pas activé sur votre entreprise.
              Contactez votre administrateur pour l&apos;activer dans <strong>Équipements &amp; Licences</strong>.
            </>
          )}
        </div>
        {isGlobal && onNavigateAdmin && (
          <button
            type="button"
            className="btn"
            style={{ backgroundColor: colors.teal }}
            onClick={onNavigateAdmin}
          >
            Ouvrir Équipements & Licences
          </button>
        )}
      </Card>
    );
  }

  const handleSubmitPointer = async (e) => {
    e.preventDefault();
    setFeedback(null);

    if (isEnrollQr) {
      if (parsedQr.expired) {
        setFeedback({ type: 'error', message: 'Ce QR Code signé a expiré.' });
        return;
      }
      if (!parsedQr.employe_id) {
        setFeedback({ type: 'error', message: "QR Code d'enrôlement invalide." });
        return;
      }
      const mobilePlatform = getMobilePlatformName();
      if (mobilePlatform !== 'android' && mobilePlatform !== 'ios') {
        setFeedback({
          type: 'error',
          message: "L'enrôlement mobile est réservé aux smartphones Android ou iOS.",
        });
        return;
      }
      enrollMobileMutation.mutate({
        employeId: parsedQr.employe_id,
        entrepriseId: parsedQr.entreprise_id || targetEntId,
        matricule: parsedQr.matricule,
        saveLocal: true,
        payload: {
          device_id: deviceId,
<<<<<<< HEAD
          qr_token: parsedQr.raw || scannedQrValue.trim(),
=======
          qr_token: scannedQrValue.trim(),
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
          platform: mobilePlatform,
          entreprise_id: parsedQr.entreprise_id || targetEntId || undefined,
        },
      });
      return;
    }

    if (!matchedSite) {
      setFeedback({ type: 'error', message: 'Veuillez scanner le QR Code du site.' });
      return;
    }

    setCheckingLocation(true);
    try {
      const pos = await getBrowserPosition();
      const hasSiteCoords =
        matchedSite.latitude != null &&
        matchedSite.longitude != null &&
        matchedSite.latitude !== '' &&
        matchedSite.longitude !== '' &&
        Number.isFinite(Number(matchedSite.latitude)) &&
        Number.isFinite(Number(matchedSite.longitude));
      if (hasSiteCoords) {
        const dist = haversineDistanceMeters(
          pos.latitude,
          pos.longitude,
          matchedSite.latitude,
          matchedSite.longitude
        );
        const rayon = Number(matchedSite.rayon_metres) > 0 ? Number(matchedSite.rayon_metres) : 100;
        if (Number.isFinite(dist) && dist > rayon) {
          const msg = `Vous n'êtes pas sur site (${dist} m de ${matchedSite.nom}, rayon autorisé : ${rayon} m).`;
          setFeedback({ type: 'error', message: msg });
          notify({
            nature: 'pointage',
            tone: 'error',
            title: 'Pointage refusé (hors site)',
            message: msg,
          });
          return;
        }
      }

<<<<<<< HEAD
      let qrTokenToSend = parsedQr.raw || scannedQrValue.trim();
      if (!parsedQr.signed) {
        if (scannedQrValue.trim()) throw new Error("Ancien QR non signé. Demandez une nouvelle affiche.");
        qrTokenToSend = "";
=======
      let qrTokenToSend = scannedQrValue.trim();
      if (!qrTokenToSend) {
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
        try {
          const signedRes = await pointeusesApi.getSiteQrToken(matchedSite.id);
          qrTokenToSend = signedRes?.qr_token || '';
        } catch {
          qrTokenToSend = '';
        }
      }
<<<<<<< HEAD
      if (!qrTokenToSend) throw new Error("QR de site indisponible. Réessayez avant de pointer.");
=======
      if (!qrTokenToSend) qrTokenToSend = buildSiteQrPayload(matchedSite);
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c

      clockMutation.mutate({
        methode: 'qrcode',
        event_id: generateClockEventId(),
        site_id: matchedSite.id,
        employe_id: resolvedEmployeId,
        qr_token: qrTokenToSend,
        device_id: deviceId,
        type_pointage: typePointage,
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
        is_mocked: Boolean(pos.is_mocked),
      });
    } catch (geoErr) {
      setFeedback({
        type: 'error',
        message:
          geoErr?.message ||
          'Position GPS requise : activez la localisation pour vérifier que vous êtes sur site.',
      });
    } finally {
      setCheckingLocation(false);
    }
  };

  const copyPayload = async (txt) => {
    try {
      const link = buildUniversalQrUrl(txt, publicQrUrl);
      if (!link) throw new Error("Adresse Web HTTPS manquante.");
      await navigator.clipboard.writeText(link);
      setFeedback({ type: 'success', message: 'Lien Web du QR copié.' });
    } catch {
      setFeedback({ type: 'error', message: err?.message || 'Copie impossible' });
    }
  };

  const handleDownloadPoster = async (site, payload) => {
    try {
      await downloadSitePosterPdf({
        entrepriseNom,
        site,
        payload,
        publicBaseUrl: publicQrUrl,
      });
      setFeedback({ type: 'success', message: `Affiche PDF générée pour ${site.nom}.` });
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || "Impossible de générer l'affiche PDF." });
    }
  };

  const handlePrintPoster = async (site, payload) => {
    try {
      await printSitePosterHtml({
        entrepriseNom,
        site,
        payload,
        publicBaseUrl: publicQrUrl,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || "Impossible d'imprimer l'affiche." });
    }
  };

  const displayedSites = selectedSiteId
    ? sites.filter((s) => String(s.id) === String(selectedSiteId))
    : sites;

  const boundDeviceId =
    user?.mobile_device_id || user?.employe?.mobile_device_id || user?.device_id || null;
  const deviceMismatch = Boolean(
    isEmployee &&
      boundDeviceId &&
      deviceId &&
      String(boundDeviceId) !== String(deviceId) &&
      !enrolledInfo
  );

  const pairedRecentClocks = sortPairedSessions(
    pairPointagesIntoSessions(recentClocksQuery.data || []),
    recentSortKey,
    recentSortDir
  ).slice(0, 12);

  const handleRecentSortChange = (key) => {
    if (recentSortKey === key) {
      setRecentSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setRecentSortKey(key);
      setRecentSortDir('desc');
    }
  };

  return (
    <div>
      {feedback && (
        <div className={`toast-banner ${feedback.type === 'error' ? 'toast-error' : 'toast-success'}`}>
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {subscribedEnts.length > 0 && !isEmployee && (
        <ModuleScopeBar
          entreprises={subscribedEnts}
          allowAllEnts={false}
          showSite
          showDept={activeTab === 'enrolement_mobile'}
        />
      )}

      {activeTab === 'enrolement_mobile' && targetEntId && [ROLES.SUPERADMIN, ROLES.ADMIN, ROLES.RH].includes(user?.role) && (
        <QrRhInbox key={targetEntId} entrepriseId={targetEntId} siteId={selectedSiteId} />
      )}

      {(activeTab === 'sites_qr' || activeTab === 'enrolement_mobile') && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 12px',
            borderRadius: 10,
            backgroundColor: colors.surfaceMuted,
            border: `1px solid ${colors.border}`,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: colors.text, marginBottom: 4 }}>
            Lien Web universel encodé dans les QR Codes (Google Lens / Caméra téléphone)
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="input"
              type="url"
              placeholder="https://votre-site.example"
              value={publicQrUrlDraft}
              onChange={(e) => setPublicQrUrlDraft(e.target.value)}
              style={{ marginBottom: 0, flex: 1, minWidth: 200, padding: '8px 10px', fontSize: 13 }}
            />
            <button
              type="button"
              onClick={() => {
                const clean = setPublicQrBaseUrl(publicQrUrlDraft);
                if (!clean) {
                  setFeedback({ type: 'error', message: 'Indiquez l’adresse HTTPS du site Web de TalentSphere, sans paramètres.' });
                  return;
                }
                setPublicQrUrl(clean);
                setPublicQrUrlDraft(clean);
                setFeedback({ type: 'success', message: `Domaine QR mis à jour : ${clean}` });
              }}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: `1px solid ${colors.teal}`,
                backgroundColor: colors.teal,
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Appliquer
            </button>
          </div>
        </div>
      )}

      {activeTab === 'sites_qr' && (
        <>
          <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 12 }}>
            Affichez ou imprimez ce QR Code sur le site : les employés peuvent le scanner directement avec <strong>Google Lens</strong>, la <strong>caméra du téléphone</strong> ou l&apos;application TalentSphere pour pointer.
          </div>

          {sitesQuery.isLoading ? (
            <Loading />
          ) : displayedSites.length === 0 ? (
            <EmptyState message="Aucun site configuré pour cette entreprise" />
          ) : (
            displayedSites.map((site) => (
              <SiteQrCard
                key={site.id}
                site={site}
<<<<<<< HEAD
                publicBaseUrl={publicQrUrl}
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
                onDownloadPoster={handleDownloadPoster}
                onPrintPoster={handlePrintPoster}
                onCopy={copyPayload}
              />
            ))
          )}
        </>
      )}

      {activeTab === 'enrolement_mobile' && (
        <EmployeeMobileEnrollSection
          targetEntId={targetEntId}
          entrepriseNom={entrepriseNom}
          publicBaseUrl={publicQrUrl}
          selectedSiteId={selectedSiteId}
          selectedDeptId={selectedDeptId}
          allowedSiteSet={allowedSiteSet}
          deviceId={deviceId}
          enrollMutation={enrollMobileMutation}
          unlinkMutation={unlinkMobileMutation}
          onCopy={copyPayload}
          onFeedback={setFeedback}
        />
      )}

      {activeTab === 'pointer' && !canUsePhoneQrClockIn && (
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Smartphone size={18} color={colors.teal} />
            <span style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
              Pointage QR réservé au téléphone
            </span>
          </div>
          <div style={{ fontSize: 13, color: colors.textMuted, lineHeight: '19px' }}>
            Le scan et le pointage par QR Code s&apos;effectuent uniquement depuis un téléphone (iPhone ou Android). Depuis un ordinateur (Mac ou PC), utilisez les onglets <strong>QR Sites</strong>, <strong>Enrôlement Mobile</strong> et <strong>Pointages QR</strong>.
          </div>
        </Card>
      )}

      {activeTab === 'pointer' && canUsePhoneQrClockIn && (
        <>
          <Card>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Smartphone size={18} color={colors.teal} />
              <span style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
                {isEmployee ? 'Pointer par QR Code' : 'Application Employé — Pointage QR Code'}
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: colors.textMuted, marginBottom: 12 }}>
              Choisissez Entrée ou Sortie, scannez le QR Code du site puis appuyez sur « Valider mon pointage » pour vérifier votre présence sur site.
            </div>

            {enrolledInfo && !enrolledMatchesEnt ? (
              <div
                style={{
                  backgroundColor: colors.warningSoft,
                  border: `1px solid ${colors.warningBorder}`,
                  color: colors.warningText,
                  padding: 10,
                  borderRadius: 8,
                  marginBottom: 12,
                  fontSize: 12,
                }}
              >
                <strong>Entreprise différente :</strong> Ce téléphone est inscrit sur une autre entreprise. Scannez un QR Code d&apos;inscription de cette entreprise ou sélectionnez son entreprise d&apos;origine.
              </div>
            ) : enrolledInfo ? (
              <div
                style={{
                  backgroundColor: colors.tealSoft,
                  border: `1px solid ${colors.tealBorder}`,
                  color: colors.tealText,
                  padding: 10,
                  borderRadius: 8,
                  marginBottom: 12,
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Link2 size={15} />
                    <span>
                      Appareil lié :{' '}
                      <strong>
                        {enrolledInfo.nom || `Employé #${enrolledInfo.employe_id}`}
                      </strong>
                      {enrolledInfo.matricule ? ` (${enrolledInfo.matricule})` : ''}
                    </span>
                  </div>
                  {!confirmUnlinkLocal ? (
                    <button
                      type="button"
                      onClick={() => setConfirmUnlinkLocal(true)}
                      style={{
                        background: 'none',
                        border: `1px solid ${colors.tealBorder}`,
                        borderRadius: 6,
                        padding: '2px 8px',
                        fontSize: 11,
                        fontWeight: 700,
                        color: colors.tealText,
                        cursor: 'pointer',
                      }}
                    >
                      Délier
                    </button>
                  ) : (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setConfirmUnlinkLocal(false)}
                        style={{
                          background: colors.card,
                          border: `1px solid ${colors.border}`,
                          borderRadius: 6,
                          padding: '2px 8px',
                          fontSize: 11,
                          fontWeight: 600,
                          color: colors.text,
                          cursor: 'pointer',
                        }}
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        disabled={unlinkMobileMutation.isPending}
                        onClick={() => {
                          const targetEmpId = enrolledInfo?.employe_id || employeeSelfId;
                          if (targetEmpId) {
                            unlinkMobileMutation.mutate(targetEmpId);
                          } else {
                            saveEnrolledMobileInfo(null);
                            setEnrolledInfo(null);
                            setConfirmUnlinkLocal(false);
                          }
                        }}
                        style={{
                          background: colors.danger,
                          border: 'none',
                          borderRadius: 6,
                          padding: '2px 8px',
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#fff',
                          cursor: unlinkMobileMutation.isPending ? 'not-allowed' : 'pointer',
                          opacity: unlinkMobileMutation.isPending ? 0.7 : 1,
                        }}
                      >
                        {unlinkMobileMutation.isPending ? 'Dissociation...' : 'Confirmer'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : deviceMismatch ? (
              <div
                style={{
                  backgroundColor: colors.warningSoft,
                  border: `1px solid ${colors.warningBorder}`,
                  color: colors.warningText,
                  padding: 12,
                  borderRadius: 8,
                  marginBottom: 12,
                  fontSize: 12,
                  lineHeight: '18px',
                }}
              >
                <strong>Téléphone différent ou perdu ?</strong> Un autre téléphone (<code>{boundDeviceId}</code>) est actuellement associé à votre compte employé.
                <div style={{ marginTop: 4 }}>
                  Vous êtes bien connecté sur votre nouvel appareil (ID : <code>{deviceId}</code>). Pour activer le pointage sur celui-ci, demandez à votre responsable RH ou administrateur d&apos;ouvrir <strong>QR Code → Enrôlement Mobile → Dissocier téléphone</strong> afin de révoquer l&apos;ancien appareil, puis scannez votre QR personnel ici.
                </div>
              </div>
            ) : isEmployee ? (
              <div
                style={{
                  backgroundColor: colors.infoSoft,
                  border: `1px solid ${colors.infoBorder}`,
                  color: colors.infoText,
                  padding: 10,
                  borderRadius: 8,
                  marginBottom: 12,
                  fontSize: 12,
                }}
              >
                <strong>Session employé :</strong>{' '}
                {[user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || user?.email}.
                Appuyez ci-dessous pour scanner le QR Code affiché sur votre site.
              </div>
            ) : (
              <div
                style={{
                  backgroundColor: colors.warningSoft,
                  border: `1px solid ${colors.warningBorder}`,
                  color: colors.warningText,
                  padding: 10,
                  borderRadius: 8,
                  marginBottom: 12,
                  fontSize: 12,
                }}
              >
                <strong>Appareil non inscrit :</strong> Scannez d&apos;abord votre QR Code personnel fourni par les RH pour lier cet appareil.
              </div>
            )}

            <form onSubmit={handleSubmitPointer}>
              {/* Choix Entrée / Sortie mis en avant avant le scan */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                {[
                  ['entree', 'Entrée'],
                  ['sortie', 'Sortie'],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      manualTypeRef.current = true;
                      setTypePointage(k);
                    }}
                    style={{
                      flex: 1,
                      padding: 11,
                      borderRadius: 10,
                      border: `1px solid ${typePointage === k ? colors.teal : colors.border}`,
                      backgroundColor: typePointage === k ? colors.teal : colors.card,
                      color: typePointage === k ? '#fff' : colors.text,
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: 'pointer',
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* Boutons principaux de scan caméra */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    setScannerMode(enrolledInfo || isEmployee ? 'clock' : 'auto');
                    setScannerOpen(true);
                  }}
                  disabled={clockMutation.isPending || enrollMobileMutation.isPending}
                  style={{
                    flex: 1,
                    minWidth: 200,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '14px 16px',
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: colors.teal,
                    color: '#fff',
                    fontSize: 14.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Camera size={18} />
                  <span>
                    {clockMutation.isPending
                      ? 'Enregistrement en cours...'
                      : `Scanner le QR du site (${typePointage === 'sortie' ? 'Sortie' : 'Entrée'})`}
                  </span>
                </button>
                {(!enrolledInfo || !enrolledMatchesEnt) && (
                  <button
                    type="button"
                    onClick={() => {
                      setScannerMode('enroll');
                      setScannerOpen(true);
                    }}
                    style={{
                      flex: isEmployee ? '0 1 auto' : 1,
                      minWidth: 180,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: `1px solid ${colors.primary}`,
                      backgroundColor: isEmployee ? colors.card : colors.primary,
                      color: isEmployee ? colors.primary : '#fff',
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Link2 size={16} />
                    <span>Lier mon appareil (QR RH)</span>
                  </button>
                )}
              </div>

              {matchedSite && !isEnrollQr && (scannedQrValue || showManualFallback) && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    marginBottom: 10,
                    backgroundColor: colors.tealSoft,
                    border: `1px solid ${colors.tealBorder}`,
                    fontSize: 13,
                    color: colors.tealText,
                  }}
                >
                  <strong>Site détecté :</strong> {matchedSite.nom}
                  <div style={{ fontSize: 11.5, marginTop: 3 }}>
                    Appuyez sur « Valider mon pointage » ci-dessous pour vérifier votre position sur site.
                  </div>
                </div>
              )}

              {(Boolean(scannedQrValue) || showManualFallback) && (
                <button
                  type="submit"
                  className="btn"
                  style={{ backgroundColor: colors.primary, marginBottom: 6 }}
                  disabled={checkingLocation || clockMutation.isPending || enrollMobileMutation.isPending}
                >
                  {checkingLocation ? (
                    'Vérification de votre position...'
                  ) : clockMutation.isPending || enrollMobileMutation.isPending ? (
                    <span className="spinner-sm" />
                  ) : (
                    `Valider mon pointage (${typePointage === 'sortie' ? 'Sortie' : 'Entrée'})`
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowManualFallback((v) => !v)}
                style={{
                  marginTop: 8,
                  background: 'none',
                  border: 'none',
                  color: colors.textMuted,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {showManualFallback ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                <span>Options avancées / saisie manuelle</span>
              </button>

              {showManualFallback && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${colors.border}` }}>
                  <div
                    style={{
                      backgroundColor: colors.background,
                      padding: 8,
                      borderRadius: 8,
                      marginBottom: 8,
                      fontSize: 11.5,
                      color: colors.textMuted,
                    }}
                  >
                    <strong>ID appareil :</strong> <code>{deviceId}</code>
                  </div>
                  {sites.length > 0 && (
                    <select
                      className="input"
                      value={pointerSiteId}
                      onChange={(e) => {
                        const sid = e.target.value;
                        setPointerSiteId(sid);
                        selectSite(sid);
                        setScannedQrValue('');
                      }}
                      style={{ marginBottom: 8 }}
                    >
                      <option value="">Choisir le site...</option>
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nom}
                        </option>
                      ))}
                    </select>
                  )}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      placeholder="Coller un code QR (TSEMP|... ou TSQR|...)"
                      value={scannedQrValue}
                      onChange={(e) => setScannedQrValue(e.target.value)}
                      style={{ marginBottom: 0, flex: 1 }}
                    />
                    {isEnrollQr && (
                      <button
                        type="button"
                        className="btn"
                        style={{ width: 'auto', backgroundColor: colors.info, padding: '0 14px' }}
                        onClick={() => handleQrScanned(scannedQrValue)}
                      >
                        Inscrire
                      </button>
                    )}
                  </div>
                </div>
              )}
            </form>
          </Card>

          {offlineQueue.length > 0 && (
            <Card style={{ marginTop: 12, backgroundColor: colors.warningSoft, border: `1px solid ${colors.warningBorder}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: colors.warningText, fontVariantNumeric: 'tabular-nums' }}>
                    {offlineQueue.length} pointage(s) QR en attente hors ligne
                  </div>
                  <div style={{ fontSize: 12, color: colors.warningText, marginTop: 2 }}>
                    Dernier : {offlineQueue[offlineQueue.length - 1]?.site_nom || 'Site'} ·{' '}
                    {formatClockTime(offlineQueue[offlineQueue.length - 1]?.queued_at)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => flushOfflineQueue({ silent: false })}
                  disabled={syncingOffline}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 12px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: colors.warning,
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: syncingOffline ? 'wait' : 'pointer',
                  }}
                >
                  <RefreshCw size={13} />
                  <span>{syncingOffline ? 'Synchronisation...' : 'Synchroniser'}</span>
                </button>
              </div>
            </Card>
          )}

          <Card style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Clock size={16} color={colors.teal} />
              <span style={{ fontSize: 14.5, fontWeight: 700, color: colors.text }}>
                Derniers pointages QR (Entrée / Sortie)
              </span>
            </div>
            {recentClocksQuery.isLoading ? (
              <div style={{ fontSize: 12.5, color: colors.textMuted }}>Chargement...</div>
            ) : (
              <PairedPointagesTable
                sessions={pairedRecentClocks}
                showEmployee={!isEmployee}
                sortKey={recentSortKey}
                sortDir={recentSortDir}
                onSortChange={handleRecentSortChange}
                emptyMessage="Aucun pointage QR récent enregistré."
              />
            )}
          </Card>
        </>
      )}

      <QrCameraScannerModal
        open={scannerOpen}
        title={
          scannerMode === 'enroll'
            ? "Scanner le QR Code d'inscription"
            : scannerMode === 'clock'
              ? 'Scanner le QR Code du site'
              : 'Scanner un QR Code TalentSphere'
        }
        subtitle={
          scannerMode === 'enroll'
            ? "Visez le QR Code personnel généré sur l'écran des RH pour lier ce téléphone."
            : 'Visez le QR Code affiché sur le site pour enregistrer votre pointage.'
        }
        validateCode={validateScannedQr}
        onScan={handleQrScanned}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}

function EmployeeMobileEnrollSection({
  targetEntId,
  entrepriseNom,
  publicBaseUrl,
  selectedSiteId,
  selectedDeptId,
  allowedSiteSet,
  deviceId,
  enrollMutation,
  unlinkMutation,
  onCopy,
  onFeedback,
}) {
  const canUsePhoneQrClockIn = isMobilePhoneDevice();
  const [empSearch, setEmpSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('tous');
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [confirmUnlinkEmpId, setConfirmUnlinkEmpId] = useState(null);

  useEffect(() => {
    setSelectedEmp(null);
    setConfirmUnlinkEmpId(null);
  }, [targetEntId, selectedSiteId, selectedDeptId]);

  const empQuery = useQuery({
    queryKey: ['mobile-enroll-emps', targetEntId, selectedSiteId, selectedDeptId],
    queryFn: () =>
      employesApi.list({
        entreprise_id: targetEntId || undefined,
        site_id: selectedSiteId || undefined,
        departement_id: selectedDeptId || undefined,
        limit: 500,
      }),
    enabled: Boolean(targetEntId),
  });

  const emps = empQuery.data || [];
  const scopedEmps = emps.filter((e) => {
    if (allowedSiteSet && (!e.site_id || !allowedSiteSet.has(String(e.site_id)))) {
      return false;
    }
    if (selectedSiteId && e.site_id && String(e.site_id) !== String(selectedSiteId)) {
      return false;
    }
    if (selectedDeptId && e.departement_id && String(e.departement_id) !== String(selectedDeptId)) {
      return false;
    }
    return true;
  });

  const boundCount = scopedEmps.filter((e) => Boolean(e.mobile_device_id || e.device_id)).length;
  const unboundCount = scopedEmps.length - boundCount;

  const filtered = scopedEmps.filter((e) => {
    const isBound = Boolean(e.mobile_device_id || e.device_id);
    if (statusFilter === 'inscrits' && !isBound) return false;
    if (statusFilter === 'non_inscrits' && isBound) return false;
    if (!empSearch.trim()) return true;
    const q = empSearch.toLowerCase();
    const hay = `${e.prenom || ''} ${e.nom || ''} ${e.matricule || ''} ${e.poste || ''}`.toLowerCase();
    return hay.includes(q);
  });

  const selectedEmpQrQuery = useQuery({
    queryKey: ['emp-qr-token', selectedEmp?.id],
    queryFn: () => employesApi.getQrToken(selectedEmp.id),
    enabled: Boolean(selectedEmp?.id),
    staleTime: 60 * 60 * 1000,
  });

  const empQrPayload = selectedEmp
<<<<<<< HEAD
    ? (Date.parse(selectedEmpQrQuery.data?.expires_at) > Date.now() ? selectedEmpQrQuery.data?.qr_token : "")
    : '';
  const empQrUrl = empQrPayload ? buildUniversalQrUrl(empQrPayload, publicBaseUrl) : '';
=======
    ? selectedEmpQrQuery.data?.qr_token || buildEmployeeEnrollQrPayload(selectedEmp, targetEntId)
    : '';
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const empQrExpiresAt = selectedEmpQrQuery.data?.expires_at || null;

  return (
    <div>
      <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 10 }}>
<<<<<<< HEAD
        Sélectionnez un employé pour afficher son <strong>QR Code d&apos;inscription signé</strong>. L&apos;employé peut le scanner avec <strong>Google Lens</strong>, sa <strong>caméra</strong> ou l&apos;application TalentSphere pour lier son smartphone.
=======
        Sélectionnez un employé pour afficher son <strong>QR Code d&apos;inscription signé</strong>. L&apos;employé ouvre son application mobile et scanne ce QR Code avec sa caméra pour lier son smartphone sans consommer de minutes MQTT.
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
      </div>

      <input
        className="input"
        placeholder="Rechercher par nom, matricule ou poste..."
        value={empSearch}
        onChange={(e) => setEmpSearch(e.target.value)}
        style={{ marginBottom: 10 }}
      />

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {[
          { id: 'tous', label: `Tous (${scopedEmps.length})` },
          { id: 'inscrits', label: `Inscrits (${boundCount})` },
          { id: 'non_inscrits', label: `Non inscrits (${unboundCount})` },
        ].map((chip) => {
          const active = statusFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              style={{
                padding: '6px 11px',
                borderRadius: 8,
                border: `1px solid ${active ? colors.teal : colors.border}`,
                backgroundColor: active ? colors.teal : colors.card,
                color: active ? '#fff' : colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {empQuery.isLoading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState message="Aucun employé trouvé pour cette sélection" />
      ) : (
        filtered.map((emp) => {
          const isSelected = selectedEmp?.id === emp.id;
          const isBound = Boolean(emp.mobile_device_id || emp.device_id);
          return (
            <Card
              key={emp.id}
              style={{
                marginBottom: 10,
                border: isSelected ? `2px solid ${colors.teal}` : `1px solid ${colors.border}`,
                cursor: 'pointer',
              }}
              onClick={() => {
                setSelectedEmp(isSelected ? null : emp);
                setConfirmUnlinkEmpId(null);
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: colors.text }}>
                    {[emp.prenom, emp.nom].filter(Boolean).join(' ')}
                  </div>
                  <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                    {[emp.matricule ? `Matricule : ${emp.matricule}` : null, emp.poste || null].filter(Boolean).join(' • ') || 'Employé'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {isBound && <Badge label="Téléphone inscrit" tone="success" />}
                  <Badge label={isSelected ? 'QR affiché' : 'Afficher QR'} tone={isSelected ? 'success' : 'neutral'} />
                </div>
              </div>

              {isSelected && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${colors.border}`, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                  {empQrUrl ? <RealQrCode value={empQrUrl} size={156} level="M" /> : <span role="status">QR indisponible : vérifiez le lien Web HTTPS ou régénérez le code.</span>}
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontSize: 13, fontWeight: '700', color: colors.teal, marginBottom: 4 }}>
                      QR Code personnel à scanner par l&apos;employé
                    </div>
                    <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 6, lineHeight: '18px' }}>
<<<<<<< HEAD
                      Demandez à {[emp.prenom, emp.nom].filter(Boolean).join(' ')} de scanner ce QR Code depuis <strong>Google Lens</strong>, la caméra du téléphone ou TalentSphere.
=======
                      Demandez à {[emp.prenom, emp.nom].filter(Boolean).join(' ')} de scanner ce QR Code depuis son application mobile (onglet <strong>Pointer → Lier mon appareil</strong>).
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
                    </div>
                    {empQrExpiresAt && (
                      <div style={{ fontSize: 11, color: colors.tealText, marginBottom: 6 }}>
                        Jeton HMAC signé valide jusqu&apos;à {formatClockTime(empQrExpiresAt)}
                      </div>
                    )}
                    {isBound && (
                      <div style={{ fontSize: 11, color: colors.successText, marginBottom: 8 }}>
                        Appareil enregistré : <code>{emp.mobile_device_id || emp.device_id}</code>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          selectedEmpQrQuery.refetch();
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.card,
                          color: colors.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <RefreshCw size={12} />
                        <span>{selectedEmpQrQuery.isFetching ? 'Actualisation...' : 'Régénérer'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          try {
                            if (!empQrPayload) throw new Error("QR indisponible. Régénérez-le.");
                            await downloadEmployeeEnrollPdf({ entrepriseNom, emp, payload: empQrPayload, publicBaseUrl });
                            onFeedback?.({ type: 'success', message: `Carte PDF téléchargée pour ${[emp.prenom, emp.nom].filter(Boolean).join(' ')}.` });
                          } catch (err) {
                            onFeedback?.({ type: 'error', message: err?.message || 'Erreur lors du téléchargement PDF.' });
                          }
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: 'none',
                          backgroundColor: colors.teal,
                          color: '#fff',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <FileDown size={12} />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          try {
                            if (!empQrPayload) throw new Error("QR indisponible. Régénérez-le.");
                            await printEmployeeEnrollCard({ entrepriseNom, emp, payload: empQrPayload, publicBaseUrl });
                          } catch (err) {
                            onFeedback?.({ type: 'error', message: err?.message || "Impossible d'imprimer la carte QR." });
                          }
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: `1px solid ${colors.tealBorder}`,
                          backgroundColor: colors.tealSoft,
                          color: colors.tealText,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Printer size={12} />
                        <span>Imprimer</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopy(empQrPayload);
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.surfaceMuted,
                          color: colors.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Copy size={12} />
                        <span>Copier code secours</span>
                      </button>
                      {canUsePhoneQrClockIn ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={enrollMutation.isPending}
                          style={{ width: 'auto', backgroundColor: colors.teal, padding: '6px 12px', fontSize: 12 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            const mobilePlatform = getMobilePlatformName();
                            if (mobilePlatform !== 'android' && mobilePlatform !== 'ios') return;
                            enrollMutation.mutate({
                              employeId: emp.id,
                              entrepriseId: targetEntId,
                              matricule: emp.matricule,
                              nom: [emp.prenom, emp.nom].filter(Boolean).join(' '),
                              saveLocal: true,
                              payload: {
                                device_id: deviceId,
                                qr_token: empQrPayload,
                                platform: mobilePlatform,
                                entreprise_id: targetEntId || undefined,
                              },
                            });
                          }}
                        >
                          {enrollMutation.isPending ? 'Inscription...' : 'Inscrire cet appareil (test)'}
                        </button>
                      ) : null}
                      {isBound && (
                        confirmUnlinkEmpId === emp.id ? (
                          <div
                            style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => setConfirmUnlinkEmpId(null)}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 6,
                                border: `1px solid ${colors.border}`,
                                backgroundColor: colors.surfaceMuted,
                                color: colors.text,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Annuler
                            </button>
                            <button
                              type="button"
                              disabled={unlinkMutation.isPending}
                              onClick={() => {
                                unlinkMutation.mutate(emp);
                                setConfirmUnlinkEmpId(null);
                              }}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 6,
                                border: 'none',
                                backgroundColor: colors.danger,
                                color: '#fff',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Confirmer déliaison
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmUnlinkEmpId(emp.id);
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '6px 10px',
                              borderRadius: 6,
                              border: `1px solid ${colors.danger}`,
                              backgroundColor: colors.dangerSoft,
                              color: colors.dangerText,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <Unlink size={12} />
                            <span>Dissocier téléphone</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}

<<<<<<< HEAD
function SiteQrCard({ site, publicBaseUrl, onDownloadPoster, onPrintPoster, onCopy }) {
=======
function SiteQrCard({ site, onDownloadPoster, onPrintPoster, onCopy }) {
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const qrQuery = useQuery({
    queryKey: ['site-qr-token', site.id],
    queryFn: () => pointeusesApi.getSiteQrToken(site.id),
    enabled: Boolean(site?.id),
    staleTime: 60 * 60 * 1000,
  });
<<<<<<< HEAD
  const payload = Date.parse(qrQuery.data?.expires_at) > Date.now() ? qrQuery.data?.qr_token || "" : "";
  const qrUrl = payload ? buildUniversalQrUrl(payload, publicBaseUrl) : "";
  const expiresAt = qrQuery.data?.expires_at || null;
  const isSigned = Boolean(payload);
=======
  const payload = qrQuery.data?.qr_token || buildSiteQrPayload(site);
  const expiresAt = qrQuery.data?.expires_at || null;
  const isSigned = Boolean(qrQuery.data?.qr_token);
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const hasGps =
    site.latitude != null &&
    site.longitude != null &&
    site.latitude !== '' &&
    site.longitude !== '' &&
    Number.isFinite(Number(site.latitude)) &&
    Number.isFinite(Number(site.longitude));

  return (
    <Card style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
<<<<<<< HEAD
        {qrUrl ? <RealQrCode value={qrUrl} size={140} level="M" /> : <span role="status">QR indisponible : vérifiez le lien Web HTTPS ou actualisez le code.</span>}
=======
        <RealQrCode value={payload} size={140} />
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>{site.nom}</div>
          <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
            {site.adresse || site.ville || 'Site'}
          </div>
          <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Badge
              label={
                isSigned && expiresAt
                  ? `QR signé (exp. ${formatClockTime(expiresAt)})`
<<<<<<< HEAD
                  : 'QR indisponible'
              }
              tone={isSigned ? "success" : "warning"}
=======
                  : 'QR Code actif'
              }
              tone="success"
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
            />
            {!hasGps && <Badge label="GPS non configuré" tone="warning" />}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button
              type="button"
              onClick={() => qrQuery.refetch()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 6,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={12} />
              <span>{qrQuery.isFetching ? 'Actualisation...' : 'Régénérer'}</span>
            </button>
            <button
              type="button"
<<<<<<< HEAD
              disabled={!qrUrl}
          onClick={() => qrUrl && onDownloadPoster(site, payload)}
=======
              onClick={() => onDownloadPoster(site, payload)}
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 11px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: colors.teal,
                color: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <FileDown size={13} />
              <span>Affiche PDF</span>
            </button>
            <button
              type="button"
<<<<<<< HEAD
              disabled={!qrUrl}
          onClick={() => qrUrl && onPrintPoster(site, payload)}
=======
              onClick={() => onPrintPoster(site, payload)}
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 11px',
                borderRadius: 6,
                border: `1px solid ${colors.tealBorder}`,
                backgroundColor: colors.tealSoft,
                color: colors.tealText,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Printer size={13} />
              <span>Imprimer</span>
            </button>
            <button
              type="button"
<<<<<<< HEAD
              disabled={!qrUrl}
              onClick={() => qrUrl && onCopy(payload)}
=======
              onClick={() => onCopy(payload)}
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 6,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Copy size={12} />
              <span>Copier code secours</span>
            </button>
          </div>
        </div>
      </div>
    </Card>
  );
}
