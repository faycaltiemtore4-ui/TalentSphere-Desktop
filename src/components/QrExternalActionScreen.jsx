import { QrRhEmployee } from './QrRhEnrollment';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  QrCode,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  LogIn,
  ArrowRight,
  Clock,
  Smartphone,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { employesApi } from '../features/employes/api';
import { pointagesApi } from '../features/pointages/api';
import { pointeusesApi } from '../features/pointeuses/api';
import client, { setAuthToken, isWebCookieAuthMode } from '../services/http/client';
import { isWebBrowser } from '../utils/platform';
import { secureStore } from '../services/storage/secureStore';
import {
  parseQrPayload,
  buildUniversalQrUrl,
  getPublicQrBaseUrl,
  evaluateSiteGeofence,
  getOrCreateDeviceId,
  getMobilePlatformName,
  generateClockEventId,
  getBrowserPosition,
  getEnrolledMobileInfo,
  saveEnrolledMobileInfo,
  enqueueOfflineClock,
  getOfflineClockQueue,
  removeOfflineClockById,
} from '../utils/deviceGeo';
import { qrMetaFromWebUrl } from '../utils/qrWebLink';
import {
  resolveLoginCandidates,
  getLastLoginIdentifier,
  saveLastLoginIdentifier,
} from '../utils/employeeAccount';
import {
  pairPointagesIntoSessions,
  sortPairedSessions,
} from '../utils/pointagePairing';
import PairedPointagesTable from './PairedPointagesTable';
import { colors } from '../theme/colors';
import { useI18n } from '../context/I18nContext';

export default function QrExternalActionScreen({ rawQr, qrMeta = null, onDone }) {
  const parsed = parseQrPayload(rawQr);
  const [rhFlowBypassed, setRhFlowBypassed] = useState(false);
  // QR d'enrôlement statique OU signé : le flux web s'affiche dans les deux cas.
  if (isWebBrowser() && parsed.kind === 'enroll' && !rhFlowBypassed) {
    return (
      <QrRhEmployee
        key={parsed.raw}
        parsed={parsed}
        onDone={onDone}
        onFallback={() => setRhFlowBypassed(true)}
      />
    );
  }
  return <ExistingQrExternalActionScreen rawQr={rawQr} qrMeta={qrMeta} onDone={onDone} />;
}

