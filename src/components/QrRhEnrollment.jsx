import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import client from '../services/http/client';
import { useI18n } from '../context/I18nContext';
import { getOrCreateDeviceId, saveEnrolledMobileInfo, buildUniversalQrUrl, getPublicQrBaseUrl } from '../utils/deviceGeo';

const base = '/api/qr-enrolements';
const sessionKey = 'ts_qr_enrol_pending';
function loadPending() {
  try { return JSON.parse(sessionStorage.getItem(sessionKey)); } catch { return null; }
}
function savePending(value) {
  try {
    if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
    else sessionStorage.removeItem(sessionKey);
  } catch { /* current tab continues in memory */ }
}

export function QrRhEmployee({ parsed, onDone, onFallback }) {
  const { t } = useI18n();
  const [deviceId] = useState(getOrCreateDeviceId);
  const [pending, setPending] = useState(() => {
    const saved = loadPending();
    return saved?.token === parsed.raw && Date.parse(saved.expires_at) > Date.now() ? saved : null;
  });
  const [completed, setCompleted] = useState(false);
  const [notice, setNotice] = useState('');

  const finishEnrollment = (data) => {
    saveEnrolledMobileInfo({
      employe_id: data.employe.id, entreprise_id: data.entreprise_id, site_id: data.site_id,
      nom: data.employe.nom || '', device_id: deviceId, enrolled_at: new Date().toISOString(),
    });
    savePending(null);
    setPending(null);
    setCompleted(true);
  };

  const claim = useMutation({
    mutationFn: async ({ id, secret }) => (await client.post(base + '/' + encodeURIComponent(id) + '/claim',
      { secret, device_id: deviceId }, { skipAuthLogout: true })).data,
    onSuccess: (data) => {
      if (data.status === 'pending') { setNotice(t('qrWeb.noticeStillPending')); return; }
      if (data.status !== 'approved' || !data.employe?.id) { setNotice(t('qrWeb.noticeUnavailable')); return; }
      finishEnrollment(data);
    },
  });

  const submit = useMutation({
    mutationFn: async () => (await client.post(base + '/request',
      { token: parsed.raw, device_id: deviceId }, { skipAuthLogout: true })).data,
    onSuccess: (data) => {
      // Enrôlement automatique : le scan lie le téléphone sans approbation RH.
      if (data?.already_enrolled) { finishEnrollment(data); return; }
      if (!data?.id || !data?.secret) { setNotice(t('qrWeb.noticeUnexpected')); return; }
      const next = { ...data, token: parsed.raw };
      savePending(next);
      setPending(next);
      claim.mutate({ id: data.id, secret: data.secret });
    },
    onError: (err) => {
      if (onFallback && [401, 403, 404, 405, 501].includes(err?.status)) {
        onFallback();
      }
    },
  });

  const copyLink = async () => {
    try {
      const url = buildUniversalQrUrl(parsed.raw, getPublicQrBaseUrl());
      if (!url) throw new Error();
      await navigator.clipboard.writeText(url);
      setNotice(t('qrWeb.noticeLinkCopied'));
    } catch { setNotice(t('qrWeb.noticeOpenBrowser')); }
  };
  return (
    <main className="card" style={{ maxWidth: 540, margin: '24px auto', padding: 24 }}>
      <h1>{completed ? t('qrWeb.enrollDoneTitle') : t('qrWeb.enrollTitle')}</h1>
      {completed ? (
        <p>{t('qrWeb.enrollDoneMsg')}</p>
      ) : pending ? (
        <>
          <p>{t('qrWeb.enrollFinalizing')}</p>
          <p>{t('qrWeb.enrollKeepTab')}</p>
          <button className="btn btn-primary" type="button" disabled={claim.isPending} onClick={() => { setNotice(''); claim.mutate({ id: pending.id, secret: pending.secret }); }}>{t('qrWeb.enrollFinishBtn')}</button>
        </>
      ) : parsed.expired ? (
        <p>{t('qrWeb.enrollExpired')}</p>
      ) : (
        <>
          <p>{t('qrWeb.enrollNoAuthNeeded')}</p>
          <button className="btn btn-primary" type="button" disabled={submit.isPending || !deviceId} onClick={() => { setNotice(''); submit.mutate(); }}>{t('qrWeb.enrollBtn')}</button>
          <button className="btn" type="button" onClick={copyLink}>{t('qrWeb.copyLinkBtn')}</button>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {!completed && (submit.error || claim.error) && <p role="alert">{(claim.error || submit.error).message}</p>}
      <p><button className="btn" type="button" onClick={onDone}>{completed ? t('qrWeb.finishBtn') : t('common.close')}</button></p>
    </main>
  );
}

export function QrRhInbox({ entrepriseId, siteId }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const key = ['qr-rh-demandes', entrepriseId];
  const pending = useQuery({
    queryKey: key,
    queryFn: async () => (await client.get(base + '/pending',
      { params: { entreprise_id: entrepriseId } })).data.requests || [],
    refetchInterval: 8000,
  });
  const approve = useMutation({
    mutationFn: async (id) => (await client.post(base + '/' + encodeURIComponent(id) + '/approve', {})).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  const rows = (pending.data || []).filter(row => !siteId || String(siteId) === 'all' || String(row.site_id) === String(siteId));
  return (
    <section className="card" style={{ padding: 16, marginBottom: 12 }} aria-label={t('qrWeb.inboxAria')}>
      <h2>{t('qrWeb.inboxTitle')}</h2>
      <p>{t('qrWeb.inboxHint')}</p>
      {pending.isPending ? <p>{t('common.loading')}</p> : pending.isError ? <p role="alert">{pending.error.message}</p> : !rows.length ? <p>{t('qrWeb.inboxEmpty')}</p> : (
        <ul>{rows.map(row => (
          <li key={row.id} style={{ marginBottom: 8 }}>
            <strong>{row.nom}</strong> · {t('qrWeb.inboxCodeLabel')} <strong data-testid="qr-rh-inbox-code">{row.match_code}</strong>{' '}
            <button className="btn btn-primary" type="button" disabled={approve.isPending} onClick={() => approve.mutate(row.id)}>{t('qrWeb.inboxApproveBtn')}</button>
          </li>
        ))}</ul>
      )}
      {approve.error && <p role="alert">{approve.error.message}</p>}
      {approve.isSuccess && <p role="status">{t('qrWeb.inboxApproved')}</p>}
    </section>
  );
}
