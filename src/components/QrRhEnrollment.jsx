import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import client from '../services/http/client';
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
  const [deviceId] = useState(getOrCreateDeviceId);
  const [pending, setPending] = useState(() => {
    const saved = loadPending();
    return saved?.token === parsed.raw && Date.parse(saved.expires_at) > Date.now() ? saved : null;
  });
  const [completed, setCompleted] = useState(false);
  const [notice, setNotice] = useState('');
  const submit = useMutation({
    mutationFn: async () => (await client.post(base + '/request',
      { token: parsed.raw, device_id: deviceId }, { skipAuthLogout: true })).data,
    onSuccess: (data) => {
      const next = { ...data, token: parsed.raw };
      savePending(next);
      setPending(next);
    },
    onError: (err) => {
      if (onFallback && [401, 403, 404, 405, 501].includes(err?.status)) {
        onFallback();
      }
    },
  });
  const claim = useMutation({
    mutationFn: async () => (await client.post(base + '/' + encodeURIComponent(pending.id) + '/claim',
      { secret: pending.secret, device_id: deviceId }, { skipAuthLogout: true })).data,
    onSuccess: (data) => {
      if (data.status === 'pending') { setNotice('Les RH n’ont pas encore approuvé ce téléphone.'); return; }
      if (data.status !== 'approved' || !data.employe?.id) { setNotice('Demande indisponible. Demandez un nouveau QR aux RH.'); return; }
      saveEnrolledMobileInfo({
        employe_id: data.employe.id, entreprise_id: data.entreprise_id, site_id: data.site_id,
        nom: data.employe.nom || '', device_id: deviceId, enrolled_at: new Date().toISOString(),
      });
      savePending(null);
      setPending(null);
      setCompleted(true);
    },
  });
  const copyLink = async () => {
    try {
      const url = buildUniversalQrUrl(parsed.raw, getPublicQrBaseUrl());
      if (!url) throw new Error();
      await navigator.clipboard.writeText(url);
      setNotice('Lien copié. Collez-le dans votre navigateur habituel.');
    } catch { setNotice('Choisissez « Ouvrir dans le navigateur » dans votre lecteur de QR.'); }
  };
  return (
    <main className="card" style={{ maxWidth: 540, margin: '24px auto', padding: 24 }}>
      <h1>{completed ? 'Téléphone enrôlé' : 'Enrôlement du téléphone'}</h1>
      {completed ? (
        <p>Vous pouvez maintenant scanner le QR du site et pointer dans ce même navigateur, sans saisir d’identifiants.</p>
      ) : pending ? (
        <>
          <p>Montrez ce code aux RH pour qu’ils vérifient votre demande :</p>
          <p><strong data-testid="qr-rh-phone-code">{pending.match_code}</strong></p>
          <p>Gardez cet onglet ouvert. Après approbation, cliquez ci-dessous.</p>
          <button className="btn btn-primary" type="button" disabled={claim.isPending} onClick={() => { setNotice(''); claim.mutate(); }}>Vérifier l’approbation</button>
        </>
      ) : parsed.expired ? (
        <p>Ce QR a expiré. Demandez un nouveau QR aux RH.</p>
      ) : (
        <>
          <p>Aucun identifiant n’est nécessaire. Ouvrez d’abord ce lien dans le navigateur que vous utiliserez pour pointer.</p>
          <button className="btn btn-primary" type="button" disabled={submit.isPending || !deviceId} onClick={() => { setNotice(''); submit.mutate(); }}>Demander l’approbation RH</button>
          <button className="btn" type="button" onClick={copyLink}>Copier le lien pour Chrome ou Safari</button>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {!completed && (submit.error || claim.error) && <p role="alert">{(claim.error || submit.error).message}</p>}
      <p><button className="btn" type="button" onClick={onDone}>{completed ? 'Terminer' : 'Fermer'}</button></p>
    </main>
  );
}

export function QrRhInbox({ entrepriseId, siteId }) {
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
    <section className="card" style={{ padding: 16, marginBottom: 12 }} aria-label="Approbations des téléphones">
      <h2>Demandes d’enrôlement des téléphones</h2>
      <p>Vérifiez l’identité du salarié et comparez le code affiché sur son téléphone avant d’approuver.</p>
      {pending.isPending ? <p>Chargement…</p> : pending.isError ? <p role="alert">{pending.error.message}</p> : !rows.length ? <p>Aucune demande en attente.</p> : (
        <ul>{rows.map(row => (
          <li key={row.id} style={{ marginBottom: 8 }}>
            <strong>{row.nom}</strong> · Code <strong data-testid="qr-rh-inbox-code">{row.match_code}</strong>{' '}
            <button className="btn btn-primary" type="button" disabled={approve.isPending} onClick={() => approve.mutate(row.id)}>Approuver ce téléphone</button>
          </li>
        ))}</ul>
      )}
      {approve.error && <p role="alert">{approve.error.message}</p>}
      {approve.isSuccess && <p role="status">Téléphone approuvé. Le salarié peut vérifier l’approbation sur son téléphone.</p>}
    </section>
  );
}
