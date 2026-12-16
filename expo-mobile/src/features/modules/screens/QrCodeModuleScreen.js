import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  RefreshControl,
  AppState,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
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
import QrCameraScannerModal from '../../../components/QrCameraScannerModal';
import PairedPointagesTable from '../../../components/PairedPointagesTable';
import {
  pairPointagesIntoSessions,
  sortPairedSessions,
} from '../../../utils/pointagePairing';
import { generateQrMatrix } from '../../../utils/qrMatrix';
import {
  DEFAULT_PUBLIC_QR_URL,
  getPublicQrBaseUrl,
  setPublicQrBaseUrl,
  buildUniversalQrUrl,
  getOrCreateDeviceId,
  getMobilePosition,
  haversineDistanceMeters,
  buildSiteQrPayload,
  buildEmployeeEnrollQrPayload,
  parseQrPayload,
  getEnrolledMobileInfo,
  saveEnrolledMobileInfo,
  getOfflineClockQueue,
  enqueueOfflineClock,
  removeOfflineClockById,
  generateClockEventId,
} from '../../../utils/deviceGeo';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { Loading, EmptyState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { escapeHtml, printHtmlDocument, exportHtmlToPDF } from '../../../utils/exportReports';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

function buildQrSvgMarkup(payload, width = 280) {
  let matrix = [];
  try {
    matrix = generateQrMatrix(payload) || [];
  } catch {
    matrix = [];
  }
  const size = matrix.length;
  const rects = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (matrix[r][c]) {
        rects.push(`<rect x="${c + 4}" y="${r + 4}" width="1" height="1" fill="#111827"/>`);
      }
    }
  }
  const total = size + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${width}" height="${width}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#fff"/>${rects.join('')}</svg>`;
}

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

