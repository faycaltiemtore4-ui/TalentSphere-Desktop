import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, Building, Edit2, Trash2, Navigation, Layers, Users, Cpu, Clock, AlertTriangle } from 'lucide-react';
import { pointeusesApi } from '../../pointeuses/api';
import { employesApi } from '../../employes/api';
import { useEntreprises } from '../../entreprises/hooks';
import { usePermission } from '../../../hooks/usePermission';
import { useAuth } from '../../../hooks/useAuth';
import { ROLES } from '../../../config/roles';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import { getBrowserPosition } from '../../../utils/deviceGeo';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { getLocalHoraireScopeMap, enrichHorairesWithLocalScope } from '../../../utils/payrollStore';
import { colors } from '../../../theme/colors';

export default function SitesDeptsScreen() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const hasCreateSitesPermission = usePermission(PERMISSIONS.CREER_SITES, NIVEAU.ECRITURE);
  const canCreateSites =
    hasCreateSitesPermission && ![ROLES.ADMIN, ROLES.RH, 'gerant'].includes(user?.role);
  const canWriteSites = usePermission(PERMISSIONS.GERER_SITES, NIVEAU.ECRITURE);
  const canWriteDepts = usePermission(PERMISSIONS.GERER_DEPARTEMENTS, NIVEAU.ECRITURE);
  const { selectEntreprise } = useScope();
  const { siteIds, isRestrictedToSites } = useAuthScope();

  const entreprises = useEntreprises();
  const entList = entreprises.data || [];

  const selectedEntId = useResolvedEntId(entList, { allowAll: false });
  const [selectedSite, setSelectedSite] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);

  // Site modal
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState(null);
  const [siteNom, setSiteNom] = useState('');
  const [siteAdresse, setSiteAdresse] = useState('');
  const [siteVille, setSiteVille] = useState('');
  const [sitePays, setSitePays] = useState('Burkina Faso');
  const [siteLat, setSiteLat] = useState('');
  const [siteLng, setSiteLng] = useState('');
  const [siteRayon, setSiteRayon] = useState('100');
  const [geoLoading, setGeoLoading] = useState(false);
  const [modalErr, setModalErr] = useState('');

  // Dept modal
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [deptNom, setDeptNom] = useState('');

  useEffect(() => {
    setSelectedSite(null);
  }, [selectedEntId]);

  const sitesQuery = useQuery({
    queryKey: ['sites-org', selectedEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(selectedEntId),
    enabled: Boolean(selectedEntId),
  });

  const deptsQuery = useQuery({
    queryKey: ['depts-org', selectedSite?.id],
    queryFn: () => pointeusesApi.departementsForSite(selectedSite.id),
    enabled: Boolean(selectedSite?.id),
  });

  const empQuery = useQuery({
    queryKey: ['org-employes', selectedEntId],
    queryFn: () => employesApi.list({ entreprise_id: selectedEntId }),
    enabled: Boolean(selectedEntId),
  });

  const pointeusesQuery = useQuery({
    queryKey: ['org-pointeuses', selectedEntId],
    queryFn: () => pointeusesApi.list({ entreprise_id: selectedEntId }),
    enabled: Boolean(selectedEntId),
  });

  const horairesQuery = useQuery({
    queryKey: ['org-horaires', selectedEntId],
    queryFn: () => employesApi.horaires({ entreprise_id: selectedEntId }),
    enabled: Boolean(selectedEntId),
  });

  const entEmps = empQuery.data || [];
  const entPointeuses = pointeusesQuery.data || [];
  const entHoraires = useMemo(
    () => enrichHorairesWithLocalScope(horairesQuery.data || [], getLocalHoraireScopeMap()),
    [horairesQuery.data]
  );

  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );
  const sites = useMemo(() => {
    const raw = sitesQuery.data || [];
    if (!allowedSiteSet) return raw;
    return raw.filter((st) => allowedSiteSet.has(String(st.id)));
  }, [sitesQuery.data, allowedSiteSet]);

  useEffect(() => {
    if (!isRestrictedToSites) return;
    if (sites.length === 1 && (!selectedSite || String(selectedSite.id) !== String(sites[0].id))) {
      setSelectedSite(sites[0]);
    } else if (selectedSite && allowedSiteSet && !allowedSiteSet.has(String(selectedSite.id))) {
      setSelectedSite(null);
    }
  }, [isRestrictedToSites, sites, selectedSite, allowedSiteSet]);

  const saveSiteMutation = useMutation({
    mutationFn: ({ id, payload }) =>
      id ? pointeusesApi.updateSite(id, payload) : pointeusesApi.createSite(payload),
    onSuccess: (saved, vars) => {
      qc.invalidateQueries({ queryKey: ['sites-org', selectedEntId] });
      qc.invalidateQueries({ queryKey: ['sites-move'] });
      qc.invalidateQueries({ queryKey: ['emp-form-sites'] });
      qc.invalidateQueries({ queryKey: ['horaire-form-sites'] });
      qc.invalidateQueries({ queryKey: ['scope-sites'] });
      qc.invalidateQueries({ queryKey: ['eq-sites'] });
      qc.invalidateQueries({ queryKey: ['qr-sites'] });
      qc.invalidateQueries({ queryKey: ['pv-sites'] });
      qc.invalidateQueries({ queryKey: ['user-scope-sites'] });
      qc.invalidateQueries({ queryKey: ['bulk-sites'] });
      qc.invalidateQueries({ queryKey: ['import-sites'] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['org-employes'] });
      setSiteModalOpen(false);
      setEditingSite(null);
      setModalErr('');
      if (selectedSite && vars.id === selectedSite.id) {
        setSelectedSite(saved);
      }
      const msg = vars.id ? 'Site mis à jour' : 'Site créé avec succès';
      setFeedback({ type: 'success', message: msg });
      markLocalEntityMutation('site', saved?.id || vars.id);
      notify({
        nature: 'site',
        tone: 'success',
        title: msg,
        message: saved?.nom || vars.payload?.nom || '',
      });
    },
    onError: (e) => {
      const msg = e.message || 'Erreur lors de la sauvegarde du site';
      setModalErr(msg);
      notify({
        nature: 'site',
        tone: 'error',
        title: 'Échec de l’enregistrement du site',
        message: msg,
      });
    },
  });

  const archiveSiteMutation = useMutation({
    mutationFn: (id) => pointeusesApi.deleteSite(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['sites-org', selectedEntId] });
      qc.invalidateQueries({ queryKey: ['emp-form-sites'] });
      qc.invalidateQueries({ queryKey: ['horaire-form-sites'] });
      qc.invalidateQueries({ queryKey: ['scope-sites'] });
      qc.invalidateQueries({ queryKey: ['eq-sites'] });
      qc.invalidateQueries({ queryKey: ['qr-sites'] });
      qc.invalidateQueries({ queryKey: ['pv-sites'] });
      qc.invalidateQueries({ queryKey: ['user-scope-sites'] });
      qc.invalidateQueries({ queryKey: ['bulk-sites'] });
      qc.invalidateQueries({ queryKey: ['import-sites'] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['org-employes'] });
      if (selectedSite?.id === id) setSelectedSite(null);
      setArchiveTarget(null);
      setFeedback({ type: 'success', message: 'Site archivé' });
      markLocalEntityMutation('site', id);
      notify({
        nature: 'site',
        tone: 'warning',
        title: 'Site archivé',
        message: `Site #${id} retiré de la liste active`,
      });
    },
    onError: (e) => {
      setArchiveTarget(null);
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'site',
        tone: 'error',
        title: 'Échec de l’archivage du site',
        message: e.message,
      });
    },
  });

  const saveDeptMutation = useMutation({
    mutationFn: ({ id, payload }) =>
      id ? pointeusesApi.updateDepartement(id, payload) : pointeusesApi.createDepartement(payload),
    onSuccess: (saved, vars) => {
      qc.invalidateQueries({ queryKey: ['depts-org', selectedSite?.id] });
      qc.invalidateQueries({ queryKey: ['depts-move'] });
      qc.invalidateQueries({ queryKey: ['emp-form-depts'] });
      qc.invalidateQueries({ queryKey: ['horaire-form-depts'] });
      qc.invalidateQueries({ queryKey: ['scope-depts'] });
      qc.invalidateQueries({ queryKey: ['eq-depts'] });
      qc.invalidateQueries({ queryKey: ['eq-all-depts'] });
      qc.invalidateQueries({ queryKey: ['horaire-ent-depts'] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['org-employes'] });
      setDeptModalOpen(false);
      setEditingDept(null);
      setDeptNom('');
      setModalErr('');
      const msg = vars.id ? 'Département mis à jour' : 'Département créé';
      setFeedback({ type: 'success', message: msg });
      markLocalEntityMutation('departement', saved?.id || vars.id);
      notify({
        nature: 'departement',
        tone: 'success',
        title: msg,
        message: saved?.nom || vars.payload?.nom || '',
      });
    },
    onError: (e) => {
      const msg = e.message || 'Erreur lors de la sauvegarde du département';
      setModalErr(msg);
      notify({
        nature: 'departement',
        tone: 'error',
        title: 'Échec de l’enregistrement du département',
        message: msg,
      });
    },
  });

  const archiveDeptMutation = useMutation({
    mutationFn: (id) => pointeusesApi.deleteDepartement(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['depts-org', selectedSite?.id] });
      qc.invalidateQueries({ queryKey: ['depts-move'] });
      qc.invalidateQueries({ queryKey: ['emp-form-depts'] });
      qc.invalidateQueries({ queryKey: ['horaire-form-depts'] });
      qc.invalidateQueries({ queryKey: ['scope-depts'] });
      qc.invalidateQueries({ queryKey: ['eq-depts'] });
      qc.invalidateQueries({ queryKey: ['eq-all-depts'] });
      qc.invalidateQueries({ queryKey: ['horaire-ent-depts'] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['org-employes'] });
      setArchiveTarget(null);
      setFeedback({ type: 'success', message: 'Département archivé' });
      markLocalEntityMutation('departement', id);
      notify({
        nature: 'departement',
        tone: 'warning',
        title: 'Département archivé',
        message: `Département #${id} retiré de la liste active`,
      });
    },
    onError: (e) => {
      setArchiveTarget(null);
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'departement',
        tone: 'error',
        title: 'Échec de l’archivage du département',
        message: e.message,
      });
    },
  });

  const openCreateSite = () => {
    setEditingSite(null);
    setModalErr('');
    setSiteNom('');
    setSiteAdresse('');
    setSiteVille('');
    setSitePays('Burkina Faso');
    setSiteLat('');
    setSiteLng('');
    setSiteRayon('100');
    setSiteModalOpen(true);
  };

  const openEditSite = (s) => {
    setEditingSite(s);
    setModalErr('');
    setSiteNom(s.nom || '');
    setSiteAdresse(s.adresse || '');
    setSiteVille(s.ville || '');
    setSitePays(s.pays || 'Burkina Faso');
    setSiteLat(s.latitude != null ? String(s.latitude) : '');
    setSiteLng(s.longitude != null ? String(s.longitude) : '');
    setSiteRayon(s.rayon_metres != null ? String(s.rayon_metres) : '100');
    setSiteModalOpen(true);
  };

  const handleCaptureGps = async () => {
    setGeoLoading(true);
    setModalErr('');
    try {
      const pos = await getBrowserPosition();
      setSiteLat(String(pos.latitude));
      setSiteLng(String(pos.longitude));
    } catch (err) {
      setModalErr(err.message);
    } finally {
      setGeoLoading(false);
    }
  };

  const handleSaveSite = (e) => {
    e.preventDefault();
    setModalErr('');
    if (!siteNom.trim()) {
      setModalErr('Le nom du site est obligatoire');
      return;
    }
    const payload = {
      entreprise_id: selectedEntId,
      nom: siteNom.trim(),
      adresse: siteAdresse.trim() || undefined,
      ville: siteVille.trim() || undefined,
      pays: sitePays.trim() || 'Burkina Faso',
      latitude: siteLat.trim() !== '' ? Number(siteLat) : null,
      longitude: siteLng.trim() !== '' ? Number(siteLng) : null,
      rayon_metres: siteRayon.trim() !== '' ? parseInt(siteRayon, 10) : 100,
    };
    saveSiteMutation.mutate({ id: editingSite?.id, payload });
  };

  const handleSaveDept = (e) => {
    e.preventDefault();
    setModalErr('');
    if (!deptNom.trim()) {
      setModalErr('Le nom du département est obligatoire');
      return;
    }
    const payload = editingDept
      ? { nom: deptNom.trim() }
      : { site_id: selectedSite.id, nom: deptNom.trim() };
    saveDeptMutation.mutate({ id: editingDept?.id, payload });
  };

  if (entreprises.isLoading || (selectedEntId && sitesQuery.isLoading)) {
    return <Loading />;
  }
  if (sitesQuery.error) {
    return <ErrorState message={sitesQuery.error.message} onRetry={sitesQuery.refetch} />;
  }

  const depts = deptsQuery.data || [];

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

      {entList.length > 0 && (
        <SearchableEnterpriseSelect
          entreprises={entList}
          value={selectedEntId}
          allowAll={false}
          onChange={(val) => {
            selectEntreprise(val);
            setSelectedSite(null);
          }}
          style={{ marginBottom: 12 }}
        />
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: 14, color: colors.textMuted, fontWeight: 600 }}>
          {sites.length} site(s) d&apos;implantation
        </span>
        {canCreateSites && selectedEntId && (
          <button
            type="button"
            onClick={openCreateSite}
            className="btn"
            style={{ width: 'auto', padding: '8px 14px', backgroundColor: colors.primary, fontSize: 13 }}
          >
            <Plus size={15} />
            <span>Nouveau site</span>
          </button>
        )}
      </div>

      {sites.length === 0 ? (
        <EmptyState message="Aucun site configuré pour cette entreprise" />
      ) : (
        sites.map((site) => {
          const isSelected = selectedSite?.id === site.id;
          const hasGps = site.latitude != null && site.longitude != null;
          const siteEmpCount = entEmps.filter((e) => String(e.site_id || '') === String(site.id)).length;
          const siteTermCount = entPointeuses.filter((p) => String(p.site_id || '') === String(site.id)).length;
          const siteHoraire = entHoraires.find(
            (h) => String(h.site_id || '') === String(site.id) && !(h.departement_id || h.dept_id)
          );

          return (
            <Card
              key={site.id}
              style={{
                marginBottom: 10,
                border: isSelected ? `2px solid ${colors.primary}` : '2px solid transparent',
              }}
            >
              <div
                onClick={() => setSelectedSite(isSelected ? null : site)}
                style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Building size={16} color={colors.primary} />
                    <span style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>{site.nom}</span>
                  </div>
                  <div style={{ fontSize: 13, color: colors.textMuted, marginTop: 4 }}>
                    {[site.adresse, site.ville, site.pays].filter(Boolean).join(', ') || 'Adresse non renseignée'}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                    <Badge
                      label={hasGps ? `GPS OK (rayon ${site.rayon_metres || 100}m)` : 'GPS non configuré'}
                      tone={hasGps ? 'success' : 'warning'}
                    />
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, backgroundColor: colors.surfaceMuted, color: colors.text, padding: '3px 8px', borderRadius: 6 }}>
                      <Users size={12} color={colors.primary} />
                      {siteEmpCount} employé(s)
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, backgroundColor: colors.surfaceMuted, color: colors.text, padding: '3px 8px', borderRadius: 6 }}>
                      <Cpu size={12} color={colors.primary} />
                      {siteTermCount} borne(s)
                    </span>
                    {siteHoraire && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, backgroundColor: colors.successSoft, color: colors.successText, padding: '3px 8px', borderRadius: 6 }}>
                        <Clock size={12} />
                        {siteHoraire.nom}
                      </span>
                    )}
                    <Badge label={isSelected ? 'Départements ouverts' : 'Voir départements'} tone="neutral" />
                  </div>
                </div>
                {canWriteSites && (
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Modifier le site"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditSite(site);
                      }}
                    >
                      <Edit2 size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Archiver le site"
                      style={{ color: colors.danger }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setArchiveTarget({
                          type: 'site',
                          id: site.id,
                          nom: site.nom,
                          empCount: siteEmpCount,
                          termCount: siteTermCount,
                        });
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                )}
              </div>

              {isSelected && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${colors.border}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 700, color: colors.text }}>
                      <Layers size={15} color={colors.primary} />
                      <span>Départements de {site.nom}</span>
                    </div>
                    {canWriteDepts && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDept(null);
                          setDeptNom('');
                          setModalErr('');
                          setDeptModalOpen(true);
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: colors.primary,
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        + Ajouter
                      </button>
                    )}
                  </div>

                  {deptsQuery.isLoading ? (
                    <div style={{ fontSize: 13, color: colors.textMuted }}>Chargement des départements...</div>
                  ) : depts.length === 0 ? (
                    <div style={{ fontSize: 13, color: colors.textMuted }}>
                      Aucun département dans ce site.
                    </div>
                  ) : (
                    depts.map((d) => {
                      const deptEmpCount = entEmps.filter(
                        (e) => String(e.departement_id || '') === String(d.id)
                      ).length;
                      const deptHoraire = entHoraires.find(
                        (h) => String(h.departement_id ?? h.dept_id ?? '') === String(d.id)
                      );
                      return (
                        <div
                          key={d.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '8px 10px',
                            backgroundColor: colors.background,
                            borderRadius: 8,
                            marginBottom: 6,
                            gap: 8,
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 14, fontWeight: 600, color: colors.text }}>{d.nom}</div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                              <span style={{ fontSize: 11, color: colors.textMuted, fontWeight: 600 }}>
                                {deptEmpCount} employé(s)
                              </span>
                              {deptHoraire ? (
                                <span style={{ fontSize: 11, color: colors.successText, fontWeight: 600 }}>
                                  • Horaire : {deptHoraire.nom}
                                </span>
                              ) : (
                                <span style={{ fontSize: 11, color: colors.warningText }}>
                                  • Aucun horaire lié
                                </span>
                              )}
                            </div>
                          </div>
                          {canWriteDepts && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="icon-btn"
                                onClick={() => {
                                  setEditingDept(d);
                                  setDeptNom(d.nom);
                                  setModalErr('');
                                  setDeptModalOpen(true);
                                }}
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ color: colors.danger }}
                                onClick={() =>
                                  setArchiveTarget({
                                    type: 'dept',
                                    id: d.id,
                                    nom: d.nom,
                                    empCount: deptEmpCount,
                                    termCount: 0,
                                  })
                                }
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </Card>
          );
        })
      )}

      {/* Modal Confirmation Archivage */}
      {archiveTarget && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: colors.danger, marginBottom: 8 }}>
              <AlertTriangle size={22} />
              <h3 style={{ margin: 0, fontSize: 19 }}>
                Archiver {archiveTarget.type === 'site' ? 'le site' : 'le département'} ?
              </h3>
            </div>
            <p style={{ fontSize: 14, color: colors.text, textAlign: 'center', marginBottom: 10 }}>
              Confirmez-vous l&apos;archivage de <strong>{archiveTarget.nom}</strong> ?
            </p>
            {(archiveTarget.empCount > 0 || archiveTarget.termCount > 0) && (
              <div style={{ backgroundColor: colors.warningSoft, border: `1px solid ${colors.warningBorder}`, borderRadius: 8, padding: 10, fontSize: 12, color: colors.warningText, marginBottom: 14 }}>
                Attention : {archiveTarget.empCount > 0 ? `${archiveTarget.empCount} employé(s)` : ''}
                {archiveTarget.empCount > 0 && archiveTarget.termCount > 0 ? ' et ' : ''}
                {archiveTarget.termCount > 0 ? `${archiveTarget.termCount} borne(s)` : ''} y sont actuellement rattachés.
              </div>
            )}
            <button
              type="button"
              className="btn"
              style={{ backgroundColor: colors.danger }}
              disabled={archiveSiteMutation.isPending || archiveDeptMutation.isPending}
              onClick={() => {
                if (archiveTarget.type === 'site') {
                  archiveSiteMutation.mutate(archiveTarget.id);
                } else {
                  archiveDeptMutation.mutate(archiveTarget.id);
                }
              }}
            >
              {archiveSiteMutation.isPending || archiveDeptMutation.isPending
                ? 'Archivage...'
                : 'Confirmer l’archivage'}
            </button>
            <button
              type="button"
              onClick={() => setArchiveTarget(null)}
              style={{
                width: '100%',
                padding: 12,
                background: 'none',
                border: 'none',
                color: colors.textMuted,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Modal Site */}
      {siteModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 14px', fontSize: 20, color: colors.primary, textAlign: 'center' }}>
              {editingSite ? 'Modifier le site' : 'Nouveau site'}
            </h3>
            {modalErr && <div className="toast-banner toast-error">{modalErr}</div>}
            <form onSubmit={handleSaveSite}>
              <input
                className="input"
                placeholder="Nom du site *"
                required
                value={siteNom}
                onChange={(e) => setSiteNom(e.target.value)}
              />
              <input
                className="input"
                placeholder="Adresse"
                value={siteAdresse}
                onChange={(e) => setSiteAdresse(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="Ville"
                  value={siteVille}
                  onChange={(e) => setSiteVille(e.target.value)}
                  style={{ flex: 1 }}
                />
                <input
                  className="input"
                  placeholder="Pays"
                  value={sitePays}
                  onChange={(e) => setSitePays(e.target.value)}
                  style={{ flex: 1 }}
                />
              </div>

              <div
                style={{
                  backgroundColor: colors.background,
                  padding: 12,
                  borderRadius: 10,
                  marginBottom: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: colors.text, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <MapPin size={14} color={colors.primary} />
                    Géolocalisation (pour QR Code)
                  </span>
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    disabled={geoLoading}
                    style={{
                      background: 'none',
                      border: `1px solid ${colors.primary}`,
                      borderRadius: 6,
                      padding: '4px 8px',
                      fontSize: 12,
                      fontWeight: 600,
                      color: colors.primary,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Navigation size={12} />
                    <span>{geoLoading ? 'Localisation...' : 'Ma position'}</span>
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    placeholder="Latitude (ex: 12.3714)"
                    value={siteLat}
                    onChange={(e) => setSiteLat(e.target.value)}
                    style={{ marginBottom: 8, flex: 1 }}
                  />
                  <input
                    className="input"
                    type="number"
                    step="any"
                    placeholder="Longitude (ex: -1.5197)"
                    value={siteLng}
                    onChange={(e) => setSiteLng(e.target.value)}
                    style={{ marginBottom: 8, flex: 1 }}
                  />
                </div>
                <input
                  className="input"
                  type="number"
                  min={10}
                  max={5000}
                  placeholder="Rayon autorisé en mètres (défaut 100m)"
                  value={siteRayon}
                  onChange={(e) => setSiteRayon(e.target.value)}
                  style={{ marginBottom: 0 }}
                />
              </div>

              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary }}
                disabled={saveSiteMutation.isPending}
              >
                {saveSiteMutation.isPending ? <span className="spinner-sm" /> : 'Enregistrer'}
              </button>
              <button
                type="button"
                onClick={() => setSiteModalOpen(false)}
                style={{
                  width: '100%',
                  padding: 12,
                  background: 'none',
                  border: 'none',
                  color: colors.danger,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Département */}
      {deptModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 14px', fontSize: 20, color: colors.primary, textAlign: 'center' }}>
              {editingDept ? 'Renommer le département' : `Nouveau département (${selectedSite?.nom})`}
            </h3>
            {modalErr && <div className="toast-banner toast-error">{modalErr}</div>}
            <form onSubmit={handleSaveDept}>
              <input
                className="input"
                placeholder="Nom du département *"
                required
                value={deptNom}
                onChange={(e) => setDeptNom(e.target.value)}
              />
              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary }}
                disabled={saveDeptMutation.isPending}
              >
                {saveDeptMutation.isPending ? <span className="spinner-sm" /> : 'Enregistrer'}
              </button>
              <button
                type="button"
                onClick={() => setDeptModalOpen(false)}
                style={{
                  width: '100%',
                  padding: 12,
                  background: 'none',
                  border: 'none',
                  color: colors.danger,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
