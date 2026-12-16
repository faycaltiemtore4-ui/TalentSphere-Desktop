import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, FileDown, Printer, Unlink, RefreshCw, QrCode } from 'lucide-react';
import { pointeusesApi } from '../../pointeuses/api';
import { employesApi } from '../../employes/api';
import {
  buildEmployeeEnrollQrPayload,
  buildSiteQrPayload,
  buildUniversalQrUrl,
  getMobilePlatformName,
} from '../../../utils/deviceGeo';
import { isMobilePhoneDevice } from '../../../utils/platform';
import RealQrCode from '../../../components/ui/RealQrCode';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState } from '../../../components/feedback/States';
import { colors } from '../../../theme/colors';
import {
  formatClockTime,
  downloadEmployeeEnrollPdf,
  printEmployeeEnrollCard,
} from '../utils/qrPosters';

export function EmployeeMobileEnrollSection({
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
    retry: 1,
  });

  const empQrExpiresAt = selectedEmpQrQuery.data?.expires_at || null;
  const empExpMs = empQrExpiresAt ? Date.parse(empQrExpiresAt) : NaN;
  const empNotExpired = !empQrExpiresAt || !Number.isFinite(empExpMs) || empExpMs > Date.now();
  const serverEmpToken = empNotExpired ? selectedEmpQrQuery.data?.qr_token || '' : '';
  const usingFallbackEmpToken = Boolean(
    selectedEmp && !serverEmpToken && (selectedEmpQrQuery.data?.unavailable || selectedEmpQrQuery.isError)
  );
  const empQrPayload = selectedEmp
    ? serverEmpToken || (usingFallbackEmpToken ? buildEmployeeEnrollQrPayload(selectedEmp, targetEntId) : '')
    : '';
  const empQrUrl = empQrPayload ? buildUniversalQrUrl(empQrPayload, publicBaseUrl) : '';
  const empQrDisplayValue = empQrUrl || empQrPayload;

  return (
    <div>
      <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 10 }}>
        Cliquez sur un employé pour afficher son <strong>QR Code d&apos;inscription personnel</strong>. L&apos;employé peut le scanner avec <strong>Google Lens</strong>, sa <strong>caméra</strong> ou l&apos;application TalentSphere pour lier son smartphone.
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
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                  {isBound && <Badge label="Téléphone inscrit" tone="success" />}
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '5px 10px',
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 700,
                      backgroundColor: isSelected ? colors.teal : colors.tealSoft,
                      color: isSelected ? '#fff' : colors.tealText,
                      border: `1px solid ${isSelected ? colors.teal : colors.tealBorder}`,
                    }}
                  >
                    <QrCode size={13} />
                    <span>{isSelected ? 'Masquer QR' : 'Afficher le QR'}</span>
                  </span>
                </div>
              </div>

              {isSelected && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${colors.border}`, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                  {selectedEmpQrQuery.isLoading ? (
                    <div style={{ width: 156, height: 156, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.surfaceMuted, border: `1px solid ${colors.border}`, fontSize: 12, color: colors.textMuted }}>
                      Génération du QR...
                    </div>
                  ) : empQrDisplayValue ? (
                    <RealQrCode value={empQrDisplayValue} size={156} level="M" />
                  ) : (
                    <div role="status" style={{ width: 156, padding: 12, borderRadius: 10, backgroundColor: colors.warningSoft, border: `1px solid ${colors.warningBorder}`, fontSize: 12, color: colors.warningText }}>
                      QR indisponible pour le moment. Cliquez sur « Régénérer ».
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontSize: 13, fontWeight: '700', color: colors.teal, marginBottom: 4 }}>
                      QR Code personnel à scanner par l&apos;employé
                    </div>
                    <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 6, lineHeight: '18px' }}>
                      Demandez à {[emp.prenom, emp.nom].filter(Boolean).join(' ')} de scanner ce QR Code depuis <strong>Google Lens</strong>, la caméra du téléphone ou TalentSphere.
                    </div>
                    {!empQrUrl && empQrPayload && (
                      <div style={{ fontSize: 11, color: colors.warningText, marginBottom: 6 }}>
                        Code direct TalentSphere (à scanner dans TalentSphere : écran de connexion → « Scanner un QR de pointage », ou renseignez votre lien Web publié ci-dessus pour Google Lens).
                      </div>
                    )}
                    {usingFallbackEmpToken && (
                      <div style={{ fontSize: 11, color: colors.warningText, marginBottom: 6 }}>
                        QR d&apos;enrôlement généré localement
                        {selectedEmpQrQuery.error?.message
                          ? ` (${selectedEmpQrQuery.error.message})`
                          : ' (serveur de jeton signé indisponible)'}.
                      </div>
                    )}
                    {empQrExpiresAt && !usingFallbackEmpToken && (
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
                        disabled={!empQrPayload}
                        onClick={async (e) => {
                          e.stopPropagation();
                          try {
                            if (!empQrPayload) throw new Error('QR indisponible. Régénérez-le.');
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
                          cursor: empQrPayload ? 'pointer' : 'not-allowed',
                          opacity: empQrPayload ? 1 : 0.5,
                        }}
                      >
                        <FileDown size={12} />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        disabled={!empQrPayload}
                        onClick={async (e) => {
                          e.stopPropagation();
                          try {
                            if (!empQrPayload) throw new Error('QR indisponible. Régénérez-le.');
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
                          cursor: empQrPayload ? 'pointer' : 'not-allowed',
                          opacity: empQrPayload ? 1 : 0.5,
                        }}
                      >
                        <Printer size={12} />
                        <span>Imprimer</span>
                      </button>
                      <button
                        type="button"
                        disabled={!empQrPayload}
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
                          cursor: empQrPayload ? 'pointer' : 'not-allowed',
                          opacity: empQrPayload ? 1 : 0.5,
                        }}
                      >
                        <Copy size={12} />
                        <span>Copier lien / code</span>
                      </button>
                      {canUsePhoneQrClockIn ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={enrollMutation.isPending || !empQrPayload}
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

export function SiteQrCard({ site, publicBaseUrl, onDownloadPoster, onPrintPoster, onCopy }) {
  const qrQuery = useQuery({
    queryKey: ['site-qr-token', site.id],
    queryFn: () => pointeusesApi.getSiteQrToken(site.id),
    enabled: Boolean(site?.id),
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
  const expiresAt = qrQuery.data?.expires_at || null;
  const expMs = expiresAt ? Date.parse(expiresAt) : NaN;
  const notExpired = !expiresAt || !Number.isFinite(expMs) || expMs > Date.now();
  const serverToken = notExpired ? qrQuery.data?.qr_token || '' : '';
  const usingFallback = Boolean(!serverToken && (qrQuery.data?.unavailable || qrQuery.isError));
  const payload = serverToken || (usingFallback ? buildSiteQrPayload(site) : '');
  const qrUrl = payload ? buildUniversalQrUrl(payload, publicBaseUrl, site) : '';
  const qrDisplayValue = qrUrl || payload;
  const isSigned = Boolean(serverToken);
  const isPermanent =
    isSigned && (!expiresAt || (Number.isFinite(expMs) && expMs - Date.now() > 365 * 86400 * 1000));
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
        {qrQuery.isLoading ? (
          <div style={{ width: 140, height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.surfaceMuted, border: `1px solid ${colors.border}`, fontSize: 12, color: colors.textMuted }}>
            Génération...
          </div>
        ) : qrDisplayValue ? (
          <RealQrCode value={qrDisplayValue} size={140} level="M" />
        ) : (
          <span role="status" style={{ fontSize: 12, color: colors.warningText }}>QR indisponible : actualisez le code.</span>
        )}
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>{site.nom}</div>
          <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
            {site.adresse || site.ville || 'Site'}
            {hasGps ? ` · Rayon GPS : ${Number(site.rayon_metres) > 0 ? site.rayon_metres : 100} m` : ''}
          </div>
          <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Badge
              label={
                isPermanent
                  ? 'QR permanent (sans expiration)'
                  : isSigned && expiresAt
                    ? `QR signé (exp. ${formatClockTime(expiresAt)})`
                    : isSigned
                      ? 'QR signé actif'
                      : usingFallback
                        ? 'QR local (secours)'
                        : 'QR indisponible'
              }
              tone={isSigned ? 'success' : 'warning'}
            />
            {hasGps ? (
              <Badge label="Géolocalisation active" tone="teal" />
            ) : (
              <Badge label="GPS non configuré — pointage bloqué" tone="danger" />
            )}
          </div>
          {!hasGps && (
            <div
              style={{
                marginTop: 6,
                fontSize: 11.5,
                color: colors.dangerText,
                lineHeight: '16px',
              }}
            >
              Configurez les coordonnées GPS de ce site dans Organisation &gt; Sites pour autoriser le pointage sur place.
            </div>
          )}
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
              disabled={!qrUrl}
              onClick={() => qrUrl && onDownloadPoster(site, payload)}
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
              disabled={!qrUrl}
              onClick={() => qrUrl && onPrintPoster(site, payload)}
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
              disabled={!qrUrl}
              onClick={() => qrUrl && onCopy(payload, site)}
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
              <span>Copier lien QR</span>
            </button>
          </div>
        </div>
      </div>
    </Card>
  );
}