function ExistingQrExternalActionScreen({ rawQr, qrMeta = null, onDone }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { isAuthenticated, token, user, login, refreshProfile } = useAuth();
  const authed = Boolean(user && (isAuthenticated || token));

  const parsed = useMemo(() => parseQrPayload(rawQr), [rawQr]);
  const resolvedQrMeta = useMemo(() => qrMeta || qrMetaFromWebUrl(rawQr), [qrMeta, rawQr]);
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [enrolledInfo, setEnrolledInfo] = useState(() => getEnrolledMobileInfo());

  const [identifier, setIdentifier] = useState(() => getLastLoginIdentifier());
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [showFallbackLogin, setShowFallbackLogin] = useState(false);
  const [serverAuthBlocked, setServerAuthBlocked] = useState(false);

  const autoEnrolledRef = useRef(false);
  const pendingAutoClockRef = useRef(false);
  const [gpsStatus, setGpsStatus] = useState(null);
  const [checkingGps, setCheckingGps] = useState(false);
  const [actionResult, setActionResult] = useState(null);
  const [sortKey, setSortKey] = useState('date');
  const [sortDir, setSortDir] = useState('desc');

  const employeeSelfId = user?.employe_id ?? user?.employee_id ?? user?.employe?.id ?? null;
  const resolvedEmployeId =
    enrolledInfo?.employe_id || employeeSelfId || (parsed.kind === 'enroll' ? parsed.employe_id : null);
  const sitesQuery = useQuery({
    queryKey: ['qr-external-sites', authed, parsed.entreprise_id || user?.entreprise_id],
    queryFn: () =>
      pointeusesApi
        .sitesForEntreprise(parsed.entreprise_id || user?.entreprise_id || undefined, {
          skipAuthLogout: true,
        })
        .catch(() => []),
    enabled: Boolean(parsed.kind === 'clock' && (authed || parsed.entreprise_id)),
    retry: false,
  });

  const matchedSite = useMemo(() => {
    const list = sitesQuery.data || [];
    const serverSite = list.find((s) => String(s.id) === String(parsed.site_id)) || null;
    if (serverSite) {
      const serverHasGps =
        serverSite.latitude != null &&
        serverSite.longitude != null &&
        serverSite.latitude !== '' &&
        serverSite.longitude !== '' &&
        Number.isFinite(Number(serverSite.latitude)) &&
        Number.isFinite(Number(serverSite.longitude));
      if (serverHasGps || !resolvedQrMeta) return serverSite;
      return {
        ...serverSite,
        latitude: resolvedQrMeta.latitude,
        longitude: resolvedQrMeta.longitude,
        rayon_metres: serverSite.rayon_metres || resolvedQrMeta.rayon_metres || 100,
      };
    }
    if (!parsed.site_id) return null;
    return {
      id: parsed.site_id,
      entreprise_id: parsed.entreprise_id || user?.entreprise_id || undefined,
      nom: resolvedQrMeta?.nom || `Site #${parsed.site_id}`,
      latitude: resolvedQrMeta?.latitude ?? null,
      longitude: resolvedQrMeta?.longitude ?? null,
      rayon_metres: resolvedQrMeta?.rayon_metres ?? 100,
    };
  }, [sitesQuery.data, parsed.site_id, parsed.entreprise_id, user?.entreprise_id, resolvedQrMeta]);

  // QR de site permanent : pointage possible sans connexion ni signature.
  const canAttemptClock = Boolean(authed || (parsed.kind === 'clock' && parsed.valid && !parsed.expired));
  // QR permanent (statique) OU signé : le lien de repli navigateur est proposé
  // dans les deux cas (contournement des navigateurs intégrés sans GPS).
  const scanLink =
    parsed.valid && !parsed.expired
      ? buildUniversalQrUrl(parsed.raw, getPublicQrBaseUrl(), matchedSite)
      : '';
  const copyBrowserLink = async () => {
    try {
      await navigator.clipboard.writeText(scanLink);
      setActionResult({ type: 'success', title: t('qrWeb.linkCopied'), message: t('qrWeb.linkCopiedMsg') });
    } catch {
      setActionResult({ type: 'error', title: t('qrWeb.copyUnavailable'), message: t('qrWeb.copyUnavailableMsg') });
    }
  };

  useEffect(() => {
    if (!authed || enrolledInfo?.employe_id || !deviceId) return undefined;
    let cancelled = false;
    employesApi
      .findByDevice(deviceId, { skipAuthLogout: true })
      .then((emp) => {
        if (cancelled || !emp?.id) return;
        const restored = {
          employe_id: emp.id,
          entreprise_id: emp.entreprise_id || parsed.entreprise_id || '',
          matricule: emp.matricule || '',
          nom: [emp.prenom, emp.nom].filter(Boolean).join(' '),
          device_id: deviceId,
          enrolled_at: new Date().toISOString(),
        };
        saveEnrolledMobileInfo(restored);
        setEnrolledInfo(restored);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authed, deviceId, enrolledInfo?.employe_id, parsed.entreprise_id]);

  const recentClocksQuery = useQuery({
    queryKey: ['qr-external-clocks', parsed.entreprise_id || user?.entreprise_id, resolvedEmployeId || 'self'],
    queryFn: async () => {
      try {
        const res = await pointagesApi.list({
          methode: 'qrcode',
          limit: 50,
          ...((parsed.entreprise_id || user?.entreprise_id)
            ? { entreprise_id: parsed.entreprise_id || user?.entreprise_id }
            : {}),
          ...(resolvedEmployeId ? { employe_id: resolvedEmployeId } : {}),
        });
        return res.items || [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(authed && parsed.kind === 'clock'),
  });

  const enrollMutation = useMutation({
    mutationFn: async ({ employeId, payload }) => {
      try {
        return await employesApi.enrollMobile(employeId, payload, { skipAuthLogout: !authed });
      } catch (err) {
        if (authed && err?.status === 403 && parsed.signed) {
          const { data } = await client.post(
            '/api/qr-enrolements/request',
            { token: payload.qr_token, device_id: payload.device_id },
            { skipAuthLogout: true }
          );
          // Enrôlement automatique : le claim lie immédiatement le téléphone.
          if (data?.already_enrolled) return data;
          const { data: claimed } = await client.post(
            '/api/qr-enrolements/' + encodeURIComponent(data.id) + '/claim',
            { secret: data.secret, device_id: payload.device_id },
            { skipAuthLogout: true }
          );
          if (claimed?.status !== 'approved') {
            throw new Error(claimed?.message || t('qrWeb.enrollUnavailableRetry'));
          }
          return claimed;
        }
        throw err;
      }
    },
    onSuccess: async (res, vars) => {
      setServerAuthBlocked(false);
      if (res?.token && !isWebCookieAuthMode()) {
        setAuthToken(res.token);
        await secureStore.setToken(res.token).catch(() => {});
      }
      const resolvedNom =
        [res?.employe?.prenom || res?.prenom, res?.employe?.nom || res?.nom]
          .filter(Boolean)
          .join(' ') ||
        (parsed.matricule ? `${t('qrWeb.matriculePrefix')} ${parsed.matricule}` : `${t('qrWeb.employeeHash')}${vars.employeId}`);
      const nextInfo = {
        employe_id: vars.employeId,
        entreprise_id: parsed.entreprise_id || user?.entreprise_id || '',
        matricule: parsed.matricule || res?.matricule || res?.employe?.matricule || '',
        nom: resolvedNom,
        device_id: deviceId,
        enrolled_at: new Date().toISOString(),
      };
      saveEnrolledMobileInfo(nextInfo);
      setEnrolledInfo(nextInfo);
      refreshProfile?.().catch(() => {});
      qc.invalidateQueries({ queryKey: ['employes'] });
      setActionResult({
        type: 'success',
        title: t('qrWeb.phoneEnrolled'),
        message:
          res?.message ||
          t('qrWeb.phoneEnrolledMsg')
            .replace('{device}', deviceId)
            .replace('{name}', resolvedNom),
      });
    },
    onError: (err) => {
      if (err?.status === 401) {
        setServerAuthBlocked(true);
        setActionResult({
          type: 'error',
          title: t('qrWeb.serverAuthRequired'),
          message: t('qrWeb.serverAuthRequiredMsg'),
        });
        return;
      }
      if (err?.status === 403) {
        setActionResult({
          type: 'error',
          title: t('qrWeb.accessDenied'),
          message: err?.message || t('qrWeb.accessDeniedMsg'),
        });
        return;
      }
      setActionResult({
        type: 'error',
        title: t('qrWeb.enrollFailed'),
        message: err?.message || t('qrWeb.enrollFailedMsg'),
      });
    },
  });

  useEffect(() => {
    if (
      !authed || parsed.kind !== 'enroll' ||
      !parsed.valid ||
      parsed.expired ||
      autoEnrolledRef.current ||
      enrollMutation.isPending ||
      actionResult
    ) {
      return;
    }
    autoEnrolledRef.current = true;
    const plat = getMobilePlatformName();
    enrollMutation.mutate({
      employeId: parsed.employe_id,
      payload: {
        device_id: deviceId,
        qr_token: parsed.raw,
        platform: plat === 'web' ? 'android' : plat,
        entreprise_id: parsed.entreprise_id || user?.entreprise_id || undefined,
      },
    });
  }, [authed, parsed, deviceId, user?.entreprise_id, enrollMutation, actionResult]);

  // File hors-ligne web : renvoi automatique des pointages en attente.
  // La déduplication serveur par event_id garantit qu'aucun doublon n'est créé.
  const flushQueuedClocks = async () => {
    const queue = getOfflineClockQueue();
    if (queue.length === 0) return 0;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
    let sent = 0;
    for (const entry of queue) {
      try {
        await pointagesApi.pointageMobile(entry.payload, { skipAuthLogout: true });
        removeOfflineClockById(entry.id);
        sent += 1;
      } catch (err) {
        if (err?.status === 401) {
          // Enrôlement expiré/supprimé : inutile de retenter ce pointage.
          removeOfflineClockById(entry.id);
        }
        // Sinon : serveur momentanément indisponible, on garde pour plus tard.
      }
    }
    return sent;
  };

  // Au retour sur la page (et dès que le réseau revient), on synchronise la file.
  useEffect(() => {
    if (parsed.kind !== 'clock') return undefined;
    flushQueuedClocks().catch(() => {});
    const onOnline = () => {
      flushQueuedClocks().catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [parsed.kind]);

  const clockMutation = useMutation({
    mutationFn: (payload) =>
      pointagesApi.pointageMobile(payload, { skipAuthLogout: !authed }),
    onSuccess: (res) => {
      setServerAuthBlocked(false);
      qc.invalidateQueries({ queryKey: ['qr-external-clocks'] });
      qc.invalidateQueries({ queryKey: ['qr-recent-clocks'] });
      qc.invalidateQueries({ queryKey: ['pointages'] });
      qc.invalidateQueries({ queryKey: ['presences'] });
      if (!enrolledInfo && res?.employe?.id) {
        const restored = {
          employe_id: res.employe.id,
          entreprise_id: res.employe.entreprise_id || parsed.entreprise_id || '',
          matricule: res.employe.matricule || '',
          nom: [res.employe.prenom, res.employe.nom].filter(Boolean).join(' '),
          device_id: deviceId,
          enrolled_at: new Date().toISOString(),
        };
        saveEnrolledMobileInfo(restored);
        setEnrolledInfo(restored);
      }
      // Le serveur détermine automatiquement entrée/sortie (dernier pointage du jour).
      const recordedType = String(res?.type_pointage || res?.pointage?.type_pointage || '').toLowerCase();
      setActionResult({
        type: 'success',
        title:
          recordedType === 'sortie'
            ? t('qrWeb.exitSaved')
            : recordedType === 'entree'
              ? t('qrWeb.entrySaved')
              : t('qrWeb.clockSaved'),
        message:
          res?.message ||
          t('qrWeb.clockValidated').replace('{site}', matchedSite?.nom || t('qrWeb.siteWord')),
      });
    },
    onError: (err, payload) => {
      if (err?.status === 401) {
        setServerAuthBlocked(true);
        setActionResult({
          type: 'error',
          title: t('qrWeb.phoneNotEnrolled'),
          message: t('qrWeb.phoneNotEnrolledMsg'),
        });
        return;
      }
      const transient =
        !err?.status ||
        err.status >= 500 ||
        err.code === 'ECONNABORTED' ||
        navigator.onLine === false;
      if (transient) {
        enqueueOfflineClock({
          site_nom: matchedSite?.nom || t('qrWeb.siteFallbackWord'),
          payload: { ...payload, horodatage: payload?.horodatage || new Date().toISOString() },
        });
        // Un serveur Render éteint met parfois ~60 s à se réveiller : on
        // retente la synchronisation en arrière-plan tant que la page est ouverte.
        [8000, 25000, 60000].forEach((delayMs) => {
          setTimeout(() => {
            flushQueuedClocks().catch(() => {});
          }, delayMs);
        });
        setActionResult({
          type: 'success',
          title: t('qrWeb.savedOffline'),
          message: t('qrWeb.savedOfflineMsg'),
        });
        return;
      }
      setActionResult({
        type: 'error',
        title: t('qrWeb.clockRefused'),
        message: err?.message || t('qrWeb.clockRefusedMsg'),
      });
    },
  });

  const handleClockSubmit = async () => {
    if (!matchedSite?.id) return;
    setActionResult(null);
    setCheckingGps(true);
    try {
      const pos = await getBrowserPosition(lang);
      setGpsStatus(pos);
      const geoCheck = evaluateSiteGeofence(matchedSite, pos, lang);
      // Site sans coordonnées côté web anonyme : le serveur tranchera (il connaît
      // la vraie position du site et applique la géofence officielle).
      if (!geoCheck.ok && geoCheck.reason !== 'missing_site_gps') {
        setActionResult({
          type: 'error',
          title: geoCheck.reason === 'out_of_range' ? t('qrWeb.blockedOffSite') : t('qrWeb.clockImpossible'),
          message: geoCheck.message,
        });
        return;
      }
      clockMutation.mutate({
        methode: 'qrcode',
        event_id: generateClockEventId(),
        site_id: matchedSite.id,
        employe_id: resolvedEmployeId || undefined,
        qr_token: parsed.raw,
        device_id: deviceId,
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
        is_mocked: Boolean(pos.is_mocked),
      });
    } catch (geoErr) {
      setActionResult({
        type: 'error',
        title: t('qrWeb.gpsRequiredTitle'),
        message: t('qrWeb.gpsRequiredMsg').replace(
          '{reason}',
          geoErr?.message || t('qrWeb.gpsDefaultReason')
        ),
      });
    } finally {
      setCheckingGps(false);
    }
  };

  useEffect(() => {
    if (authed && pendingAutoClockRef.current && parsed.kind === 'clock' && matchedSite?.id) {
      pendingAutoClockRef.current = false;
      handleClockSubmit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, parsed.kind, matchedSite?.id]);

  const handleQuickLogin = async (e) => {
    e.preventDefault();
    const candidates = resolveLoginCandidates(identifier);
    if (candidates.length === 0 || !password) {
      setLoginError(t('qrWeb.loginMissing'));
      return;
    }
    setLoginBusy(true);
    setLoginError('');
    try {
      let lastErr = null;
      let loggedIn = false;
      for (let i = 0; i < candidates.length; i += 1) {
        try {
          await login(candidates[i], password);
          loggedIn = true;
          break;
        } catch (err) {
          lastErr = err;
          if (err?.status && err.status !== 400 && err.status !== 401) {
            break;
          }
        }
      }
      if (!loggedIn) {
        throw lastErr || new Error(t('qrWeb.invalidCredentials'));
      }
      saveLastLoginIdentifier(identifier);
      const wasClockScreen = parsed.kind === 'clock';
      setServerAuthBlocked(false);
      setShowFallbackLogin(false);
      if (parsed.kind === 'enroll') {
        autoEnrolledRef.current = false;
        setActionResult(null);
      } else if (wasClockScreen) {
        setActionResult(null);
        pendingAutoClockRef.current = true;
      }
    } catch (err) {
      setLoginError(err?.message || t('qrWeb.invalidCredentials'));
    } finally {
      setLoginBusy(false);
    }
  };

  const pairedRows = useMemo(() => {
    const raw = recentClocksQuery.data || [];
    const sessions = pairPointagesIntoSessions(raw);
    return sortPairedSessions(sessions, sortKey, sortDir).slice(0, 12);
  }, [recentClocksQuery.data, sortKey, sortDir]);

  const handleSortChange = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const renderFallbackLoginForm = () => (
    <form
      onSubmit={handleQuickLogin}
      style={{
        marginTop: 12,
        paddingTop: 12,
        borderTop: `1px solid ${colors.border}`,
      }}
    >
      <div style={{ fontSize: 12.5, color: colors.textMuted, marginBottom: 8 }}>
        {t('qrWeb.fallbackLoginTitle')}
      </div>
      <input
        className="input"
        type="text"
        placeholder={t('qrWeb.identifierPlaceholder')}
        autoComplete="username"
        autoCapitalize="none"
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
      />
      <div style={{ position: 'relative', marginBottom: 10 }}>
        <input
          className="input"
          type={showPwd ? 'text' : 'password'}
          placeholder={t('qrWeb.passwordPlaceholder')}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={{ marginBottom: 0, paddingRight: 42 }}
        />
        <button
          type="button"
          onClick={() => setShowPwd((v) => !v)}
          aria-label={t('qrWeb.togglePwdAria')}
          style={{
            position: 'absolute',
            right: 10,
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: colors.textMuted,
          }}
        >
          {showPwd ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {loginError && (
        <div style={{ color: colors.dangerText, fontSize: 13, marginBottom: 10 }}>
          {loginError}
        </div>
      )}
      <button
        type="submit"
        className="btn"
        disabled={loginBusy}
        style={{ backgroundColor: parsed.kind === 'enroll' ? colors.primary : colors.teal }}
      >
        <LogIn size={17} />
        <span>
          {loginBusy
            ? t('qrWeb.loggingIn')
            : parsed.kind === 'enroll'
              ? t('qrWeb.connectAndFinish')
              : t('qrWeb.connectAndClock')}
        </span>
      </button>
    </form>
  );

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: colors.background,
        padding: '20px 16px 36px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      <div style={{ width: '100%', maxWidth: 520 }}>
        <div
          style={{
            backgroundColor: colors.card,
            borderRadius: 16,
            border: `1px solid ${colors.border}`,
            padding: 20,
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                backgroundColor: parsed.kind === 'enroll' ? colors.accentSurface : colors.tealSoft,
                color: parsed.kind === 'enroll' ? colors.primary : colors.teal,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {parsed.kind === 'enroll' ? <Smartphone size={20} /> : <QrCode size={20} />}
            </div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: colors.text }}>
                {parsed.kind === 'enroll'
                  ? t('qrWeb.singleDeviceEnroll')
                  : parsed.kind === 'clock'
                    ? t('qrWeb.clockTitle')
                    : t('qrWeb.qrTitle')}
              </div>
              <div style={{ fontSize: 12.5, color: colors.textMuted }}>
                {parsed.kind === 'enroll'
                  ? parsed.matricule
                    ? `${t('qrWeb.matriculeLabel')} ${parsed.matricule}`
                    : `${t('qrWeb.employeeHash')}${parsed.employe_id || ''}`
                  : matchedSite?.nom || `${t('qrWeb.siteHash')}${parsed.site_id || ''}`}
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '8px 10px',
              borderRadius: 8,
              backgroundColor: colors.surfaceMuted,
              border: `1px solid ${colors.border}`,
              fontSize: 12,
              color: colors.textMuted,
              marginBottom: 12,
              wordBreak: 'break-all',
            }}
          >
            {t('qrWeb.deviceUniqueId')} <strong style={{ color: colors.text }}>{deviceId}</strong>
          </div>

          {!parsed.valid || parsed.kind === 'unknown' || parsed.expired ? (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                backgroundColor: colors.dangerSoft,
                border: `1px solid ${colors.dangerBorder}`,
                color: colors.dangerText,
                fontSize: 13.5,
                display: 'flex',
                gap: 8,
                alignItems: 'flex-start',
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {parsed.expired ? t('qrWeb.qrExpiredMsg') : t('qrWeb.qrInvalidMsg')}
              </span>
            </div>
          ) : parsed.kind === 'enroll' ? (
            <div>
              {enrollMutation.isPending ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 0',
                    color: colors.textMuted,
                    fontSize: 14,
                  }}
                >
                  <div className="spinner" style={{ width: 22, height: 22 }} />
                  <span>{t('qrWeb.associating')}</span>
                </div>
              ) : actionResult ? (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    backgroundColor:
                      actionResult.type === 'success' ? colors.successSoft : colors.dangerSoft,
                    border: `1px solid ${
                      actionResult.type === 'success' ? colors.successBorder : colors.dangerBorder
                    }`,
                    color:
                      actionResult.type === 'success' ? colors.successText : colors.dangerText,
                    fontSize: 13.5,
                    lineHeight: '20px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontWeight: 700,
                      marginBottom: 4,
                    }}
                  >
                    {actionResult.type === 'success' ? (
                      <CheckCircle2 size={18} />
                    ) : (
                      <AlertTriangle size={18} />
                    )}
                    <span>{actionResult.title}</span>
                  </div>
                  <div>{actionResult.message}</div>
                </div>
              ) : null}

              {!authed && !actionResult && !enrollMutation.isPending && (
                <div>
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      backgroundColor: colors.tealSoft,
                      border: `1px solid ${colors.tealBorder}`,
                      color: colors.tealText,
                      fontSize: 13,
                      lineHeight: '19px',
                      marginBottom: 12,
                    }}
                  >
                    {t('qrWeb.loginToLinkHint')}
                  </div>
                  <button
                    type="button"
                    className="btn"
                    style={{ backgroundColor: colors.teal, marginBottom: 4 }}
                    onClick={() => {
                      const plat = getMobilePlatformName();
                      enrollMutation.mutate({
                        employeId: parsed.employe_id,
                        payload: {
                          device_id: deviceId,
                          qr_token: parsed.raw,
                          platform: plat === 'web' ? 'android' : plat,
                          entreprise_id: parsed.entreprise_id || undefined,
                        },
                      });
                    }}
                  >
                    <Smartphone size={17} />
                    <span>{t('qrWeb.enrollThisDevice')}</span>
                  </button>
                  {renderFallbackLoginForm()}
                </div>
              )}

              {actionResult?.type === 'error' && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ flex: 1, minWidth: 160, backgroundColor: colors.primary }}
                    onClick={() => {
                      autoEnrolledRef.current = false;
                      setActionResult(null);
                    }}
                  >
                    <RefreshCw size={15} />
                    <span>{t('qrWeb.retryWithDeviceId')}</span>
                  </button>
                  {!authed && !showFallbackLogin && !serverAuthBlocked && (
                    <button
                      type="button"
                      onClick={() => setShowFallbackLogin(true)}
                      style={{
                        flex: 1,
                        minWidth: 160,
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: `1px solid ${colors.border}`,
                        backgroundColor: colors.surfaceMuted,
                        color: colors.text,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {t('qrWeb.loginRescue')}
                    </button>
                  )}
                </div>
              )}

              {!authed && actionResult && (showFallbackLogin || serverAuthBlocked) && renderFallbackLoginForm()}
            </div>
          ) : !canAttemptClock ? (
            <div>
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  backgroundColor: colors.warningSoft,
                  border: `1px solid ${colors.warningBorder}`,
                  color: colors.warningText,
                  fontSize: 13,
                  lineHeight: '19px',
                  marginBottom: 10,
                }}
              >
                {t('qrWeb.invalidClockQr')}
              </div>
            </div>
          ) : (
            <div>
              {enrolledInfo && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    backgroundColor: colors.tealSoft,
                    border: `1px solid ${colors.tealBorder}`,
                    color: colors.tealText,
                    fontSize: 12.5,
                    fontWeight: 600,
                    marginBottom: 12,
                  }}
                >
                  {t('qrWeb.deviceRecognized')} {enrolledInfo.nom || `${t('qrWeb.employeeHash')}${enrolledInfo.employe_id}`}
                </div>
              )}

              {actionResult && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    marginBottom: 12,
                    backgroundColor:
                      actionResult.type === 'success' ? colors.successSoft : colors.dangerSoft,
                    border: `1px solid ${
                      actionResult.type === 'success' ? colors.successBorder : colors.dangerBorder
                    }`,
                    color:
                      actionResult.type === 'success' ? colors.successText : colors.dangerText,
                    fontSize: 13.5,
                    lineHeight: '19px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      fontWeight: 700,
                      marginBottom: 3,
                    }}
                  >
                    {actionResult.type === 'success' ? (
                      <CheckCircle2 size={17} />
                    ) : (
                      <AlertTriangle size={17} />
                    )}
                    <span>{actionResult.title}</span>
                  </div>
                  <div>{actionResult.message}</div>
                </div>
              )}

              <button
                type="button"
                className="btn"
                style={{ backgroundColor: colors.primary, width: '100%' }}
                disabled={checkingGps || clockMutation.isPending}
                onClick={handleClockSubmit}
              >
                <MapPin size={17} />
                <span>
                  {checkingGps
                    ? t('qrWeb.checkingGps')
                    : clockMutation.isPending
                      ? t('qrWeb.savingClock')
                      : t('qrWeb.clockInBtn')}
                </span>
              </button>

              {gpsStatus && (
                <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 8, textAlign: 'center' }}>
                  {t('qrWeb.positionVerified').replace('{accuracy}', gpsStatus.accuracy)}
                </div>
              )}

              {serverAuthBlocked && !authed && (
                <p style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 8 }}>
                  {t('qrWeb.sameBrowserHint')}
                </p>
              )}
              {scanLink && !authed && (
                <button type="button" className="btn" onClick={copyBrowserLink}>{t('qrWeb.copyLinkBtn')}</button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onDone}
            style={{
              width: '100%',
              marginTop: 14,
              padding: '10px 12px',
              borderRadius: 10,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.surfaceMuted,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <span>{t('qrWeb.openFullApp')}</span>
            <ArrowRight size={15} />
          </button>
        </div>

        {authed && parsed.kind === 'clock' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
              <Clock size={16} color={colors.teal} />
              <span style={{ fontSize: 14.5, fontWeight: 700, color: colors.text }}>
                {t('qrWeb.recentClocksTitle')}
              </span>
            </div>
            <PairedPointagesTable
              sessions={pairedRows}
              showEmployee={false}
              sortKey={sortKey}
              sortDir={sortDir}
              onSortChange={handleSortChange}
              emptyMessage={t('qrWeb.noRecentClocks')}
            />
          </div>
        )}
      </div>
    </div>
  );
}
