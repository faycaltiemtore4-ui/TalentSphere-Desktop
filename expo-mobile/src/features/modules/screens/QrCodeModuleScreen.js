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
  useWindowDimensions,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { pointagesApi } from '../../pointages/api';
import { employesApi } from '../../employes/api';
import PointagesScreen from '../../pointages/screens/PointagesScreen';
import { useAuth } from '../../../hooks/useAuth';
import { ROLES } from '../../../config/roles';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import QrCameraScannerModal from '../../../components/QrCameraScannerModal';
import { generateQrMatrix } from '../../../utils/qrMatrix';
import {
  getOrCreateDeviceId,
  haversineDistanceMeters,
  buildSiteQrPayload,
  buildEmployeeEnrollQrPayload,
  parseQrPayload,
  getEnrolledMobileInfo,
  saveEnrolledMobileInfo,
  getOfflineClockQueue,
  enqueueOfflineClock,
  removeOfflineClockById,
} from '../../../utils/deviceGeo';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { Loading, EmptyState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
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

async function exportSitePosterPdfMobile({ entrepriseNom, site, payload }) {
  const matrix = generateQrMatrix(payload);
  const size = matrix ? matrix.length : 0;
  const rects = [];
  if (matrix) {
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (matrix[r][c]) {
          rects.push(`<rect x="${c + 4}" y="${r + 4}" width="1" height="1" fill="#111827"/>`);
        }
      }
    }
  }
  const total = size + 8;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="280" height="280" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#fff"/>${rects.join('')}</svg>`;
  const hasGps = site.latitude != null && site.longitude != null;

  const html = `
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
          .meta { font-size: 12px; color: #64748B; margin-top: 6px; }
        </style>
      </head>
      <body>
        <div class="banner">TalentSphere • Borne de pointage QR</div>
        ${entrepriseNom ? `<div class="ent">${escapeHtml(entrepriseNom)}</div>` : ''}
        <div class="site">${escapeHtml(site.nom || 'Site')}</div>
        ${site.adresse || site.ville ? `<div class="addr">${escapeHtml(site.adresse || site.ville)}</div>` : '<div class="addr"></div>'}
        <div class="box">${svg}</div>
        <div class="hint">Scannez ce QR Code avec l’application TalentSphere (onglet Pointer)</div>
        <div class="meta">${hasGps ? `Contrôle GPS actif — rayon autorisé : ${site.rayon_metres || 100} m` : 'Contrôle GPS non configuré sur ce site'}</div>
        <div class="meta">Code secours : ${escapeHtml(payload)}</div>
      </body>
    </html>
  `;

  try {
    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Affiche QR - ${site.nom || 'Site'}`,
      });
    } else {
      await Print.printAsync({ html });
    }
  } catch (e) {
    Alert.alert('Erreur PDF', e?.message || "Impossible de générer l'affiche PDF");
  }
}

function QrMatrixMobile({ value, targetSize = 132 }) {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  if (!matrix || matrix.length === 0) return null;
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
  s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const siteQrSize = width < 380 ? 104 : 120;
  const isEmployee = user?.role === ROLES.EMPLOYE;
  const employeeSelfId = user?.employe_id ?? user?.employee_id ?? null;
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
  const { selectedSiteId, selectedDeptId, setSelectedSiteId } = useScope();

  const entreprises = useEntreprisesWithModules();
  const allEnts = useMemo(() => entreprises.data || [], [entreprises.data]);
  const subscribedEnts = useMemo(
    () => allEnts.filter((e) => (e.modules_actifs || []).includes('qrcode')),
    [allEnts]
  );

  const effectiveEntId = useResolvedEntId(subscribedEnts, { allowAll: false });
  const targetEntId = effectiveEntId || (!isGlobal ? String(user?.entreprise_id || '') : '');
  const selectedEntObj = subscribedEnts.find((e) => String(e.id) === String(targetEntId));

  const [pointerSiteId, setPointerSiteId] = useState('');
  const [scannedQrValue, setScannedQrValue] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState('auto');
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [typePointage, setTypePointage] = useState('entree');
  const manualTypeRef = useRef(false);
  const [deviceId, setDeviceId] = useState('TSDEV-INIT');
  const [enrolledInfo, setEnrolledInfo] = useState(null);
  const [offlineQueue, setOfflineQueue] = useState([]);
  const [syncingOffline, setSyncingOffline] = useState(false);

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
  }, []);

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
          limit: 10,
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

  const sites = useMemo(() => sitesQuery.data || [], [sitesQuery.data]);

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

  const distanceM =
    matchedSite?.latitude != null && matchedSite?.longitude != null && lat !== '' && lng !== ''
      ? haversineDistanceMeters(lat, lng, matchedSite.latitude, matchedSite.longitude)
      : null;

  const allowedRadius = Number(matchedSite?.rayon_metres || 100);
  const isWithinZone = distanceM !== null && distanceM <= allowedRadius;

  const enrollMobileMutation = useMutation({
    mutationFn: ({ employeId, payload }) => employesApi.enrollMobile(employeId, payload),
    onSuccess: async (res, vars) => {
      qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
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
      const payload = {
        mobile_device_id: null,
        ...(typeof emp === 'object' && emp.device_id !== undefined ? { device_id: null } : {}),
      };
      return employesApi.update(empId, payload);
    },
    onSuccess: async (_, emp) => {
      const empId = typeof emp === 'object' ? emp.id : emp;
      qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
      if (enrolledInfo && String(enrolledInfo.employe_id) === String(empId)) {
        await saveEnrolledMobileInfo(null);
        setEnrolledInfo(null);
      }
      Alert.alert('Succès', 'Appareil délié avec succès');
    },
    onError: (err) => Alert.alert('Erreur', err.message || 'Impossible de délier cet appareil'),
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
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['qr-recent-clocks'] });
      markLocalEntityMutation('pointage');
      const isLate = Boolean(res?.en_retard || res?.retard_minutes > 0 || res?.statut_presence === 'retard');
      notify({
        nature: isLate ? 'retard' : 'pointage',
        tone: isLate ? 'warning' : 'success',
        title: isLate ? `Pointage QR en retard (${typePointage})` : `Pointage QR enregistré (${typePointage})`,
        message: matchedSite?.nom || res?.message || 'Pointage enregistré via HTTP',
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
      notify({
        nature: 'pointage',
        tone: 'error',
        title: 'Échec du pointage QR',
        message: msg,
      });
    },
  });

  useEffect(() => {
    if (activeTab !== 'pointer' || lat !== '' || lng !== '') return undefined;
    let cancelled = false;
    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm?.status !== 'granted') return;
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (cancelled) return;
        setLat(String(Number(loc.coords.latitude.toFixed(6))));
        setLng(String(Number(loc.coords.longitude.toFixed(6))));
        setGpsAccuracy(loc.coords.accuracy ? Math.round(loc.coords.accuracy) : null);
      } catch {
        // silent pre-fetch failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, lat, lng]);

  const handleCaptureGps = useCallback(async () => {
    setGeoLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission requise', 'Autorisez la localisation GPS pour vérifier votre présence sur site.');
        return null;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const nextLat = String(Number(loc.coords.latitude.toFixed(6)));
      const nextLng = String(Number(loc.coords.longitude.toFixed(6)));
      setLat(nextLat);
      setLng(nextLng);
      setGpsAccuracy(loc.coords.accuracy ? Math.round(loc.coords.accuracy) : null);
      return { latitude: nextLat, longitude: nextLng };
    } catch (err) {
      Alert.alert('Erreur GPS', err?.message || 'Impossible de détecter la position GPS');
      return null;
    } finally {
      setGeoLoading(false);
    }
  }, []);

  const handleQrScanned = useCallback(
    async (rawCode) => {
      setScannerOpen(false);
      const code = String(rawCode || '').trim();
      if (!code) return;

      const parsed = parseQrPayload(code);
      if (parsed.entreprise_id && targetEntId && String(parsed.entreprise_id) !== String(targetEntId)) {
        Alert.alert(
          'Entreprise différente',
          'Ce QR Code appartient à une autre entreprise que celle sélectionnée.'
        );
        return;
      }

      setScannedQrValue(code);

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
            qr_token: code,
            entreprise_id: parsed.entreprise_id || targetEntId || undefined,
          },
        });
        return;
      }

      if (parsed.site_id) {
        setPointerSiteId(String(parsed.site_id));
        setSelectedSiteId(String(parsed.site_id));
      }

      const siteFound =
        sites.find((st) => String(st.id) === String(parsed.site_id)) ||
        (parsed.site_id
          ? {
              id: parsed.site_id,
              entreprise_id: parsed.entreprise_id || targetEntId || undefined,
              nom: `Site #${parsed.site_id}`,
              latitude: null,
              longitude: null,
            }
          : null);

      let effLat = lat;
      let effLng = lng;
      if (effLat === '' || effLng === '') {
        const pos = await handleCaptureGps();
        if (pos) {
          effLat = String(pos.latitude);
          effLng = String(pos.longitude);
        }
      }

      if (!siteFound) {
        Alert.alert('QR Code non reconnu', 'Ce QR Code ne correspond à aucun site valide.');
        return;
      }

      if (effLat === '' || effLng === '') {
        Alert.alert(
          'GPS requis',
          `QR scanné (${siteFound.nom}). Activez votre GPS puis appuyez sur Valider.`
        );
        return;
      }

      if (siteFound.latitude != null && siteFound.longitude != null) {
        const dist = haversineDistanceMeters(effLat, effLng, siteFound.latitude, siteFound.longitude);
        const maxR = Number(siteFound.rayon_metres || 100);
        if (dist !== null && dist > maxR) {
          Alert.alert(
            'Hors périmètre',
            `Vous êtes à ${dist}m du site (rayon autorisé : ${maxR}m).`
          );
          return;
        }
      }

      clockMutation.mutate({
        site_id: siteFound.id,
        employe_id: resolvedEmployeId,
        qr_token: code,
        device_id: deviceId,
        latitude: Number(effLat),
        longitude: Number(effLng),
        type_pointage: typePointage,
      });
    },
    [
      clockMutation,
      deviceId,
      enrollMobileMutation,
      handleCaptureGps,
      lat,
      lng,
      resolvedEmployeId,
      setSelectedSiteId,
      sites,
      targetEntId,
      typePointage,
    ]
  );

  const validateScannedQr = useCallback(
    (rawCode) => {
      const parsed = parseQrPayload(rawCode);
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

  if (isGlobal && subscribedEnts.length === 0) {
    return (
      <View style={s.container}>
        <Card>
          <Text style={s.title}>Module QR Code & Mobile</Text>
          <Text style={s.muted}>
            Aucune entreprise n&apos;a encore le module QR Code activé. Activez-le dans
            Administration &gt; Équipements &amp; Licences.
          </Text>
          {onNavigateAdmin && (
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

  const handleSubmitPointer = () => {
    if (isEnrollQr) {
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
          qr_token: scannedQrValue.trim(),
          entreprise_id: parsedQr.entreprise_id || targetEntId || undefined,
        },
      });
      return;
    }

    if (!matchedSite) return Alert.alert('Erreur', 'Veuillez scanner le QR Code du site');
    if (lat === '' || lng === '') {
      return Alert.alert('Erreur', 'Coordonnées GPS requises pour vérifier votre présence sur site');
    }
    if (matchedSite.latitude != null && matchedSite.longitude != null && !isWithinZone) {
      return Alert.alert(
        'Hors périmètre',
        `Vous êtes à ${distanceM}m du site (rayon autorisé : ${allowedRadius}m).`
      );
    }
    clockMutation.mutate({
      site_id: matchedSite.id,
      employe_id: resolvedEmployeId,
      qr_token: scannedQrValue.trim() || buildSiteQrPayload(matchedSite),
      device_id: deviceId,
      latitude: Number(lat),
      longitude: Number(lng),
      type_pointage: typePointage,
    });
  };

  const confirmUnlinkLocal = () => {
    Alert.alert(
      'Délier ce téléphone ?',
      "Vous devrez scanner de nouveau votre QR Code d'inscription pour pointer depuis cet appareil.",
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Délier',
          style: 'destructive',
          onPress: async () => {
            await saveEnrolledMobileInfo(null);
            setEnrolledInfo(null);
          },
        },
      ]
    );
  };

  const displayedSites = selectedSiteId
    ? sites.filter((st) => String(st.id) === String(selectedSiteId))
    : sites;

  const recentClocks = (recentClocksQuery.data || []).slice(0, 5);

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
            QR quotidien du site : chaque employé déjà inscrit le scanne avec sa caméra via HTTP sans consommer de minutes MQTT.
          </Text>
          {sitesQuery.isLoading ? (
            <Loading />
          ) : displayedSites.length === 0 ? (
            <EmptyState message="Aucun site configuré" />
          ) : (
            displayedSites.map((site) => {
              const payload = buildSiteQrPayload(site);
              const hasGps = site.latitude != null && site.longitude != null;
              return (
                <Card key={site.id}>
                  <View style={s.qrRow}>
                    <QrMatrixMobile value={payload} targetSize={siteQrSize} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.title}>{site.nom}</Text>
                      <Text style={s.muted}>{site.adresse || site.ville || 'Site'}</Text>
                      <View style={{ marginTop: 6, alignSelf: 'flex-start' }}>
                        <Badge
                          label={hasGps ? `Géofence ${site.rayon_metres || 100}m` : 'GPS à configurer'}
                          tone={hasGps ? 'success' : 'warning'}
                        />
                      </View>
                      {!hasGps && (
                        <Text style={{ fontSize: 11, color: colors.warningText, marginTop: 4 }}>
                          Configurez le GPS dans Organisation &gt; Sites pour verrouiller sur zone.
                        </Text>
                      )}
                      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                        <TouchableOpacity
                          style={[s.copyBtn, { marginTop: 0, backgroundColor: colors.teal, borderColor: colors.teal }]}
                          onPress={() =>
                            exportSitePosterPdfMobile({
                              entrepriseNom: selectedEntObj?.nom || '',
                              site,
                              payload,
                            })
                          }
                        >
                          <Ionicons name="document-outline" size={14} color="#fff" />
                          <Text style={[s.copyText, { color: '#fff' }]}>Affiche PDF</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[s.copyBtn, { marginTop: 0 }]}
                          onPress={async () => {
                            await Clipboard.setStringAsync(payload);
                            Alert.alert('Copié', 'Code QR de secours copié');
                          }}
                        >
                          <Ionicons name="copy-outline" size={14} color={colors.text} />
                          <Text style={s.copyText}>Copier code</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                </Card>
              );
            })
          )}
        </>
      )}

      {activeTab === 'enrolement_mobile' && (
        <EmployeeMobileEnrollSection
          targetEntId={targetEntId}
          selectedSiteId={selectedSiteId}
          selectedDeptId={selectedDeptId}
          deviceId={deviceId}
          enrollMutation={enrollMobileMutation}
          unlinkMutation={unlinkMobileMutation}
        />
      )}

      {activeTab === 'pointer' && (
        <>
          <Card>
            <Text style={s.title}>
              {isEmployee ? 'Pointer par QR Code' : 'Application Employé — Scan QR & GPS'}
            </Text>
            <Text style={[s.muted, { marginBottom: 12 }]}>
              Choisissez Entrée ou Sortie puis scannez directement le QR Code du site depuis l&apos;application.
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

            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: radius.md,
                borderWidth: 1,
                backgroundColor: lat !== '' && lng !== '' ? colors.successSoft : colors.background,
                borderColor: lat !== '' && lng !== '' ? colors.successBorder : colors.border,
                marginBottom: 12,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, minWidth: 0 }}>
                <Ionicons
                  name="location-outline"
                  size={14}
                  color={lat !== '' && lng !== '' ? colors.successText : colors.textMuted}
                />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '600',
                    color: lat !== '' && lng !== '' ? colors.successText : colors.textMuted,
                    flexShrink: 1,
                  }}
                >
                  {lat !== '' && lng !== ''
                    ? `Position GPS prête${gpsAccuracy !== null ? ` (±${gpsAccuracy}m)` : ''}`
                    : 'GPS vérifié automatiquement au scan'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={handleCaptureGps}
                disabled={geoLoading}
                style={{
                  borderWidth: 1,
                  borderColor: colors.teal,
                  borderRadius: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Ionicons name="navigate-outline" size={12} color={colors.teal} />
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.teal }}>
                  {geoLoading ? 'Localisation...' : lat !== '' ? 'Actualiser' : 'Détecter GPS'}
                </Text>
              </TouchableOpacity>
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
                  {matchedSite.latitude != null && distanceM !== null
                    ? isWithinZone
                      ? ` (Sur site · ${distanceM}m)`
                      : ` (Hors zone · ${distanceM}m > ${allowedRadius}m)`
                    : ''}
                </Text>
              </View>
            )}

            {(Boolean(scannedQrValue) || showManualFallback) && (
              <Button
                title={`Valider le pointage (${typePointage === 'sortie' ? 'Sortie' : 'Entrée'})`}
                loading={clockMutation.isPending || enrollMobileMutation.isPending}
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

                <TextInput
                  style={s.input}
                  placeholder="Latitude GPS"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={lat}
                  onChangeText={setLat}
                />
                <TextInput
                  style={s.input}
                  placeholder="Longitude GPS"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={lng}
                  onChangeText={setLng}
                />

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
                            setSelectedSiteId(String(site.id));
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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Ionicons name="time-outline" size={16} color={colors.teal} />
              <Text style={[s.title, { fontSize: 14.5 }]}>Derniers pointages QR</Text>
            </View>
            {recentClocksQuery.isLoading ? (
              <Text style={s.muted}>Chargement...</Text>
            ) : recentClocks.length === 0 ? (
              <Text style={s.muted}>Aucun pointage QR récent enregistré.</Text>
            ) : (
              recentClocks.map((pt, idx) => {
                const empName =
                  [pt.employe_prenom || pt.employe?.prenom, pt.employe_nom || pt.employe?.nom]
                    .filter(Boolean)
                    .join(' ') || `Employé #${pt.employe_id}`;
                const isSortie = String(pt.type_pointage || pt.type || '').toLowerCase() === 'sortie';
                const isLate = Boolean(pt.en_retard || pt.retard_minutes > 0 || pt.statut_presence === 'retard');
                return (
                  <View key={pt.id || idx} style={s.recentRow}>
                    <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.text }}>
                        {empName}
                      </Text>
                      <Text style={s.muted}>
                        {pt.site_nom || matchedSite?.nom || 'Site'} •{' '}
                        {formatClockTime(pt.date_heure || pt.horodatage || pt.date || pt.created_at)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6, flexShrink: 0 }}>
                      {isLate && <Badge label="Retard" tone="warning" />}
                      <Badge label={isSortie ? 'Sortie' : 'Entrée'} tone={isSortie ? 'neutral' : 'success'} />
                    </View>
                  </View>
                );
              })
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
  selectedSiteId,
  selectedDeptId,
  deviceId,
  enrollMutation,
  unlinkMutation,
}) {
  const { width } = useWindowDimensions();
  const empQrSize = width < 380 ? 110 : 128;
  const [empSearch, setEmpSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('tous');
  const [selectedEmp, setSelectedEmp] = useState(null);

  const empQuery = useQuery({
    queryKey: ['mobile-enroll-emps', targetEntId, selectedSiteId, selectedDeptId],
    queryFn: () =>
      employesApi.list({
        entreprise_id: targetEntId || undefined,
        site_id: selectedSiteId || undefined,
        departement_id: selectedDeptId || undefined,
        limit: 200,
      }),
    enabled: Boolean(targetEntId),
  });

  const emps = empQuery.data || [];
  const scopedEmps = emps.filter((e) => {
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

  const empQrPayload = selectedEmp ? buildEmployeeEnrollQrPayload(selectedEmp, targetEntId) : '';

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
        Sélectionnez un employé pour afficher son QR Code personnel scannable depuis son application (Pointer → Scanner mon QR d&apos;inscription).
      </Text>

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
                    <QrMatrixMobile value={empQrPayload} targetSize={empQrSize} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.teal }}>
                        QR Code personnel à scanner
                      </Text>
                      <Text style={s.muted}>
                        L&apos;employé scanne ce QR Code avec son smartphone pour s&apos;inscrire.
                      </Text>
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
                      onPress={async () => {
                        await Clipboard.setStringAsync(empQrPayload);
                        Alert.alert('Copié', 'Code QR de secours copié');
                      }}
                    >
                      <Ionicons name="copy-outline" size={14} color={colors.text} />
                      <Text style={s.copyText}>Copier secours</Text>
                    </TouchableOpacity>
                    {isBound && (
                      <TouchableOpacity
                        style={[s.copyBtn, { marginTop: 0, borderColor: colors.dangerBorder, backgroundColor: colors.dangerSoft }]}
                        onPress={() => confirmUnlinkEmp(emp)}
                      >
                        <Ionicons name="unlink-outline" size={14} color={colors.dangerText} />
                        <Text style={[s.copyText, { color: colors.dangerText }]}>Délier</Text>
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
let s = makeSForTheme();
