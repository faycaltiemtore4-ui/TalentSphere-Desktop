import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Modal,
  StyleSheet,
  Alert,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { pointeusesApi } from '../../pointeuses/api';
import { employesApi } from '../../employes/api';
import { useEntreprises } from '../../entreprises/hooks';
import { usePermission } from '../../../hooks/usePermission';
import { useAuth } from '../../../hooks/useAuth';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import { ROLES } from '../../../config/roles';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { getLocalHoraireScopeMap, enrichHorairesWithLocalScope } from '../../../utils/payrollStore';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

export default function SitesDeptsScreen() {
  s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const { user } = useAuth();
  const canWriteSites = usePermission(PERMISSIONS.GERER_SITES, NIVEAU.ECRITURE);
  const hasCreateSitesPermission = usePermission(PERMISSIONS.CREER_SITES, NIVEAU.ECRITURE);
  const canCreateSites =
    hasCreateSitesPermission && ![ROLES.ADMIN, ROLES.RH, 'gerant'].includes(user?.role);
  const canWriteDepts = usePermission(PERMISSIONS.GERER_DEPARTEMENTS, NIVEAU.ECRITURE);
  const { selectEntreprise } = useScope();
  const { siteIds, isRestrictedToSites } = useAuthScope();

  const entreprises = useEntreprises();
  const entList = entreprises.data || [];

  const selectedEntId = useResolvedEntId(entList, { allowAll: false });
  const [selectedSite, setSelectedSite] = useState(null);

  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState(null);
  const [siteNom, setSiteNom] = useState('');
  const [siteAdresse, setSiteAdresse] = useState('');
  const [siteVille, setSiteVille] = useState('');
  const [sitePays, setSitePays] = useState('Burkina Faso');
  const [siteLat, setSiteLat] = useState('');
  const [siteLng, setSiteLng] = useState('');
  const [siteRayon, setSiteRayon] = useState('100');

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

  const [horaireScopeMap, setHoraireScopeMap] = useState({});
  useEffect(() => {
    getLocalHoraireScopeMap().then((m) => setHoraireScopeMap(m || {}));
  }, [horairesQuery.data]);

  const entEmps = empQuery.data || [];
  const entPointeuses = pointeusesQuery.data || [];
  const entHoraires = useMemo(
    () => enrichHorairesWithLocalScope(horairesQuery.data || [], horaireScopeMap),
    [horairesQuery.data, horaireScopeMap]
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
      if (selectedSite && vars.id === selectedSite.id) setSelectedSite(saved);
      markLocalEntityMutation('site', saved?.id || vars.id);
      notify({
        nature: 'site',
        tone: 'success',
        title: vars.id ? 'Site mis à jour' : 'Site créé avec succès',
        message: saved?.nom || vars.payload?.nom || '',
      });
    },
    onError: (e) => {
      notify({
        nature: 'site',
        tone: 'error',
        title: 'Échec de l’enregistrement du site',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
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
      markLocalEntityMutation('site', id);
      notify({
        nature: 'site',
        tone: 'warning',
        title: 'Site archivé',
        message: `Site #${id} retiré de la liste active`,
      });
    },
    onError: (e) =>
      notify({
        nature: 'site',
        tone: 'error',
        title: 'Échec de l’archivage du site',
        message: e.message,
      }),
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
      markLocalEntityMutation('departement', saved?.id || vars.id);
      notify({
        nature: 'departement',
        tone: 'success',
        title: vars.id ? 'Département mis à jour' : 'Département créé',
        message: saved?.nom || vars.payload?.nom || '',
      });
    },
    onError: (e) => {
      notify({
        nature: 'departement',
        tone: 'error',
        title: 'Échec de l’enregistrement du département',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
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
      markLocalEntityMutation('departement', id);
      notify({
        nature: 'departement',
        tone: 'warning',
        title: 'Département archivé',
        message: `Département #${id} retiré de la liste active`,
      });
    },
    onError: (e) =>
      notify({
        nature: 'departement',
        tone: 'error',
        title: 'Échec de l’archivage du département',
        message: e.message,
      }),
  });

  const openCreateSite = () => {
    setEditingSite(null);
    setSiteNom('');
    setSiteAdresse('');
    setSiteVille('');
    setSitePays('Burkina Faso');
    setSiteLat('');
    setSiteLng('');
    setSiteRayon('100');
    setSiteModalOpen(true);
  };

  const openEditSite = (item) => {
    setEditingSite(item);
    setSiteNom(item.nom || '');
    setSiteAdresse(item.adresse || '');
    setSiteVille(item.ville || '');
    setSitePays(item.pays || 'Burkina Faso');
    setSiteLat(item.latitude != null ? String(item.latitude) : '');
    setSiteLng(item.longitude != null ? String(item.longitude) : '');
    setSiteRayon(item.rayon_metres != null ? String(item.rayon_metres) : '100');
    setSiteModalOpen(true);
  };

  const handleSaveSite = () => {
    if (!siteNom.trim()) return Alert.alert('Erreur', 'Le nom du site est obligatoire');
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

  const handleSaveDept = () => {
    if (!deptNom.trim()) return Alert.alert('Erreur', 'Le nom du département est obligatoire');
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
    <ScrollView
      style={s.container}
      contentContainerStyle={{ paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={sitesQuery.isRefetching} onRefresh={sitesQuery.refetch} />
      }
    >
      {entList.length > 0 && (
        <SearchableEnterpriseSelect
          entreprises={entList}
          value={selectedEntId}
          allowAll={false}
          onChange={(val) => {
            selectEntreprise(val);
            setSelectedSite(null);
          }}
          style={{ marginBottom: 10 }}
        />
      )}

      <View style={s.headerRow}>
        <Text style={s.count}>{sites.length} site(s) d&apos;implantation</Text>
        {canCreateSites && selectedEntId && (
          <TouchableOpacity style={s.addBtn} onPress={openCreateSite}>
            <Ionicons name="add" size={16} color="#fff" />
            <Text style={s.addBtnText}>Nouveau site</Text>
          </TouchableOpacity>
        )}
      </View>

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
            <Card key={site.id} style={isSelected ? { borderWidth: 2, borderColor: colors.primary } : null}>
              <TouchableOpacity onPress={() => setSelectedSite(isSelected ? null : site)}>
                <View style={s.rowBetween}>
                  <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                    <Text style={s.siteTitle}>{site.nom}</Text>
                    <Text style={s.muted}>
                      {[site.adresse, site.ville, site.pays].filter(Boolean).join(', ') ||
                        'Adresse non renseignée'}
                    </Text>
                    <View style={s.badgesRow}>
                      <Badge
                        label={hasGps ? `GPS OK (${site.rayon_metres || 100}m)` : 'GPS non configuré'}
                        tone={hasGps ? 'success' : 'warning'}
                      />
                      <Badge label={`${siteEmpCount} emp.`} tone="neutral" />
                      <Badge label={`${siteTermCount} borne(s)`} tone="neutral" />
                      {siteHoraire && <Badge label={siteHoraire.nom} tone="success" />}
                      <Badge
                        label={isSelected ? 'Dépts ouverts' : 'Voir dépts'}
                        tone="neutral"
                      />
                    </View>
                  </View>
                  {canWriteSites && (
                    <View style={{ flexDirection: 'row', gap: 10, flexShrink: 0 }}>
                      <TouchableOpacity onPress={() => openEditSite(site)}>
                        <Ionicons name="create-outline" size={20} color={colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          const warn =
                            siteEmpCount > 0 || siteTermCount > 0
                              ? `\n(${siteEmpCount} employé(s) et ${siteTermCount} borne(s) rattachés)`
                              : '';
                          Alert.alert('Archiver', `Archiver le site "${site.nom}" ?${warn}`, [
                            { text: 'Annuler', style: 'cancel' },
                            {
                              text: 'Archiver',
                              style: 'destructive',
                              onPress: () => archiveSiteMutation.mutate(site.id),
                            },
                          ]);
                        }}
                      >
                        <Ionicons name="trash-outline" size={20} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </TouchableOpacity>

              {isSelected && (
                <View style={s.deptBox}>
                  <View style={s.rowBetween}>
                    <Text style={s.deptHeading}>Départements ({depts.length})</Text>
                    {canWriteDepts && (
                      <TouchableOpacity
                        onPress={() => {
                          setEditingDept(null);
                          setDeptNom('');
                          setDeptModalOpen(true);
                        }}
                      >
                        <Text style={s.addLink}>+ Ajouter</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {depts.length === 0 ? (
                    <Text style={s.muted}>Aucun département dans ce site.</Text>
                  ) : (
                    depts.map((d) => {
                      const deptEmpCount = entEmps.filter(
                        (e) => String(e.departement_id || '') === String(d.id)
                      ).length;
                      const deptHoraire = entHoraires.find(
                        (h) => String(h.departement_id ?? h.dept_id ?? '') === String(d.id)
                      );
                      return (
                        <View key={d.id} style={s.deptRow}>
                          <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                            <Text style={s.deptName}>{d.nom}</Text>
                            <Text style={s.deptMeta}>
                              {deptEmpCount} emp. • {deptHoraire ? `Horaire : ${deptHoraire.nom}` : 'Aucun horaire lié'}
                            </Text>
                          </View>
                          {canWriteDepts && (
                            <View style={{ flexDirection: 'row', gap: 10, flexShrink: 0 }}>
                              <TouchableOpacity
                                onPress={() => {
                                  setEditingDept(d);
                                  setDeptNom(d.nom);
                                  setDeptModalOpen(true);
                                }}
                              >
                                <Ionicons name="create-outline" size={18} color={colors.primary} />
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => {
                                  const warn =
                                    deptEmpCount > 0 ? `\n(${deptEmpCount} employé(s) y sont rattachés)` : '';
                                  Alert.alert('Archiver', `Archiver le département "${d.nom}" ?${warn}`, [
                                    { text: 'Annuler', style: 'cancel' },
                                    {
                                      text: 'Archiver',
                                      style: 'destructive',
                                      onPress: () => archiveDeptMutation.mutate(d.id),
                                    },
                                  ]);
                                }}
                              >
                                <Ionicons name="trash-outline" size={18} color={colors.danger} />
                              </TouchableOpacity>
                            </View>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>
              )}
            </Card>
          );
        })
      )}

      <Modal
        visible={siteModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setSiteModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                <Text style={s.modalTitle}>{editingSite ? 'Modifier le site' : 'Nouveau site'}</Text>
                <TextInput
                  style={s.input}
                  placeholder="Nom du site *"
                  placeholderTextColor={colors.textMuted}
                  value={siteNom}
                  onChangeText={setSiteNom}
                />
                <TextInput
                  style={s.input}
                  placeholder="Adresse"
                  placeholderTextColor={colors.textMuted}
                  value={siteAdresse}
                  onChangeText={setSiteAdresse}
                />
                <TextInput
                  style={s.input}
                  placeholder="Ville"
                  placeholderTextColor={colors.textMuted}
                  value={siteVille}
                  onChangeText={setSiteVille}
                />
                <TextInput
                  style={s.input}
                  placeholder="Pays"
                  placeholderTextColor={colors.textMuted}
                  value={sitePays}
                  onChangeText={setSitePays}
                />
                <Text style={s.sectionHint}>Géolocalisation (pour QR Code)</Text>
                <TextInput
                  style={s.input}
                  placeholder="Latitude (ex: 12.3714)"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={siteLat}
                  onChangeText={setSiteLat}
                />
                <TextInput
                  style={s.input}
                  placeholder="Longitude (ex: -1.5197)"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={siteLng}
                  onChangeText={setSiteLng}
                />
                <TextInput
                  style={s.input}
                  placeholder="Rayon autorisé en mètres (défaut 100)"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={siteRayon}
                  onChangeText={setSiteRayon}
                />
                <Button
                  title="Enregistrer"
                  loading={saveSiteMutation.isPending}
                  onPress={handleSaveSite}
                />
                <TouchableOpacity style={s.closeBtn} onPress={() => setSiteModalOpen(false)}>
                  <Text style={s.closeBtnText}>Annuler</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={deptModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setDeptModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled">
                <Text style={s.modalTitle}>
                  {editingDept ? 'Renommer le département' : 'Nouveau département'}
                </Text>
                <TextInput
                  style={s.input}
                  placeholder="Nom du département *"
                  placeholderTextColor={colors.textMuted}
                  value={deptNom}
                  onChangeText={setDeptNom}
                />
                <Button
                  title="Enregistrer"
                  loading={saveDeptMutation.isPending}
                  onPress={handleSaveDept}
                />
                <TouchableOpacity style={s.closeBtn} onPress={() => setDeptModalOpen(false)}>
                  <Text style={s.closeBtnText}>Annuler</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 },
  count: { fontSize: 14, color: colors.textMuted, fontWeight: '600', flexShrink: 1 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  addBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: '#fff' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  siteTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  badgesRow: { flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  deptBox: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  deptHeading: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 8 },
  addLink: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  deptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 10,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    marginBottom: 6,
  },
  deptName: { fontSize: 14, fontWeight: '600', color: colors.text },
  deptMeta: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  sectionHint: { fontSize: 13, fontWeight: '700', color: colors.text, marginBottom: 6, marginTop: 4 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
    maxHeight: '90%',
  },
  modalTitle: { fontSize: 19, fontWeight: '700', color: colors.primary, marginBottom: 14, textAlign: 'center' },
  input: {
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  closeBtn: { padding: 14, alignItems: 'center' },
  closeBtnText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
});
let s = makeSForTheme();
