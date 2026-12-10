import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import {
  QrCode,
  Smartphone,
  MapPin,
  Navigation,
  Copy,
  CheckCircle2,
  AlertTriangle,
  Link2,
  Camera,
  ChevronDown,
  ChevronUp,
  FileDown,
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
import { ROLES } from '../../../config/roles';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import RealQrCode from '../../../components/ui/RealQrCode';
import QrCameraScannerModal from '../../../components/QrCameraScannerModal';
import {
  getOrCreateDeviceId,
  getBrowserPosition,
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
import { Loading, EmptyState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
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

async function downloadSitePosterPdf({ entrepriseNom, site, payload }) {
  const dataUrl = await QRCode.toDataURL(String(payload), {
    width: 640,
    margin: 2,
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
    'Scannez ce QR Code avec l’application TalentSphere (onglet Pointer)',
    w / 2,
    206,
    { align: 'center' }
  );

  const hasGps = site.latitude != null && site.longitude != null;
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(10);
  doc.text(
    hasGps
      ? `Contrôle GPS actif — rayon autorisé : ${site.rayon_metres || 100} m`
      : 'Contrôle GPS non configuré sur ce site',
    w / 2,
    214,
    { align: 'center' }
  );

  doc.setFontSize(9);
  doc.text(`Code secours : ${payload}`, w / 2, 224, { align: 'center' });

  const slug = String(site.nom || 'site')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`affiche-qr-${slug || 'site'}.pdf`);
}

export default function QrCodeModuleScreen({ activeTab = 'sites_qr', onNavigateAdmin }) {
  const qc = useQueryClient();
  const { user } = useAuth();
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
  const [feedback, setFeedback] = useState(null);
  const [confirmUnlinkLocal, setConfirmUnlinkLocal] = useState(false);
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [enrolledInfo, setEnrolledInfo] = useState(() => getEnrolledMobileInfo());
  const [offlineQueue, setOfflineQueue] = useState(() => getOfflineClockQueue());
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
    setScannedQrValue('');
  }, [targetEntId]);

  const sitesQuery = useQuery({
    queryKey: ['qr-sites', targetEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(targetEntId || undefined),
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

  const sites = useMemo(() => sitesQuery.data || [], [sitesQuery.data]);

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

  const matchedSite =
    sites.find((s) => String(s.id) === String((!isEnrollQr && parsedQr.site_id) || pointerSiteId)) ||
    sites.find((s) => String(s.id) === String(pointerSiteId));

  const distanceM =
    matchedSite?.latitude != null && matchedSite?.longitude != null && lat !== '' && lng !== ''
      ? haversineDistanceMeters(lat, lng, matchedSite.latitude, matchedSite.longitude)
      : null;

  const allowedRadius = Number(matchedSite?.rayon_metres || 100);
  const isWithinZone = distanceM !== null && distanceM <= allowedRadius;

  const enrollMobileMutation = useMutation({
    mutationFn: ({ employeId, payload }) => employesApi.enrollMobile(employeId, payload),
    onSuccess: (res, vars) => {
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
      const payload = {
        mobile_device_id: null,
        ...(typeof emp === 'object' && emp.device_id !== undefined ? { device_id: null } : {}),
      };
      return employesApi.update(empId, payload);
    },
    onSuccess: (_, emp) => {
      const empId = typeof emp === 'object' ? emp.id : emp;
      qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
      if (enrolledInfo && String(enrolledInfo.employe_id) === String(empId)) {
        saveEnrolledMobileInfo(null);
        setEnrolledInfo(null);
      }
      setFeedback({ type: 'success', message: 'Appareil délié avec succès.' });
    },
    onError: (err) => {
      setFeedback({ type: 'error', message: err.message || 'Impossible de délier cet appareil.' });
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
      const msg = res?.message || `Pointage QR (${typePointage}) enregistré par HTTP (0 MQTT) !`;
      setFeedback({ type: 'success', message: msg });
      markLocalEntityMutation('pointage');
      const isLate = Boolean(res?.en_retard || res?.retard_minutes > 0 || res?.statut_presence === 'retard');
      notify({
        nature: isLate ? 'retard' : 'pointage',
        tone: isLate ? 'warning' : 'success',
        title: isLate ? `Pointage QR en retard (${typePointage})` : `Pointage QR enregistré (${typePointage})`,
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

  const handleCaptureGps = useCallback(async () => {
    setGeoLoading(true);
    try {
      const pos = await getBrowserPosition();
      setLat(String(pos.latitude));
      setLng(String(pos.longitude));
      setGpsAccuracy(pos.accuracy || null);
      return pos;
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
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
      setFeedback(null);

      const parsed = parseQrPayload(code);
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
      if (lat === '' || lng === '') {
        await handleCaptureGps();
      }
      const siteFound = sites.find((s) => String(s.id) === String(parsed.site_id));
      setFeedback({
        type: 'success',
        message: siteFound
          ? `QR Code scanné : ${siteFound.nom}. Choisissez Entrée ou Sortie pour valider.`
          : 'QR Code de site scanné. Vérifiez le GPS puis validez.',
      });
    },
    [deviceId, enrollMobileMutation, handleCaptureGps, lat, lng, setSelectedSiteId, sites, targetEntId]
  );

  if (activeTab === 'pointages') {
    return <PointagesScreen defaultMethode="qrcode" />;
  }

  if (entreprises.isLoading || entreprises.isModulesLoading) {
    return <Loading />;
  }

  if (isGlobal && subscribedEnts.length === 0) {
    return (
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <QrCode size={22} color={colors.teal} />
          <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
            Module QR Code & Mobile
          </div>
        </div>
        <div style={{ fontSize: 14, color: colors.textMuted, lineHeight: '20px', marginBottom: 12 }}>
          Aucune entreprise n&apos;a encore le module <strong>QR Code</strong> activé. Activez-le
          pour une entreprise cliente dans <strong>Administration &gt; Équipements &amp; Licences</strong>.
        </div>
        {onNavigateAdmin && (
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

  const handleSubmitPointer = (e) => {
    e.preventDefault();
    setFeedback(null);

    if (isEnrollQr) {
      if (!parsedQr.employe_id) {
        setFeedback({ type: 'error', message: "QR Code d'enrôlement invalide." });
        return;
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

    if (!matchedSite) {
      setFeedback({ type: 'error', message: 'Veuillez scanner le QR Code du site.' });
      return;
    }
    if (lat === '' || lng === '') {
      setFeedback({ type: 'error', message: 'Position GPS requise pour valider votre présence sur site.' });
      return;
    }
    if (matchedSite.latitude != null && matchedSite.longitude != null && !isWithinZone) {
      setFeedback({
        type: 'error',
        message: `Hors périmètre : vous êtes à ${distanceM}m du site (rayon autorisé : ${allowedRadius}m).`,
      });
      return;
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

  const copyPayload = async (txt) => {
    try {
      await navigator.clipboard.writeText(txt);
      setFeedback({ type: 'success', message: 'Code QR copié.' });
    } catch {
      setFeedback({ type: 'error', message: 'Copie impossible' });
    }
  };

  const handleDownloadPoster = async (site, payload) => {
    try {
      await downloadSitePosterPdf({
        entrepriseNom: selectedEntObj?.nom || '',
        site,
        payload,
      });
      setFeedback({ type: 'success', message: `Affiche PDF générée pour ${site.nom}.` });
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || "Impossible de générer l'affiche PDF." });
    }
  };

  const displayedSites = selectedSiteId
    ? sites.filter((s) => String(s.id) === String(selectedSiteId))
    : sites;

  const recentClocks = (recentClocksQuery.data || []).slice(0, 5);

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

      {activeTab === 'sites_qr' && (
        <>
          <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 12 }}>
            Affichez ou imprimez ce QR Code sur le site : les employés déjà inscrits le scannent directement avec la caméra de leur téléphone pour pointer (0 minute MQTT).
          </div>

          {sitesQuery.isLoading ? (
            <Loading />
          ) : displayedSites.length === 0 ? (
            <EmptyState message="Aucun site configuré pour cette entreprise" />
          ) : (
            displayedSites.map((site) => {
              const payload = buildSiteQrPayload(site);
              const hasGps = site.latitude != null && site.longitude != null;
              return (
                <Card key={site.id} style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                    <RealQrCode value={payload} size={140} />
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>{site.nom}</div>
                      <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                        {site.adresse || site.ville || 'Site'}
                      </div>
                      <div style={{ marginTop: 6 }}>
                        <Badge
                          label={hasGps ? `Géofence ${site.rayon_metres || 100}m` : 'GPS à configurer'}
                          tone={hasGps ? 'success' : 'warning'}
                        />
                      </div>
                      {!hasGps && (
                        <div style={{ fontSize: 11.5, color: colors.warningText, marginTop: 6 }}>
                          Ajoutez les coordonnées GPS dans Organisation &gt; Sites pour verrouiller le pointage sur place.
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                        <button
                          type="button"
                          onClick={() => handleDownloadPoster(site, payload)}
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
                          onClick={() => copyPayload(payload)}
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
          onCopy={copyPayload}
        />
      )}

      {activeTab === 'pointer' && (
        <>
          <Card>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Smartphone size={18} color={colors.teal} />
              <span style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
                Application Employé — Scan QR & GPS
              </span>
            </div>

            <div
              style={{
                backgroundColor: colors.background,
                padding: 10,
                borderRadius: 8,
                marginBottom: 10,
                fontSize: 12,
                color: colors.textMuted,
              }}
            >
              <div>
                <strong>ID unique appareil :</strong> <code>{deviceId}</code>
              </div>
              <div style={{ marginTop: 4 }}>
                Connexion HTTP directe (aucune session MQTT — consommation nulle).
              </div>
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
                      Téléphone inscrit :{' '}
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
                        onClick={() => {
                          saveEnrolledMobileInfo(null);
                          setEnrolledInfo(null);
                          setConfirmUnlinkLocal(false);
                        }}
                        style={{
                          background: colors.danger,
                          border: 'none',
                          borderRadius: 6,
                          padding: '2px 8px',
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#fff',
                          cursor: 'pointer',
                        }}
                      >
                        Confirmer
                      </button>
                    </div>
                  )}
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
                <strong>Session employé active :</strong>{' '}
                {[user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || user?.email}.
                Scannez le QR Code du site pour enregistrer votre pointage.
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
                <strong>Téléphone non inscrit :</strong> Scannez d&apos;abord votre QR Code personnel fourni par les RH pour lier cet appareil avant de pointer.
              </div>
            )}

            {/* Boutons principaux de scan caméra */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              {(!enrolledInfo || !enrolledMatchesEnt) && !isEmployee && (
                <button
                  type="button"
                  onClick={() => {
                    setScannerMode('enroll');
                    setScannerOpen(true);
                  }}
                  style={{
                    flex: 1,
                    minWidth: 200,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '13px 16px',
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: colors.primary,
                    color: '#fff',
                    fontSize: 14,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Camera size={18} />
                  <span>Scanner mon QR d&apos;inscription</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setScannerMode(enrolledInfo ? 'clock' : 'auto');
                  setScannerOpen(true);
                }}
                style={{
                  flex: 1,
                  minWidth: 200,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '13px 16px',
                  borderRadius: 10,
                  border: 'none',
                  backgroundColor: colors.teal,
                  color: '#fff',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Camera size={18} />
                <span>
                  {enrolledInfo ? 'Scanner le QR du site pour pointer' : 'Scanner un QR Code (Caméra)'}
                </span>
              </button>
            </div>

            <form onSubmit={handleSubmitPointer}>
              {matchedSite && !isEnrollQr && (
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
                  <strong>Site sélectionné :</strong> {matchedSite.nom}
                  {scannedQrValue && parsedQr.kind === 'clock' ? ' (QR scanné)' : ''}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: colors.textMuted, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={13} />
                  Position GPS actuelle
                  {gpsAccuracy !== null && (
                    <span
                      style={{
                        marginLeft: 6,
                        color: gpsAccuracy > 120 ? colors.warning : colors.successText,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      (±{gpsAccuracy}m)
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={geoLoading}
                  style={{
                    background: 'none',
                    border: `1px solid ${colors.teal}`,
                    borderRadius: 6,
                    padding: '4px 8px',
                    fontSize: 12,
                    fontWeight: 600,
                    color: colors.teal,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Navigation size={12} />
                  <span>{geoLoading ? 'Localisation...' : 'Détecter GPS'}</span>
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="number"
                  step="any"
                  placeholder="Latitude"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  style={{ flex: 1 }}
                />
                <input
                  className="input"
                  type="number"
                  step="any"
                  placeholder="Longitude"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  style={{ flex: 1 }}
                />
              </div>

              {matchedSite && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    marginBottom: 12,
                    fontSize: 13,
                    backgroundColor:
                      matchedSite.latitude == null
                        ? colors.warningSoft
                        : distanceM === null
                          ? colors.background
                          : isWithinZone
                            ? colors.successSoft
                            : colors.dangerSoft,
                    color:
                      matchedSite.latitude == null
                        ? colors.warningText
                        : distanceM === null
                          ? colors.textMuted
                          : isWithinZone
                            ? colors.successText
                            : colors.dangerText,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  {isWithinZone ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  <span>
                    {matchedSite.latitude == null
                      ? 'Ce site n’a pas encore de coordonnées GPS configurées.'
                      : distanceM === null
                        ? `Rayon requis : ${allowedRadius}m — détectez votre position GPS.`
                        : isWithinZone
                          ? `Sur site (${distanceM}m / max ${allowedRadius}m) — pointage autorisé`
                          : `Hors site (${distanceM}m > max ${allowedRadius}m)`}
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                {[
                  ['entree', 'Entrée'],
                  ['sortie', 'Sortie'],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTypePointage(k)}
                    style={{
                      flex: 1,
                      padding: 10,
                      borderRadius: 8,
                      border: `1px solid ${typePointage === k ? colors.teal : colors.border}`,
                      backgroundColor: typePointage === k ? colors.teal : colors.card,
                      color: typePointage === k ? '#fff' : colors.text,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.teal }}
                disabled={clockMutation.isPending || enrollMobileMutation.isPending}
              >
                {clockMutation.isPending || enrollMobileMutation.isPending ? (
                  <span className="spinner-sm" />
                ) : (
                  `Valider le pointage (${typePointage})`
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowManualFallback((v) => !v)}
                style={{
                  marginTop: 12,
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
                <span>Saisie manuelle de secours (si caméra indisponible)</span>
              </button>

              {showManualFallback && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${colors.border}` }}>
                  <select
                    className="input"
                    value={pointerSiteId}
                    onChange={(e) => {
                      const sid = e.target.value;
                      setPointerSiteId(sid);
                      setSelectedSiteId(sid);
                      const found = sites.find((s) => String(s.id) === String(sid));
                      if (found) setScannedQrValue(buildSiteQrPayload(found));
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Clock size={16} color={colors.teal} />
              <span style={{ fontSize: 14.5, fontWeight: 700, color: colors.text }}>
                Derniers pointages QR
              </span>
            </div>
            {recentClocksQuery.isLoading ? (
              <div style={{ fontSize: 12.5, color: colors.textMuted }}>Chargement...</div>
            ) : recentClocks.length === 0 ? (
              <div style={{ fontSize: 12.5, color: colors.textMuted }}>
                Aucun pointage QR récent enregistré.
              </div>
            ) : (
              recentClocks.map((pt, idx) => {
                const empName =
                  [pt.employe_prenom || pt.employe?.prenom, pt.employe_nom || pt.employe?.nom]
                    .filter(Boolean)
                    .join(' ') || `Employé #${pt.employe_id}`;
                const isSortie = String(pt.type_pointage || pt.type || '').toLowerCase() === 'sortie';
                const isLate = Boolean(pt.en_retard || pt.retard_minutes > 0 || pt.statut_presence === 'retard');
                return (
                  <div
                    key={pt.id || idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 0',
                      borderTop: `1px solid ${colors.border}`,
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: colors.text }}>
                        {empName}
                      </div>
                      <div style={{ fontSize: 11.5, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                        {pt.site_nom || matchedSite?.nom || 'Site'} •{' '}
                        {formatClockTime(pt.date_heure || pt.horodatage || pt.date || pt.created_at)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      {isLate && <Badge label="Retard" tone="warning" />}
                      <Badge label={isSortie ? 'Sortie' : 'Entrée'} tone={isSortie ? 'neutral' : 'success'} />
                    </div>
                  </div>
                );
              })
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
        onScan={handleQrScanned}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}

function EmployeeMobileEnrollSection({
  targetEntId,
  selectedSiteId,
  selectedDeptId,
  deviceId,
  enrollMutation,
  unlinkMutation,
  onCopy,
}) {
  const [empSearch, setEmpSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('tous');
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [confirmUnlinkEmpId, setConfirmUnlinkEmpId] = useState(null);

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

  return (
    <div>
      <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 10 }}>
        Sélectionnez un employé pour afficher son <strong>QR Code d&apos;inscription</strong> scannable. L&apos;employé ouvre son application et scanne ce QR Code avec sa caméra pour lier son smartphone sans consommer de minutes MQTT.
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
                  <RealQrCode value={empQrPayload} size={156} />
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontSize: 13, fontWeight: '700', color: colors.teal, marginBottom: 4 }}>
                      QR Code personnel à scanner par l&apos;employé
                    </div>
                    <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 8, lineHeight: '18px' }}>
                      Demandez à {[emp.prenom, emp.nom].filter(Boolean).join(' ')} de scanner ce QR Code depuis son application (onglet <strong>Pointer → Scanner mon QR d&apos;inscription</strong>).
                    </div>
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
                      <button
                        type="button"
                        className="btn"
                        disabled={enrollMutation.isPending}
                        style={{ width: 'auto', backgroundColor: colors.teal, padding: '6px 12px', fontSize: 12 }}
                        onClick={(e) => {
                          e.stopPropagation();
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
                          });
                        }}
                      >
                        {enrollMutation.isPending ? 'Inscription...' : 'Inscrire cet appareil (test)'}
                      </button>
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
                            <span>Délier</span>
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
