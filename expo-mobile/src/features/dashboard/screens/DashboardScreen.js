import React, { useMemo, useState, useEffect } from 'react';
import { ScrollView, Text, StyleSheet, View, TouchableOpacity, RefreshControl } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../hooks/useAuth';
import { useScope } from '../../../hooks/useScope';
import { ROLES, ROLE_LABELS } from '../../../config/roles';
import { ACCESS, isAllowed } from '../../../config/access';
import { getModuleMeta, METHODE_LABELS } from '../../../modules/registry';
import { pointagesApi } from '../../pointages/api';
import { pointeusesApi } from '../../pointeuses/api';
import { useEntreprises } from '../../entreprises/hooks';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import RoleWelcomeGuide from '../../../components/RoleWelcomeGuide';
import Can from '../../../components/Can';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import SuperAdminDashboard from './SuperAdminDashboard';
import { isTerminalOnline } from '../../../utils/terminalUtils';
import EmployeeConsentModal from '../../../components/EmployeeConsentModal';
import InstallationPvModal from '../../../components/InstallationPvModal';
import { fetchEmployeeConsent } from '../../../utils/complianceStore';
import { colors } from '../../../theme/colors';
import { spacing } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';
import { useI18n } from '../../../context/I18nContext';

function getLocalTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSameLocalDay(raw, todayStr) {
  if (!raw) return false;
  const s = String(raw);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s === todayStr;
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return s.startsWith(todayStr);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}` === todayStr;
}

function GenericDashboard({ onNavigateSpace, onInstallTerminal, guideVersion = 0 }) {
  const s = useThemeStyles(makeSForTheme);
  const { t, lang } = useI18n();
  const ctx = useAuth();
  const { user, modules = [] } = ctx;
  const isEmployee = user?.role === ROLES.EMPLOYE;
  const [consentOpen, setConsentOpen] = useState(false);
  const [pvOpen, setPvOpen] = useState(false);
  const [consentRecord, setConsentRecord] = useState(null);
  const { portee, siteIds, entrepriseIds, selectedEntId, selectEntreprise } = useScope();

  useEffect(() => {
    if (!isEmployee) return;
    fetchEmployeeConsent(user).then((res) => {
      if (res) setConsentRecord(res);
    });
  }, [isEmployee, user]);
  const todayStr = getLocalTodayStr();
  const isTech = user.role === ROLES.TECHNICIEN;
  const canViewPointages = isAllowed(ACCESS.pointages, ctx);
  const canViewTerminals = !isEmployee && (isAllowed(ACCESS.pointeuses, ctx) || isTech);

  const entreprises = useEntreprises();
  const entList = entreprises.data || [];
  const activeEntId = isTech
    ? selectedEntId && entList.some((e) => String(e.id) === String(selectedEntId))
      ? String(selectedEntId)
      : ''
    : user.entreprise_id
      ? String(user.entreprise_id)
      : '';

  const pointagesQuery = useQuery({
    queryKey: ['role-dash-pointages', activeEntId, todayStr],
    queryFn: async () => {
      try {
        const res = await pointagesApi.list({
          entreprise_id: activeEntId || undefined,
          date: todayStr,
          limit: 500,
        });
        return res?.items || [];
      } catch {
        return [];
      }
    },
    enabled: canViewPointages,
    refetchInterval: 120000,
  });

  const pointeusesQuery = useQuery({
    queryKey: ['role-dash-pointeuses', activeEntId],
    queryFn: () =>
      pointeusesApi
        .list({ entreprise_id: activeEntId || undefined })
        .catch(() => []),
    enabled: canViewTerminals,
    refetchInterval: 120000,
  });

  const todayScans = useMemo(() => {
    const raw = Array.isArray(pointagesQuery.data) ? pointagesQuery.data : [];
    const allowedSites = portee === 'sites' ? new Set(siteIds.map(String)) : null;
    return raw
      .filter((pt) => {
        if (!isSameLocalDay(pt.date || pt.date_heure || pt.horodatage || pt.cree_le, todayStr)) {
          return false;
        }
        if (allowedSites && pt.site_id && !allowedSites.has(String(pt.site_id))) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ta = new Date(a.date || a.date_heure || a.horodatage || a.cree_le || 0).getTime();
        const tb = new Date(b.date || b.date_heure || b.horodatage || b.cree_le || 0).getTime();
        return tb - ta;
      });
  }, [pointagesQuery.data, todayStr, portee, siteIds]);

  const terminals = useMemo(() => {
    const raw = Array.isArray(pointeusesQuery.data) ? pointeusesQuery.data : [];
    const allowedSites = portee === 'sites' ? new Set(siteIds.map(String)) : null;
    return raw.filter((p) => {
      if (activeEntId && String(p.entreprise_id || '') !== activeEntId) return false;
      if (allowedSites && p.site_id && !allowedSites.has(String(p.site_id))) return false;
      return true;
    });
  }, [pointeusesQuery.data, activeEntId, portee, siteIds]);

  const onlineTerms = terminals.filter(isTerminalOnline);
  const offlineTerms = terminals.filter((p) => !isTerminalOnline(p));
  const retardsCount = todayScans.filter(
    (pt) =>
      pt.statut_presence === 'retard' ||
      pt.en_retard ||
      (pt.retard_minutes && Number(pt.retard_minutes) > 0)
  ).length;
  const rejetsCount = todayScans.filter(
    (pt) => pt.resultat === 'refuse' || pt.resultat === 'inconnu'
  ).length;

  let perimetre = t('dashboard.scopeWholeEnterprise');
  if (isTech) perimetre = `${entrepriseIds.length || entList.length} ${t('dashboard.scopeEnterprisesCount')}`;
  else if (portee === 'sites') perimetre = `${siteIds.length} ${t('dashboard.scopeSitesCount')}`;

  return (
    <ScrollView
      style={s.container}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={pointagesQuery.isRefetching || pointeusesQuery.isRefetching}
          onRefresh={() => {
            if (canViewPointages) pointagesQuery.refetch();
            if (canViewTerminals) pointeusesQuery.refetch();
          }}
        />
      }
    >
      <Text style={s.hello}>{t('dashboard.welcome')}</Text>
      <Text style={s.muted} numberOfLines={1}>
        {isEmployee
          ? [user.employe_prenom, user.employe_nom].filter(Boolean).join(' ') || user.email
          : `${user.email} · ${ROLE_LABELS[user.role] || user.role}`}
      </Text>

      {isTech && entList.length > 1 && (
        <View style={{ marginTop: 12 }}>
          <SearchableEnterpriseSelect
            entreprises={entList}
            value={activeEntId}
            allowAll
            allLabel={t('dashboard.allEnterprisesOption')}
            onChange={(val) => selectEntreprise(val)}
          />
        </View>
      )}

      <RoleWelcomeGuide
        onNavigateSpace={onNavigateSpace}
        onInstallTerminal={onInstallTerminal}
        guideVersion={guideVersion}
      />

      {isEmployee && !consentRecord && (
        <Card
          style={{
            marginTop: spacing.md,
            backgroundColor: colors.warningSoft,
            borderColor: colors.warningBorder,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="document-text-outline" size={20} color={colors.warningText} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 13.5, fontWeight: '700', color: colors.warningText }}>
                {t('dashboard.consentTodoTitle')}
              </Text>
              <Text style={{ fontSize: 12, color: colors.warningText, marginTop: 2 }}>
                {t('dashboard.consentTodoDesc')}
              </Text>
            </View>
          </View>
          <Button
            title={t('dashboard.readAndSign')}
            style={{ marginTop: 10 }}
            onPress={() => setConsentOpen(true)}
          />
        </Card>
      )}

      {(canViewPointages || canViewTerminals) && (
        <View style={s.kpiRow}>
          {canViewPointages && (
            <TouchableOpacity
              style={s.kpiCol}
              activeOpacity={0.75}
              onPress={() => onNavigateSpace?.('presences', 'historique')}
            >
              <Card style={{ marginBottom: 0 }}>
                <Text style={[s.kpiNum, { color: colors.success }]}>
                  {pointagesQuery.isLoading ? '–' : todayScans.length}
                </Text>
                <Text style={s.kpiTitle}>{isEmployee ? t('dashboard.myScansToday') : t('dashboard.scansToday')}</Text>
                <Text style={[s.kpiSub, rejetsCount > 0 && { color: colors.danger }]} numberOfLines={1}>
                  {rejetsCount > 0 ? `${rejetsCount} ${t('dashboard.rejections')}` : t('dashboard.historyArrow')}
                </Text>
              </Card>
            </TouchableOpacity>
          )}
          {canViewPointages && !isTech && (
            <TouchableOpacity
              style={s.kpiCol}
              activeOpacity={0.75}
              onPress={() => onNavigateSpace?.('presences', 'presences')}
            >
              <Card style={{ marginBottom: 0 }}>
                <Text style={[s.kpiNum, { color: colors.warning }]}>
                  {pointagesQuery.isLoading ? '–' : retardsCount}
                </Text>
                <Text style={s.kpiTitle}>{isEmployee ? t('dashboard.myLatesToday') : t('dashboard.latesToday')}</Text>
                <Text style={s.kpiSub} numberOfLines={1}>{t('dashboard.presencesArrow')}</Text>
              </Card>
            </TouchableOpacity>
          )}
          {canViewTerminals && (
            <TouchableOpacity
              style={s.kpiCol}
              activeOpacity={0.75}
              onPress={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
            >
              <Card style={{ marginBottom: 0 }}>
                <Text style={[s.kpiNum, { color: colors.primary }]}>
                  {pointeusesQuery.isLoading ? '–' : `${onlineTerms.length}/${terminals.length}`}
                </Text>
                <Text style={s.kpiTitle}>{t('dashboard.terminalsOnline')}</Text>
                <Text style={[s.kpiSub, offlineTerms.length > 0 && { color: colors.danger }]} numberOfLines={1}>
                  {offlineTerms.length > 0 ? `${offlineTerms.length} ${t('dashboard.terminalsOffline')}` : t('dashboard.allTerminalsActive')}
                </Text>
              </Card>
            </TouchableOpacity>
          )}
        </View>
      )}

      {canViewTerminals && offlineTerms.length > 0 && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
        >
          <Card style={{ marginTop: 10, backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="warning-outline" size={17} color={colors.dangerText} />
              <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: colors.dangerText }}>
                {offlineTerms.length} {t('dashboard.offlineAlertPrefix')}{' '}
                {offlineTerms
                  .slice(0, 2)
                  .map((p) => p.nom || p.serial || p.code_bios)
                  .join(', ')}
              </Text>
            </View>
          </Card>
        </TouchableOpacity>
      )}

      {!isEmployee && <Card style={{ marginTop: spacing.md }}>
        <Text style={s.label}>{t('dashboard.scopeTitle')}</Text>
        <Text style={s.value}>{perimetre}</Text>
        {modules.length > 0 && (
          <>
            <Text style={[s.label, { marginTop: 12, marginBottom: 6 }]}>{t('dashboard.activeModulesLabel')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {modules.map((m) => {
                const meta = getModuleMeta(m);
                return (
                  <TouchableOpacity key={m} onPress={() => onNavigateSpace?.(`mod_${m}`)}>
                    <Badge label={meta?.label || m} tone="success" />
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}
      </Card>}

      {canViewPointages && todayScans.length > 0 && (
        <Card style={{ marginBottom: 12 }}>
          <Text style={s.sectionTitle}>{t('dashboard.latestScansToday')}</Text>
          {todayScans.slice(0, 4).map((pt, i) => {
            const methKey = String(pt.methode || 'biometrie').toLowerCase();
            const unknownLabel =
              methKey === 'rfid'
                ? 'Badge RFID inconnu'
                : methKey === 'qrcode'
                  ? 'Scan QR inconnu'
                  : 'Empreinte inconnue';
            const empName =
              [pt.employe_prenom || pt.employe?.prenom, pt.employe_nom || pt.employe?.nom]
                .filter(Boolean)
                .join(' ') ||
              pt.nom ||
              (pt.employe_id ? `Employé #${pt.employe_id}` : unknownLabel);
            const meth = METHODE_LABELS[methKey] || pt.methode || 'Biométrie';
            const dt = new Date(pt.date || pt.date_heure || pt.horodatage || pt.cree_le);
            const timeStr = Number.isNaN(dt.getTime())
              ? '—'
              : dt.toLocaleTimeString(lang === 'en' ? 'en-US' : 'fr-FR', { hour: '2-digit', minute: '2-digit' });
            return (
              <View
                key={pt.id || i}
                style={[
                  s.scanRow,
                  i === Math.min(todayScans.length, 4) - 1 && { borderBottomWidth: 0 },
                ]}
              >
                <Text style={s.scanEmp} numberOfLines={1}>
                  {empName}
                </Text>
                <Text style={s.scanMeta}>
                  {timeStr} · {meth}
                </Text>
              </View>
            );
          })}
        </Card>
      )}

      <View style={{ gap: 10 }}>
        {(isAllowed(ACCESS.moduleQrcode, ctx) || (isEmployee && modules.length === 0)) && (
          <Button
            title={t('dashboard.btnQrClock')}
            onPress={() => onNavigateSpace?.('mod_qrcode', 'pointer')}
          />
        )}
        {!isEmployee && <Can rule={ACCESS.genererBios}>
          <Button
            title={t('dashboard.btnInstallTerminal')}
            style={{ backgroundColor: colors.success }}
            onPress={onInstallTerminal}
          />
        </Can>}
        {isTech && (
          <Button
            title={t('dashboard.btnPvClient')}
            variant="secondary"
            onPress={() => setPvOpen(true)}
          />
        )}
        {!isEmployee && <Can rule={ACCESS.sectionOrganisation}>
          <Button
            title={t('dashboard.btnOrganisation')}
            variant="secondary"
            onPress={() => onNavigateSpace?.('organisation')}
          />
        </Can>}
        {!isEmployee && <Can rule={ACCESS.pointeuses}>
          <Button
            title={t('dashboard.btnTerminalsDiag')}
            variant="secondary"
            onPress={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
          />
        </Can>}
        <Can rule={ACCESS.menuRapports}>
          <Button
            title={t('dashboard.btnReports')}
            onPress={() => onNavigateSpace?.('presences', 'presences')}
          />
        </Can>
        {user.role === ROLES.EMPLOYE && (
          <Button
            title={consentRecord ? t('dashboard.btnConsentSigned') : t('dashboard.btnConsentSign')}
            variant="secondary"
            onPress={() => setConsentOpen(true)}
          />
        )}
        {user.role === ROLES.EMPLOYE && (
          <Button
            title={t('dashboard.btnMyAccount')}
            variant="secondary"
            onPress={() => onNavigateSpace?.('compte')}
          />
        )}
      </View>

      {isEmployee && (
        <EmployeeConsentModal
          visible={consentOpen}
          user={user}
          onClose={() => setConsentOpen(false)}
          onSigned={(saved) => setConsentRecord(saved)}
        />
      )}

      {isTech && (
        <InstallationPvModal
          visible={pvOpen}
          onClose={() => setPvOpen(false)}
          initialEntrepriseId={activeEntId || ''}
        />
      )}
    </ScrollView>
  );
}