function buildSitePosterHtml({ entrepriseNom, site, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl) || payload;
  const svg = buildQrSvgMarkup(qrContent, 280);
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: A4 portrait; margin: 16mm; }
          body { font-family: Helvetica, Arial, sans-serif; color: #0F172A; text-align: center; margin: 0; }
          .banner { background: #0D9488; color: #fff; padding: 16px; border-radius: 10px; font-size: 20px; font-weight: bold; margin-bottom: 24px; }
          .ent { font-size: 14px; color: #475569; margin-bottom: 6px; }
          .site { font-size: 26px; font-weight: bold; margin: 0 0 6px; }
          .addr { font-size: 13px; color: #64748B; margin-bottom: 24px; }
          .box { display: inline-block; padding: 18px; border: 2px solid #E2E8F0; border-radius: 16px; background: #fff; margin-bottom: 24px; }
          .hint { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
          .meta { font-size: 11px; color: #64748B; margin-top: 6px; word-break: break-all; }
        </style>
      </head>
      <body>
        <div class="banner">TalentSphere • Borne de pointage QR</div>
        ${entrepriseNom ? `<div class="ent">${escapeHtml(entrepriseNom)}</div>` : ''}
        <div class="site">${escapeHtml(site.nom || 'Site')}</div>
        ${site.adresse || site.ville ? `<div class="addr">${escapeHtml(site.adresse || site.ville)}</div>` : '<div class="addr"></div>'}
        <div class="box">${svg}</div>
        <div class="hint">Scannez avec Google Lens, la caméra du téléphone ou l’application employé</div>
        <div class="meta">Lien direct : ${escapeHtml(qrContent)}</div>
        <div class="meta">Code secours : ${escapeHtml(payload)}</div>
      </body>
    </html>
  `;
}

async function exportSitePosterPdfMobile({ entrepriseNom, site, payload, publicBaseUrl }) {
  const html = buildSitePosterHtml({ entrepriseNom, site, payload, publicBaseUrl });
  await exportHtmlToPDF({ html, filename: `affiche-qr-${site.id || 'site'}.pdf` });
}

async function printSitePosterMobile({ entrepriseNom, site, payload, publicBaseUrl }) {
  const html = buildSitePosterHtml({ entrepriseNom, site, payload, publicBaseUrl });
  await printHtmlDocument(html);
}

function buildEmployeeEnrollHtml({ entrepriseNom, emp, payload, publicBaseUrl }) {
  const qrContent = buildUniversalQrUrl(payload, publicBaseUrl) || payload;
  const svg = buildQrSvgMarkup(qrContent, 260);
  const fullName = [emp?.prenom, emp?.nom].filter(Boolean).join(' ') || `Employé #${emp?.id || ''}`;
  const subParts = [emp?.matricule ? `Matricule : ${emp.matricule}` : null, emp?.poste || null].filter(Boolean);
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: A4 portrait; margin: 16mm; }
          body { font-family: Helvetica, Arial, sans-serif; color: #0F172A; text-align: center; margin: 0; }
          .banner { background: #1E6FEB; color: #fff; padding: 16px; border-radius: 10px; font-size: 19px; font-weight: bold; margin-bottom: 24px; }
          .ent { font-size: 14px; color: #475569; margin-bottom: 6px; }
          .emp { font-size: 25px; font-weight: bold; margin: 0 0 6px; }
          .sub { font-size: 13px; color: #64748B; margin-bottom: 22px; }
          .box { display: inline-block; padding: 18px; border: 2px solid #E2E8F0; border-radius: 16px; background: #fff; margin-bottom: 22px; }
          .hint { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
          .meta { font-size: 11px; color: #64748B; margin-top: 6px; word-break: break-all; }
        </style>
      </head>
      <body>
        <div class="banner">TalentSphere • Enrôlement mobile personnel</div>
        ${entrepriseNom ? `<div class="ent">${escapeHtml(entrepriseNom)}</div>` : ''}
        <div class="emp">${escapeHtml(fullName)}</div>
        ${subParts.length > 0 ? `<div class="sub">${escapeHtml(subParts.join(' • '))}</div>` : '<div class="sub"></div>'}
        <div class="box">${svg}</div>
        <div class="hint">Scannez ce QR personnel avec Google Lens, la caméra du téléphone ou l’app employé</div>
        <div class="meta">Lien direct : ${escapeHtml(qrContent)}</div>
        <div class="meta">Code secours : ${escapeHtml(payload)}</div>
      </body>
    </html>
  `;
}

async function exportEmployeeEnrollPdfMobile({ entrepriseNom, emp, payload, publicBaseUrl }) {
  const html = buildEmployeeEnrollHtml({ entrepriseNom, emp, payload, publicBaseUrl });
  await exportHtmlToPDF({ html, filename: `qr-enrolement-${emp?.id || 'employe'}.pdf` });
}

async function printEmployeeEnrollMobile({ entrepriseNom, emp, payload, publicBaseUrl }) {
  const html = buildEmployeeEnrollHtml({ entrepriseNom, emp, payload, publicBaseUrl });
  await printHtmlDocument(html);
}

function QrMatrixMobile({ value, targetSize = 132 }) {
  const s = useThemeStyles(makeSForTheme);
  const matrix = useMemo(() => {
    try {
      return generateQrMatrix(value);
    } catch {
      return null;
    }
  }, [value]);
  if (!matrix || matrix.length === 0) {
    return (
      <Text style={{ fontSize: 11, color: colors.dangerText, textAlign: 'center' }}>
        Contenu QR trop long
      </Text>
    );
  }
  const cellSize = Math.max(3, Math.floor(targetSize / (matrix.length + 8)));

  return (
    <View style={[s.qrBox, { padding: cellSize * 4 }]}>
      {matrix.map((row, ri) => (
        <View key={ri} style={{ flexDirection: 'row' }}>
          {row.map((on, ci) => (
            <View
              key={ci}
              style={{
                width: cellSize,
                height: cellSize,
                backgroundColor: on ? '#111827' : '#FFFFFF',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export default function QrCodeModuleScreen({ activeTab = 'sites_qr', onNavigateAdmin }) {
  const s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const { user, modules: sessionModules = [], refreshProfile } = useAuth();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );
  const { width } = useWindowDimensions();
  const siteQrSize = width < 380 ? 104 : 120;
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
  const [deviceId, setDeviceId] = useState('TSDEV-INIT');
  const [enrolledInfo, setEnrolledInfo] = useState(null);
  const [offlineQueue, setOfflineQueue] = useState([]);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [checkingLocation, setCheckingLocation] = useState(false);
  const [publicQrUrl, setPublicQrUrlState] = useState(DEFAULT_PUBLIC_QR_URL);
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
    getOrCreateDeviceId().then(setDeviceId);
    getEnrolledMobileInfo().then(setEnrolledInfo);
    getOfflineClockQueue().then(setOfflineQueue);
    getPublicQrBaseUrl().then(setPublicQrUrlState);
  }, []);

  useEffect(() => {
    if (enrolledInfo || !deviceId || deviceId === 'TSDEV-INIT' || justUnlinkedRef.current) return undefined;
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
          await saveEnrolledMobileInfo(restored);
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
          await saveEnrolledMobileInfo(restored);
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
        (st) => !allowedSiteSet || allowedSiteSet.has(String(st.id))
      ),
    [sitesQuery.data, allowedSiteSet]
  );

  useEffect(() => {
    if (selectedSiteId && sites.some((st) => String(st.id) === String(selectedSiteId))) {
      setPointerSiteId(String(selectedSiteId));
    } else if (sites.length > 0 && !sites.some((st) => String(st.id) === String(pointerSiteId))) {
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
    sites.find((st) => String(st.id) === String((!isEnrollQr && parsedQr.site_id) || pointerSiteId)) ||
    scannedSiteFallback ||
    sites.find((st) => String(st.id) === String(pointerSiteId));

  const enrollMobileMutation = useMutation({
    mutationFn: ({ employeId, payload }) => employesApi.enrollMobile(employeId, payload),
    onSuccess: async (res, vars) => {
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
        await saveEnrolledMobileInfo(nextInfo);
        setEnrolledInfo(nextInfo);
      }
      setScannedQrValue('');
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
          ? "La route POST /api/employes/:id/enroll-mobile n'est pas encore active sur le serveur."
          : err.message;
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
    onSuccess: async (_, emp) => {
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
        await saveEnrolledMobileInfo(null);
        setEnrolledInfo(null);
      }
      refreshProfile?.().catch(() => {});
      Alert.alert(
        'Téléphone dissocié',
        'L’employé peut désormais scanner son QR personnel depuis son nouveau téléphone.'
      );
    },
    onError: (err) => {
      const msg =
        err?.status === 403 && isEmployee
          ? "Seul un responsable RH ou administrateur peut révoquer un téléphone lié (sécurité anti-fraude). Contactez votre RH pour changer d'appareil."
          : err.message || 'Impossible de dissocier cet appareil';
      Alert.alert('Dissociation impossible', msg);
    },
  });

  const isTransientOfflineError = (err) =>
    !err?.status || err.status >= 500 || err.code === 'ECONNABORTED';

  const flushOfflineQueue = useCallback(
    async ({ silent = false } = {}) => {
      const current = await getOfflineClockQueue();
      setOfflineQueue(current);
      if (current.length === 0 || syncingOffline) return;
      setSyncingOffline(true);
      let synced = 0;
      let stoppedOffline = false;
      try {
        for (const item of current) {
          try {
            await pointagesApi.pointageMobile(item.payload);
            const next = await removeOfflineClockById(item.id);
            setOfflineQueue(next);
            synced += 1;
          } catch (err) {
            if (isTransientOfflineError(err)) {
              stoppedOffline = true;
              break;
            }
            if (err.status !== 404) {
              const next = await removeOfflineClockById(item.id);
              setOfflineQueue(next);
            }
          }
        }
        if (synced > 0) {
          qc.invalidateQueries({ queryKey: ['qr-recent-clocks'] });
          qc.invalidateQueries({ queryKey: ['pointages'] });
          qc.invalidateQueries({ queryKey: ['presences'] });
          if (!silent) {
            Alert.alert('Synchronisé', `${synced} pointage(s) QR hors ligne envoyé(s).`);
          }
        } else if (!silent && stoppedOffline) {
          Alert.alert(
            'Hors ligne',
            'Serveur toujours injoignable. Vos pointages restent sauvegardés localement.'
          );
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
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        flushOfflineQueue({ silent: true });
      }
    });
    return () => sub?.remove?.();
  }, [activeTab, flushOfflineQueue]);

  const clockMutation = useMutation({
    mutationFn: (payload) => pointagesApi.pointageMobile(payload),
    onSuccess: async (res) => {
      qc.invalidateQueries({ queryKey: ['qr-recent-clocks'] });
      qc.invalidateQueries({ queryKey: ['pointages'] });
      qc.invalidateQueries({ queryKey: ['presences'] });
      setScannedQrValue('');
      markLocalEntityMutation('pointage');
      if (!enrolledInfo && res?.employe?.id) {
        const restored = {
          employe_id: res.employe.id,
          entreprise_id: res.employe.entreprise_id || targetEntId,
          matricule: res.employe.matricule || '',
          nom: [res.employe.prenom, res.employe.nom].filter(Boolean).join(' '),
          device_id: deviceId,
          enrolled_at: new Date().toISOString(),
        };
        await saveEnrolledMobileInfo(restored);
        setEnrolledInfo(restored);
      }
      const isLate = Boolean(res?.en_retard || res?.retard_minutes > 0 || res?.statut_presence === 'retard');
      const okMsg =
        res?.message ||
        (matchedSite?.nom
          ? `Pointage (${typePointage}) validé sur ${matchedSite.nom}.`
          : `Pointage (${typePointage}) validé sur site.`);
      Alert.alert(isLate ? 'Pointage enregistré (Retard)' : 'Pointage validé', okMsg);
      notify({
        nature: isLate ? 'retard' : 'pointage',
        tone: isLate ? 'warning' : 'success',
        title: isLate ? `Pointage QR en retard (${typePointage})` : `Pointage QR validé (${typePointage})`,
        message: matchedSite?.nom || okMsg,
      });
    },
    onError: async (err, payload) => {
      if (isTransientOfflineError(err)) {
        const queued = await enqueueOfflineClock({
          site_nom: matchedSite?.nom || 'Site',
          payload: { ...payload, horodatage: payload?.horodatage || new Date().toISOString() },
        });
        setOfflineQueue(queued);
        Alert.alert(
          'Pointage sauvegardé hors ligne',
          'Connexion indisponible. Ce pointage QR a été enregistré sur votre téléphone et sera synchronisé dès que le réseau reviendra.'
        );
        notify({
          nature: 'pointage',
          tone: 'warning',
          title: 'Pointage QR sauvegardé hors ligne',
          message: matchedSite?.nom || 'En attente de synchronisation',
        });
        return;
      }
      const msg =
        err.status === 404
          ? "La route POST /api/pointages/mobile n'est pas encore active sur le serveur."
          : err.message;
      Alert.alert('Pointage refusé', msg);
      notify({
        nature: 'pointage',
        tone: 'error',
        title: 'Pointage QR refusé',
        message: msg,
      });
    },
  });

  const handleQrScanned = useCallback(
    async (rawCode) => {
      setScannerOpen(false);
      const code = String(rawCode || '').trim();
      if (!code) return;

      const parsed = parseQrPayload(code);
      if (parsed.expired) {
        Alert.alert(
          'QR Code expiré',
          'Ce QR Code signé a expiré. Demandez au RH ou rafraîchissez le QR Code.'
        );
        return;
      }
      if (parsed.entreprise_id && targetEntId && String(parsed.entreprise_id) !== String(targetEntId)) {
        Alert.alert(
          'Entreprise différente',
          'Ce QR Code appartient à une autre entreprise que celle sélectionnée.'
        );
        return;
      }

      setScannedQrValue(parsed.raw || code);

      if (parsed.kind === 'enroll') {
        if (!parsed.employe_id) {
          Alert.alert('QR invalide', "Ce QR Code d'inscription ne contient pas d'identifiant employé.");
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
            platform: Platform.OS === 'ios' ? 'ios' : 'android',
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
        sites.find((st) => String(st.id) === String(parsed.site_id)) ||
        (parsed.site_id
          ? {
              id: parsed.site_id,
              entreprise_id: parsed.entreprise_id || targetEntId || undefined,
              nom: `Site #${parsed.site_id}`,
            }
          : null);

      if (!siteFound) {
        Alert.alert('QR Code non reconnu', 'Ce QR Code ne correspond à aucun site valide.');
        return;
      }

      // Site détecté : l'employé appuie maintenant sur "Valider mon pointage" pour vérifier sa position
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
      <View style={s.container}>
        <Card>
          <Text style={s.title}>Module QR Code & Mobile</Text>
          <Text style={s.muted}>
            {isGlobal
              ? "Aucune entreprise n'a encore le module QR Code activé. Activez-le dans Administration > Équipements & Licences."
              : "Le module QR Code & Mobile n'est pas activé sur votre entreprise. Contactez votre administrateur pour l'activer dans Équipements & Licences."}
          </Text>
          {isGlobal && onNavigateAdmin && (
            <Button
              title="Ouvrir Équipements & Licences"
              onPress={onNavigateAdmin}
              style={{ marginTop: 12 }}
            />
          )}
        </Card>
      </View>
    );
  }

  const handleSubmitPointer = async () => {
    if (isEnrollQr) {
      if (parsedQr.expired) {
        return Alert.alert('QR Code expiré', 'Ce QR Code signé a expiré.');
      }
      if (!parsedQr.employe_id) {
        return Alert.alert('Erreur', "QR Code d'enrôlement invalide.");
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
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
          entreprise_id: parsedQr.entreprise_id || targetEntId || undefined,
        },
      });
      return;
    }

    if (!matchedSite) return Alert.alert('Erreur', 'Veuillez scanner le QR Code du site');

    setCheckingLocation(true);
    try {
      const pos = await getMobilePosition();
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
          Alert.alert('Pointage refusé — Hors site', msg);
          notify({
            nature: 'pointage',
            tone: 'error',
            title: 'Pointage QR refusé (hors site)',
            message: msg,
          });
          return;
        }
      }

<<<<<<< HEAD
      let qrTokenToSend = parsedQr.raw || scannedQrValue.trim();
=======
      let qrTokenToSend = scannedQrValue.trim();
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
      if (!qrTokenToSend) {
        try {
          const signedRes = await pointeusesApi.getSiteQrToken(matchedSite.id);
          qrTokenToSend = signedRes?.qr_token || '';
        } catch {
          qrTokenToSend = '';
        }
      }
      if (!qrTokenToSend) qrTokenToSend = buildSiteQrPayload(matchedSite);

      clockMutation.mutate({
        methode: 'qrcode',
        site_id: matchedSite.id,
        employe_id: resolvedEmployeId,
        qr_token: qrTokenToSend,
        device_id: deviceId,
        type_pointage: typePointage,
        event_id: generateClockEventId(),
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
        is_mocked: Boolean(pos.is_mocked),
      });
    } catch (geoErr) {
      Alert.alert(
        'Position GPS requise',
        geoErr?.message || 'Activez la localisation sur votre téléphone pour vérifier que vous êtes sur site.'
      );
    } finally {
      setCheckingLocation(false);
    }
  };

  const confirmUnlinkLocal = () => {
    Alert.alert(
      'Délier ce téléphone ?',
      "Vous devrez scanner de nouveau votre QR Code d'inscription pour pointer depuis un nouvel appareil.",
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Délier',
          style: 'destructive',
          onPress: async () => {
            const targetEmpId = enrolledInfo?.employe_id || employeeSelfId;
            if (targetEmpId) {
              unlinkMobileMutation.mutate(targetEmpId);
            } else {
              await saveEnrolledMobileInfo(null);
              setEnrolledInfo(null);
            }
          },
        },
      ]
    );
  };

  const displayedSites = selectedSiteId
    ? sites.filter((st) => String(st.id) === String(selectedSiteId))
    : sites;

  const boundDeviceId =
    user?.mobile_device_id || user?.employe?.mobile_device_id || user?.device_id || null;
  const deviceMismatch = Boolean(
    isEmployee &&
      boundDeviceId &&
      deviceId &&
      deviceId !== 'TSDEV-INIT' &&
      String(boundDeviceId) !== String(deviceId) &&
      !enrolledInfo
  );

  const recentPaired = sortPairedSessions(
    pairPointagesIntoSessions(recentClocksQuery.data || []),
    recentSortKey,
    recentSortDir
  ).slice(0, 12);

  const handlePublicQrUrlChange = (val) => {
    setPublicQrUrlState(val);
    setPublicQrBaseUrl(val);
  };

  return (
    <ScrollView
      style={s.container}
      contentContainerStyle={{ paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={sitesQuery.isRefetching} onRefresh={sitesQuery.refetch} />
      }
    >
      {subscribedEnts.length > 0 && !isEmployee && (
        <ModuleScopeBar
          entreprises={subscribedEnts}
          allowAllEnts={false}
          showSite
          showDept={activeTab === 'enrolement_mobile'}
        />
      )}

      {activeTab === 'sites_qr' && (
        <>
          <Text style={[s.muted, { marginBottom: 10 }]}>
<<<<<<< HEAD
            QR quotidien signé du site : scannable avec Google Lens, la caméra du téléphone ou l&apos;application employé (sans consommer de minutes MQTT).
=======
            QR quotidien signé du site : chaque employé déjà inscrit le scanne avec sa caméra via HTTP sans consommer de minutes MQTT.
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
          </Text>
          <Card>
            <Text style={s.label}>Lien Web universel encodé dans les QR Codes</Text>
            <TextInput
              style={[s.input, { marginBottom: 4 }]}
              value={publicQrUrl}
              onChangeText={handlePublicQrUrlChange}
              placeholder="https://tangaflow.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              keyboardType="url"
            />
            <Text style={s.muted}>
              Permet aux employés de scanner avec Google Lens ou l&apos;appareil photo standard.
            </Text>
          </Card>
          {sitesQuery.isLoading ? (
            <Loading />
          ) : displayedSites.length === 0 ? (
            <EmptyState message="Aucun site configuré" />
          ) : (
            displayedSites.map((site) => (
              <SiteQrCardMobile
                key={site.id}
                site={site}
                entrepriseNom={entrepriseNom}
                siteQrSize={siteQrSize}
<<<<<<< HEAD
                publicBaseUrl={publicQrUrl}
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
              />
            ))
          )}
        </>
      )}

      {activeTab === 'enrolement_mobile' && (
        <EmployeeMobileEnrollSection
          targetEntId={targetEntId}
          entrepriseNom={entrepriseNom}
          selectedSiteId={selectedSiteId}
          selectedDeptId={selectedDeptId}
          allowedSiteSet={allowedSiteSet}
          deviceId={deviceId}
          publicBaseUrl={publicQrUrl}
          onPublicBaseUrlChange={handlePublicQrUrlChange}
          enrollMutation={enrollMobileMutation}
          unlinkMutation={unlinkMobileMutation}
        />
      )}

      {activeTab === 'pointer' && (
        <>
          <Card>
            <Text style={s.title}>
              {isEmployee ? 'Pointer par QR Code' : 'Application Employé — Pointage QR Code'}
            </Text>
            <Text style={[s.muted, { marginBottom: 12 }]}>
              Choisissez Entrée ou Sortie, scannez le QR Code du site puis appuyez sur « Valider mon pointage » pour vérifier votre présence sur site.
            </Text>

            {enrolledInfo && !enrolledMatchesEnt ? (
              <View style={[s.infoBox, { backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningBorder }]}>
                <Text style={[s.infoText, { color: colors.warningText }]}>
                  Entreprise différente : ce téléphone est inscrit sur une autre entreprise. Scannez un QR Code d&apos;inscription de cette entreprise.
                </Text>
              </View>
            ) : enrolledInfo ? (
              <View style={s.enrolledBanner}>
                <Text style={s.enrolledText}>
                  Appareil lié : {enrolledInfo.nom || `Employé #${enrolledInfo.employe_id}`}
                  {enrolledInfo.matricule ? ` (${enrolledInfo.matricule})` : ''}
                </Text>
                <TouchableOpacity onPress={confirmUnlinkLocal}>
                  <Text style={s.unlinkText}>Délier</Text>
                </TouchableOpacity>
              </View>
            ) : deviceMismatch ? (
              <View style={[s.infoBox, { backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningBorder }]}>
                <Text style={[s.infoText, { color: colors.warningText, fontWeight: '700', marginBottom: 4 }]}>
                  Téléphone différent ou perdu ?
                </Text>
                <Text style={[s.infoText, { color: colors.warningText }]}>
                  Un autre appareil ({boundDeviceId}) est actuellement associé à votre compte. Connecté depuis ce nouveau téléphone (ID : {deviceId}), demandez à votre RH / Admin d&apos;aller dans QR Code → Enrôlement Mobile → Dissocier téléphone, puis scannez votre QR personnel ici.
                </Text>
              </View>
            ) : isEmployee ? (
              <View style={[s.infoBox, { backgroundColor: colors.infoSoft, borderWidth: 1, borderColor: colors.infoBorder }]}>
                <Text style={[s.infoText, { color: colors.infoText }]}>
                  Session employé : {[user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || user?.email}. Appuyez ci-dessous pour scanner le QR Code affiché sur votre site.
                </Text>
              </View>
            ) : (
              <View style={[s.infoBox, { backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningBorder }]}>
                <Text style={[s.infoText, { color: colors.warningText }]}>
                  Appareil non inscrit : scannez d&apos;abord votre QR Code personnel fourni par les RH pour lier cet appareil.
                </Text>
              </View>
            )}

            <View style={s.typeRow}>
              {[
                ['entree', 'Entrée'],
                ['sortie', 'Sortie'],
              ].map(([k, lbl]) => (
                <TouchableOpacity
                  key={k}
                  style={[
                    s.typeBtn,
                    typePointage === k && { backgroundColor: colors.teal, borderColor: colors.teal },
                  ]}
                  onPress={() => {
                    manualTypeRef.current = true;
                    setTypePointage(k);
                  }}
                >
                  <Text style={[s.typeText, typePointage === k && { color: '#fff' }]}>{lbl}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={[s.scanBtn, { backgroundColor: colors.teal, marginBottom: 8 }]}
              disabled={clockMutation.isPending || enrollMobileMutation.isPending}
              onPress={() => {
                setScannerMode(enrolledInfo || isEmployee ? 'clock' : 'auto');
                setScannerOpen(true);
              }}
            >
              <Ionicons name="camera-outline" size={19} color="#fff" />
              <Text style={s.scanBtnText}>
                {clockMutation.isPending
                  ? 'Enregistrement en cours...'
                  : `Scanner le QR du site (${typePointage === 'sortie' ? 'Sortie' : 'Entrée'})`}
              </Text>
            </TouchableOpacity>

            {(!enrolledInfo || !enrolledMatchesEnt) && (
              <TouchableOpacity
                style={[
                  s.scanBtn,
                  {
                    backgroundColor: isEmployee ? colors.card : colors.primary,
                    borderWidth: 1,
                    borderColor: colors.primary,
                    marginBottom: 10,
                  },
                ]}
                onPress={() => {
                  setScannerMode('enroll');
                  setScannerOpen(true);
                }}
              >
                <Ionicons
                  name="link-outline"
                  size={18}
                  color={isEmployee ? colors.primary : '#fff'}
                />
                <Text
                  style={[
                    s.scanBtnText,
                    { color: isEmployee ? colors.primary : '#fff', fontSize: 13.5 },
                  ]}
                >
                  Lier mon appareil (QR RH)
                </Text>
              </TouchableOpacity>
            )}

            {matchedSite && !isEnrollQr && (Boolean(scannedQrValue) || showManualFallback) && (
              <View style={s.siteSelectedBanner}>
                <Text style={s.siteSelectedText}>
                  Site détecté : {matchedSite.nom}
                </Text>
                <Text style={[s.muted, { marginTop: 2, color: colors.tealText }]}>
                  Appuyez sur « Valider mon pointage » ci-dessous pour vérifier votre position sur site.
                </Text>
              </View>
            )}

            {(Boolean(scannedQrValue) || showManualFallback) && (
              <Button
                title={
                  checkingLocation
                    ? 'Vérification de votre position...'
                    : `Valider mon pointage (${typePointage === 'sortie' ? 'Sortie' : 'Entrée'})`
                }
                loading={checkingLocation || clockMutation.isPending || enrollMobileMutation.isPending}
                onPress={handleSubmitPointer}
              />
            )}

            <TouchableOpacity
              style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 4 }}
              onPress={() => setShowManualFallback((v) => !v)}
            >
              <Ionicons
                name={showManualFallback ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={colors.textMuted}
              />
              <Text style={s.muted}>Options avancées / saisie manuelle</Text>
            </TouchableOpacity>

            {showManualFallback && (
              <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
                <View style={s.deviceBox}>
                  <Text style={s.muted} selectable>
                    ID appareil : {deviceId}
                  </Text>
                </View>

                {sites.length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                    {sites.map((site) => {
                      const active = String(pointerSiteId) === String(site.id);
                      return (
                        <TouchableOpacity
                          key={site.id}
                          style={[s.chip, active && s.chipActive]}
                          onPress={() => {
                            setPointerSiteId(String(site.id));
                            selectSite(String(site.id));
                            setScannedQrValue(buildSiteQrPayload(site));
                          }}
                        >
                          <Text style={[s.chipText, active && s.chipTextActive]}>{site.nom}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}

                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <TextInput
                    style={[s.input, { flex: 1, marginBottom: 0 }]}
                    placeholder="Coller code QR (TSEMP|... ou TSQR|...)"
                    placeholderTextColor={colors.textMuted}
                    value={scannedQrValue}
                    onChangeText={setScannedQrValue}
                  />
                  {isEnrollQr && (
                    <TouchableOpacity
                      style={{
                        backgroundColor: colors.info,
                        paddingHorizontal: 14,
                        paddingVertical: 12,
                        borderRadius: radius.md,
                      }}
                      onPress={() => handleQrScanned(scannedQrValue)}
                    >
                      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Inscrire</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}
          </Card>

          {offlineQueue.length > 0 && (
            <Card style={{ backgroundColor: colors.warningSoft, borderColor: colors.warningBorder, borderWidth: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 13.5, fontWeight: '700', color: colors.warningText }}>
                    {offlineQueue.length} pointage(s) QR en attente hors ligne
                  </Text>
                  <Text style={{ fontSize: 11.5, color: colors.warningText, marginTop: 2 }}>
                    Dernier : {offlineQueue[offlineQueue.length - 1]?.site_nom || 'Site'} ·{' '}
                    {formatClockTime(offlineQueue[offlineQueue.length - 1]?.queued_at)}
                  </Text>
                </View>
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: colors.warning,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: radius.sm,
                  }}
                  disabled={syncingOffline}
                  onPress={() => flushOfflineQueue({ silent: false })}
                >
                  <Ionicons name="sync-outline" size={14} color="#fff" />
                  <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>
                    {syncingOffline ? 'Envoi...' : 'Synchroniser'}
                  </Text>
                </TouchableOpacity>
              </View>
            </Card>
          )}

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Ionicons name="time-outline" size={16} color={colors.teal} />
              <Text style={[s.title, { fontSize: 14.5 }]}>Derniers pointages QR (Entrée / Sortie)</Text>
            </View>
            {recentClocksQuery.isLoading ? (
              <Text style={s.muted}>Chargement...</Text>
            ) : (
              <PairedPointagesTable
                sessions={recentPaired}
                showEmployee={!isEmployee}
                sortKey={recentSortKey}
                sortDir={recentSortDir}
                onSortChange={(key) => {
                  if (recentSortKey === key) {
                    setRecentSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                  } else {
                    setRecentSortKey(key);
                    setRecentSortDir('desc');
                  }
                }}
                emptyMessage="Aucun pointage QR récent enregistré."
              />
            )}
          </Card>
        </>
      )}

      <QrCameraScannerModal
        visible={scannerOpen}
        title={
          scannerMode === 'enroll'
            ? "Scanner le QR d'inscription"
            : scannerMode === 'clock'
              ? 'Scanner le QR du site'
              : 'Scanner un QR Code'
        }
        subtitle={
          scannerMode === 'enroll'
            ? "Visez votre QR Code personnel sur l'écran RH pour lier ce smartphone."
            : 'Visez le QR Code du site pour enregistrer votre pointage.'
        }
        validateCode={validateScannedQr}
        onScan={handleQrScanned}
        onClose={() => setScannerOpen(false)}
      />
    </ScrollView>
  );
}

function EmployeeMobileEnrollSection({
  targetEntId,
  entrepriseNom,
  selectedSiteId,
  selectedDeptId,
  allowedSiteSet,
  deviceId,
  publicBaseUrl,
  onPublicBaseUrlChange,
  enrollMutation,
  unlinkMutation,
}) {
  const s = useThemeStyles(makeSForTheme);
  const { width } = useWindowDimensions();
  const empQrSize = width < 380 ? 110 : 128;
  const [empSearch, setEmpSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('tous');
  const [selectedEmp, setSelectedEmp] = useState(null);

  useEffect(() => {
    setSelectedEmp(null);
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
    ? selectedEmpQrQuery.data?.qr_token || buildEmployeeEnrollQrPayload(selectedEmp, targetEntId)
    : '';
<<<<<<< HEAD
  const empUniversalQr = empQrPayload
    ? buildUniversalQrUrl(empQrPayload, publicBaseUrl) || empQrPayload
    : '';
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const empQrExpiresAt = selectedEmpQrQuery.data?.expires_at || null;

  const confirmUnlinkEmp = (emp) => {
    Alert.alert(
      "Délier l'appareil ?",
      `L'appareil lié à ${[emp.prenom, emp.nom].filter(Boolean).join(' ')} sera dissocié.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Délier',
          style: 'destructive',
          onPress: () => unlinkMutation.mutate(emp),
        },
      ]
    );
  };

  return (
    <View>
      <Text style={[s.muted, { marginBottom: 10 }]}>
<<<<<<< HEAD
        Sélectionnez un employé pour afficher son QR Code personnel universel (scannable avec Google Lens, la caméra du téléphone ou l&apos;application employé).
=======
        Sélectionnez un employé pour afficher son QR Code personnel signé scannable depuis son application (Pointer → Lier mon appareil).
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
      </Text>

      <Card>
        <Text style={s.label}>Lien Web universel encodé dans le QR</Text>
        <TextInput
          style={[s.input, { marginBottom: 0 }]}
          value={publicBaseUrl}
          onChangeText={onPublicBaseUrlChange}
          placeholder="https://tangaflow.com"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          keyboardType="url"
        />
      </Card>

      <TextInput
        style={s.input}
        placeholder="Rechercher par nom, matricule ou poste..."
        placeholderTextColor={colors.textMuted}
        value={empSearch}
        onChangeText={setEmpSearch}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
        {[
          { id: 'tous', label: `Tous (${scopedEmps.length})` },
          { id: 'inscrits', label: `Inscrits (${boundCount})` },
          { id: 'non_inscrits', label: `Non inscrits (${unboundCount})` },
        ].map((chip) => {
          const active = statusFilter === chip.id;
          return (
            <TouchableOpacity
              key={chip.id}
              style={[s.chip, active && s.chipActive]}
              onPress={() => setStatusFilter(chip.id)}
            >
              <Text style={[s.chipText, active && s.chipTextActive]}>{chip.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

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
              style={isSelected ? { borderWidth: 2, borderColor: colors.teal } : null}
            >
              <TouchableOpacity onPress={() => setSelectedEmp(isSelected ? null : emp)}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.title}>{[emp.prenom, emp.nom].filter(Boolean).join(' ')}</Text>
                    <Text style={s.muted}>
                      {[emp.matricule ? `Matricule : ${emp.matricule}` : null, emp.poste || null]
                        .filter(Boolean)
                        .join(' • ') || 'Employé'}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                    {isBound && <Badge label="Téléphone inscrit" tone="success" />}
                    <Badge
                      label={isSelected ? 'QR affiché' : 'Afficher QR'}
                      tone={isSelected ? 'success' : 'neutral'}
                    />
                  </View>
                </View>
              </TouchableOpacity>

              {isSelected && (
                <View style={s.enrollDetail}>
                  <View style={s.qrRow}>
                    <QrMatrixMobile value={empUniversalQr} targetSize={empQrSize} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.teal }}>
                        QR Code personnel à scanner
                      </Text>
                      <Text style={s.muted}>
                        L&apos;employé scanne ce QR Code avec Google Lens, sa caméra ou l&apos;app TalentSphere pour s&apos;inscrire.
                      </Text>
                      {empQrExpiresAt && (
                        <Text style={{ fontSize: 11, color: colors.tealText, marginTop: 3 }}>
                          Jeton signé exp. {formatClockTime(empQrExpiresAt)}
                        </Text>
                      )}
                      {isBound && (
                        <Text style={{ fontSize: 11, color: colors.successText, marginTop: 4 }} selectable>
                          Appareil lié : {emp.mobile_device_id || emp.device_id}
                        </Text>
                      )}
                    </View>
                  </View>
                  <View style={s.enrollActionsRow}>
                    <TouchableOpacity
                      style={[s.copyBtn, { marginTop: 0 }]}
                      onPress={() => selectedEmpQrQuery.refetch()}
                    >
                      <Ionicons name="refresh-outline" size={14} color={colors.text} />
                      <Text style={s.copyText}>
                        {selectedEmpQrQuery.isFetching ? '...' : 'Régénérer'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.copyBtn, { marginTop: 0, backgroundColor: colors.teal, borderColor: colors.teal }]}
                      onPress={() =>
                        exportEmployeeEnrollPdfMobile({
                          entrepriseNom,
                          emp,
                          payload: empQrPayload,
                          publicBaseUrl,
                        })
                      }
                    >
                      <Ionicons name="document-outline" size={14} color="#fff" />
                      <Text style={[s.copyText, { color: '#fff' }]}>PDF</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.copyBtn, { marginTop: 0, backgroundColor: colors.tealSoft, borderColor: colors.tealBorder }]}
                      onPress={() =>
                        printEmployeeEnrollMobile({
                          entrepriseNom,
                          emp,
                          payload: empQrPayload,
                          publicBaseUrl,
                        })
                      }
                    >
                      <Ionicons name="print-outline" size={14} color={colors.tealText} />
                      <Text style={[s.copyText, { color: colors.tealText }]}>Imprimer</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.copyBtn, { marginTop: 0 }]}
                      onPress={async () => {
                        await Clipboard.setStringAsync(empUniversalQr);
                        Alert.alert('Copié', 'Lien QR d’enrôlement copié');
                      }}
                    >
                      <Ionicons name="copy-outline" size={14} color={colors.text} />
                      <Text style={s.copyText}>Copier lien</Text>
                    </TouchableOpacity>
                    {isBound && (
                      <TouchableOpacity
                        style={[s.copyBtn, { marginTop: 0, borderColor: colors.dangerBorder, backgroundColor: colors.dangerSoft }]}
                        onPress={() => confirmUnlinkEmp(emp)}
                      >
                        <Ionicons name="unlink-outline" size={14} color={colors.dangerText} />
                        <Text style={[s.copyText, { color: colors.dangerText }]}>Dissocier téléphone</Text>
                      </TouchableOpacity>
                    )}
                    <View style={{ flex: 1, minWidth: 168 }}>
                      <Button
                        title="Inscrire cet appareil"
                        loading={enrollMutation.isPending}
                        onPress={() =>
                          enrollMutation.mutate({
                            employeId: emp.id,
                            entrepriseId: targetEntId,
                            matricule: emp.matricule,
                            nom: [emp.prenom, emp.nom].filter(Boolean).join(' '),
                            saveLocal: true,
                            payload: {
                              device_id: deviceId,
                              qr_token: empQrPayload,
                              platform: Platform.OS === 'ios' ? 'ios' : 'android',
                              entreprise_id: targetEntId || undefined,
                            },
                          })
                        }
                      />
                    </View>
                  </View>
                </View>
              )}
            </Card>
          );
        })
      )}
    </View>
  );
}

<<<<<<< HEAD
function SiteQrCardMobile({ site, entrepriseNom, siteQrSize, publicBaseUrl }) {
=======
function SiteQrCardMobile({ site, entrepriseNom, siteQrSize }) {
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const s = useThemeStyles(makeSForTheme);
  const qrQuery = useQuery({
    queryKey: ['site-qr-token', site.id],
    queryFn: () => pointeusesApi.getSiteQrToken(site.id),
    enabled: Boolean(site?.id),
    staleTime: 60 * 60 * 1000,
  });
  const payload = qrQuery.data?.qr_token || buildSiteQrPayload(site);
<<<<<<< HEAD
  const universalQr = buildUniversalQrUrl(payload, publicBaseUrl) || payload;
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const expiresAt = qrQuery.data?.expires_at || null;
  const isSigned = Boolean(qrQuery.data?.qr_token);
  const hasGps =
    site.latitude != null &&
    site.longitude != null &&
    site.latitude !== '' &&
    site.longitude !== '' &&
    Number.isFinite(Number(site.latitude)) &&
    Number.isFinite(Number(site.longitude));

  return (
    <Card>
      <View style={s.qrRow}>
<<<<<<< HEAD
        <QrMatrixMobile value={universalQr} targetSize={siteQrSize} />
=======
        <QrMatrixMobile value={payload} targetSize={siteQrSize} />
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title}>{site.nom}</Text>
          <Text style={s.muted}>{site.adresse || site.ville || 'Site'}</Text>
          <View style={{ marginTop: 6, flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Badge
              label={isSigned && expiresAt ? `QR signé (${formatClockTime(expiresAt)})` : 'QR Code actif'}
              tone="success"
            />
            {!hasGps && <Badge label="GPS non configuré" tone="warning" />}
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <TouchableOpacity style={[s.copyBtn, { marginTop: 0 }]} onPress={() => qrQuery.refetch()}>
              <Ionicons name="refresh-outline" size={14} color={colors.text} />
              <Text style={s.copyText}>{qrQuery.isFetching ? '...' : 'Régénérer'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.copyBtn, { marginTop: 0, backgroundColor: colors.teal, borderColor: colors.teal }]}
              onPress={() =>
                exportSitePosterPdfMobile({
                  entrepriseNom,
                  site,
                  payload,
<<<<<<< HEAD
                  publicBaseUrl,
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
                })
              }
            >
              <Ionicons name="document-outline" size={14} color="#fff" />
              <Text style={[s.copyText, { color: '#fff' }]}>Affiche PDF</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.copyBtn, { marginTop: 0, backgroundColor: colors.tealSoft, borderColor: colors.tealBorder }]}
              onPress={() =>
                printSitePosterMobile({
                  entrepriseNom,
                  site,
                  payload,
<<<<<<< HEAD
                  publicBaseUrl,
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
                })
              }
            >
              <Ionicons name="print-outline" size={14} color={colors.tealText} />
              <Text style={[s.copyText, { color: colors.tealText }]}>Imprimer</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.copyBtn, { marginTop: 0 }]}
              onPress={async () => {
<<<<<<< HEAD
                await Clipboard.setStringAsync(universalQr);
                Alert.alert('Copié', 'Lien QR du site copié');
              }}
            >
              <Ionicons name="copy-outline" size={14} color={colors.text} />
              <Text style={s.copyText}>Copier lien</Text>
=======
                await Clipboard.setStringAsync(payload);
                Alert.alert('Copié', 'Code QR de secours copié');
              }}
            >
              <Ionicons name="copy-outline" size={14} color={colors.text} />
              <Text style={s.copyText}>Copier code</Text>
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Card>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 12, color: colors.textMuted, marginTop: 3 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
  },
  chipActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#fff' },
  qrRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  qrBox: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    flexShrink: 0,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: colors.card,
  },
  copyText: { fontSize: 12, fontWeight: '600', color: colors.text, flexShrink: 1 },
  deviceBox: {
    backgroundColor: colors.background,
    padding: 10,
    borderRadius: radius.md,
    marginVertical: 10,
  },
  enrolledBanner: {
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: colors.tealBorder,
    padding: 10,
    borderRadius: radius.md,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  enrolledText: { fontSize: 12, fontWeight: '700', color: colors.tealText, flex: 1, minWidth: 0 },
  unlinkText: { fontSize: 12, fontWeight: '700', color: colors.tealText, textDecorationLine: 'underline' },
  infoBox: {
    backgroundColor: colors.infoSoft,
    padding: 10,
    borderRadius: radius.md,
    marginBottom: 10,
  },
  infoText: { fontSize: 12, color: colors.infoText, lineHeight: 17 },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: radius.md,
  },
  scanBtnText: { color: '#fff', fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  siteSelectedBanner: {
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: colors.tealBorder,
    padding: 10,
    borderRadius: radius.md,
    marginBottom: 10,
  },
  siteSelectedText: { fontSize: 13, fontWeight: '700', color: colors.tealText },
  enrollDetail: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  enrollActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  recentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  geoAlert: { padding: 10, borderRadius: radius.md, marginBottom: 10 },
  geoOk: { backgroundColor: colors.successSoft, borderWidth: 1, borderColor: colors.successBorder },
  geoWarn: { backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningBorder },
  geoText: { fontSize: 12, fontWeight: '600', color: colors.text },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  typeBtn: {
    flex: 1,
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: colors.card,
  },
  typeText: { fontWeight: '700', color: colors.text },
});