export default function DashboardScreen({ onNavigateSpace, onInstallTerminal, guideVersion = 0 }) {
  const s = useThemeStyles(makeSForTheme);

  const { user } = useAuth();
  return user.role === ROLES.SUPERADMIN ? (
    <SuperAdminDashboard
      onNavigateSpace={onNavigateSpace}
      onInstallTerminal={onInstallTerminal}
    />
  ) : (
    <GenericDashboard
      onNavigateSpace={onNavigateSpace}
      onInstallTerminal={onInstallTerminal}
      guideVersion={guideVersion}
    />
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  hello: { fontSize: 22, fontWeight: '700', color: colors.text },
  muted: { color: colors.textMuted },
  label: { color: colors.textMuted, fontSize: 12 },
  value: { fontSize: 15, fontWeight: '600', color: colors.text },
  kpiRow: { flexDirection: 'row', gap: 10, marginTop: spacing.md },
  kpiCol: { flex: 1, minWidth: 0 },
  kpiNum: { fontSize: 24, fontWeight: '700', color: colors.primary },
  kpiTitle: { fontSize: 12, fontWeight: '600', color: colors.text, marginTop: 2 },
  kpiSub: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 8 },
  scanRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  scanEmp: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: '600', color: colors.text },
  scanMeta: { fontSize: 11, color: colors.textMuted, flexShrink: 0 },
});
