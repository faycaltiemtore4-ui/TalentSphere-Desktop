import React, { useMemo, useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QrCode, Users, FileBarChart2, Cpu, Wrench, RefreshCw, AlertTriangle, UserCircle2, FileCheck2, ClipboardCheck } from 'lucide-react';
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
import SuperAdminDashboard from './SuperAdminDashboard';
import { isTerminalOnline } from '../../../utils/terminalUtils';
import { isMobilePhoneDevice } from '../../../utils/platform';
import EmployeeConsentModal from '../../../components/EmployeeConsentModal';
import InstallationPvModal from '../../../components/InstallationPvModal';
import { getLocalEmployeeConsent, fetchEmployeeConsent } from '../../../utils/complianceStore';
import { colors } from '../../../theme/colors';
import { spacing } from '../../../theme/spacing';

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
  const ctx = useAuth();
  const { user, modules = [] } = ctx;
  const canUsePhoneQrClockIn = isMobilePhoneDevice();
  const isEmployee = user.role === ROLES.EMPLOYE;
  const [consentOpen, setConsentOpen] = useState(false);
  const [pvOpen, setPvOpen] = useState(false);
  const [consentRecord, setConsentRecord] = useState(() => (isEmployee ? getLocalEmployeeConsent(user) : null));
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
          limit: 200,
        });
        return res?.items || [];
      } catch {
        return [];
      }
    },
    enabled: canViewPointages,
    refetchInterval: 30000,
  });

  const pointeusesQuery = useQuery({
    queryKey: ['role-dash-pointeuses', activeEntId],
    queryFn: () =>
      pointeusesApi
        .list({ entreprise_id: activeEntId || undefined })
        .catch(() => []),
    enabled: canViewTerminals,
    refetchInterval: 30000,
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

  let perimetre = 'Toute votre entreprise';
  if (isTech) perimetre = `${entrepriseIds.length || entList.length} entreprise(s) confiée(s)`;
  else if (portee === 'sites') perimetre = `${siteIds.length} site(s) autorisé(s)`;

  const isRefreshing = pointagesQuery.isRefetching || pointeusesQuery.isRefetching;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.text }}>Bienvenue 👋</div>
          <div style={{ color: colors.textMuted, marginTop: 2, fontSize: 13 }}>
            {isEmployee
              ? [user.employe_prenom, user.employe_nom].filter(Boolean).join(' ') || user.email
              : `${user.email} · ${ROLE_LABELS[user.role] || user.role}`}
          </div>
        </div>
        {(canViewPointages || canViewTerminals) && (
          <button
            type="button"
            className="icon-btn"
            title="Actualiser"
            disabled={isRefreshing}
            onClick={() => {
              if (canViewPointages) pointagesQuery.refetch();
              if (canViewTerminals) pointeusesQuery.refetch();
            }}
          >
            <RefreshCw
              size={18}
              style={isRefreshing ? { animation: 'spin 0.8s linear infinite' } : undefined}
            />
          </button>
        )}
      </div>

      {isTech && entList.length > 1 && (
        <div style={{ marginTop: 12 }}>
          <SearchableEnterpriseSelect
            entreprises={entList}
            value={activeEntId}
            allowAll
            allLabel="— Toutes mes entreprises —"
            onChange={(val) => selectEntreprise(val)}
          />
        </div>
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
            border: `1px solid ${colors.warningBorder}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 200 }}>
              <FileCheck2 size={20} color={colors.warningText} />
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: colors.warningText }}>
                  Consentement employé à signer
                </div>
                <div style={{ fontSize: 12, color: colors.warningText, opacity: 0.9 }}>
                  Merci de lire et signer électroniquement votre accord de suivi de présence et pointage sur site.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConsentOpen(true)}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: colors.primary,
                color: '#fff',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Lire & signer
            </button>
          </div>
        </Card>
      )}

      {(canViewPointages || canViewTerminals) && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: spacing.md }}>
          {canViewPointages && (
            <Card
              style={{ marginBottom: 0 }}
              onClick={() => onNavigateSpace?.('presences', 'historique')}
            >
              <div style={{ fontSize: 26, fontWeight: 700, color: colors.success, fontVariantNumeric: 'tabular-nums' }}>
                {pointagesQuery.isLoading ? '–' : todayScans.length}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: colors.text, marginTop: 2 }}>
                {isEmployee ? 'Mes pointages du jour' : 'Pointages du jour'}
              </div>
              <div style={{ fontSize: 11, color: rejetsCount > 0 ? colors.danger : colors.textMuted, marginTop: 2 }}>
                {rejetsCount > 0 ? `${rejetsCount} rejet(s) · ` : ''}Voir historique →
              </div>
            </Card>
          )}
          {canViewPointages && !isTech && (
            <Card
              style={{ marginBottom: 0 }}
              onClick={() => onNavigateSpace?.('presences', 'presences')}
            >
              <div style={{ fontSize: 26, fontWeight: 700, color: colors.warning, fontVariantNumeric: 'tabular-nums' }}>
                {pointagesQuery.isLoading ? '–' : retardsCount}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: colors.text, marginTop: 2 }}>
                {isEmployee ? 'Mes retards du jour' : 'Retards du jour'}
              </div>
              <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                Présences du jour →
              </div>
            </Card>
          )}
          {canViewTerminals && (
            <Card
              style={{ marginBottom: 0 }}
              onClick={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
            >
              <div style={{ fontSize: 26, fontWeight: 700, color: colors.primary, fontVariantNumeric: 'tabular-nums' }}>
                {pointeusesQuery.isLoading ? '–' : `${onlineTerms.length}/${terminals.length}`}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: colors.text, marginTop: 2 }}>
                Bornes en ligne
              </div>
              <div style={{ fontSize: 11, color: offlineTerms.length > 0 ? colors.danger : colors.textMuted, marginTop: 2 }}>
                {offlineTerms.length > 0 ? `${offlineTerms.length} hors ligne` : 'Toutes actives'}
              </div>
            </Card>
          )}
        </div>
      )}

      {canViewTerminals && offlineTerms.length > 0 && (
        <Card
          style={{
            marginTop: 10,
            backgroundColor: colors.dangerSoft,
            border: `1px solid ${colors.dangerBorder}`,
          }}
          onClick={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: colors.dangerText, fontSize: 13, fontWeight: 700 }}>
            <AlertTriangle size={16} />
            <span>
              {offlineTerms.length} borne(s) hors ligne :{' '}
              {offlineTerms
                .slice(0, 2)
                .map((p) => p.nom || p.serial || p.code_bios)
                .join(', ')}
            </span>
          </div>
        </Card>
      )}

      {!isEmployee && (
        <Card style={{ marginTop: spacing.md }}>
          <div style={{ color: colors.textMuted, fontSize: 12 }}>Périmètre</div>
          <div style={{ fontSize: 15, fontWeight: 600, color: colors.text, marginTop: 2 }}>
            {perimetre}
          </div>
          {modules.length > 0 && (
            <>
              <div style={{ color: colors.textMuted, fontSize: 12, marginTop: 12, marginBottom: 6 }}>
                Modules actifs (touchez pour ouvrir)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {modules.map((m) => {
                  const meta = getModuleMeta(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onNavigateSpace?.(`mod_${m}`)}
                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                    >
                      <Badge label={meta?.label || m} tone="success" />
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </Card>
      )}

      {canViewPointages && todayScans.length > 0 && (
        <Card style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: colors.text, marginBottom: 8 }}>
            Derniers pointages du jour
          </div>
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
              : dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
            return (
              <div
                key={pt.id || i}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '6px 0',
                  borderBottom: i < Math.min(todayScans.length, 4) - 1 ? `1px solid ${colors.border}` : 'none',
                  fontSize: 12,
                }}
              >
                <span style={{ fontWeight: 600, color: colors.text }}>{empName}</span>
                <span style={{ color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                  {timeStr} · {meth}
                </span>
              </div>
            );
          })}
        </Card>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {canUsePhoneQrClockIn &&
          (isAllowed(ACCESS.moduleQrcode, ctx) || (isEmployee && modules.length === 0)) && (
          <button
            type="button"
            onClick={() => onNavigateSpace?.('mod_qrcode', 'pointer')}
            className="btn"
            style={{ backgroundColor: '#0D9488' }}
          >
            <QrCode size={18} />
            <span>Pointer avec QR Code</span>
          </button>
        )}

        {!isEmployee && (
          <Can rule={ACCESS.genererBios}>
            <button
              type="button"
              onClick={onInstallTerminal}
              className="btn"
              style={{ backgroundColor: colors.success }}
            >
              <Wrench size={18} />
              <span>Installer une pointeuse (Assistant BIOS)</span>
            </button>
          </Can>
        )}

        {isTech && (
          <button
            type="button"
            onClick={() => setPvOpen(true)}
            className="btn"
            style={{ backgroundColor: colors.accentSurface, color: colors.primary, border: `1px solid ${colors.primary}` }}
          >
            <ClipboardCheck size={18} color={colors.primary} />
            <span>PV & Recette d&apos;installation client</span>
          </button>
        )}

        {!isEmployee && (
          <Can rule={ACCESS.sectionOrganisation}>
            <button
              type="button"
              onClick={() => onNavigateSpace?.('organisation')}
              className="btn"
              style={{ backgroundColor: colors.card, color: colors.text, border: `1px solid ${colors.border}` }}
            >
              <Users size={18} color={colors.primary} />
              <span>Organisation (Sites, Employés, Horaires)</span>
            </button>
          </Can>
        )}

        {!isEmployee && (
          <Can rule={ACCESS.pointeuses}>
            <button
              type="button"
              onClick={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
              className="btn"
              style={{ backgroundColor: colors.card, color: colors.text, border: `1px solid ${colors.border}` }}
            >
              <Cpu size={18} color={colors.primary} />
              <span>Pointeuses & Diagnostic</span>
            </button>
          </Can>
        )}

        <Can rule={ACCESS.menuRapports}>
          <button
            type="button"
            onClick={() => onNavigateSpace?.('presences', 'presences')}
            className="btn"
            style={{ backgroundColor: colors.primary }}
          >
            <FileBarChart2 size={18} />
            <span>Présences & Exports PDF/CSV</span>
          </button>
        </Can>

        {user.role === ROLES.EMPLOYE && (
          <button
            type="button"
            onClick={() => setConsentOpen(true)}
            className="btn"
            style={{ backgroundColor: colors.card, color: colors.text, border: `1px solid ${colors.border}` }}
          >
            <FileCheck2 size={18} color={consentRecord ? colors.success : colors.warning} />
            <span>{consentRecord ? 'Mon consentement signé (PDF)' : 'Signer mon consentement employé'}</span>
          </button>
        )}

        {user.role === ROLES.EMPLOYE && (
          <button
            type="button"
            onClick={() => onNavigateSpace?.('compte')}
            className="btn"
            style={{ backgroundColor: colors.card, color: colors.text, border: `1px solid ${colors.border}` }}
          >
            <UserCircle2 size={18} color={colors.primary} />
            <span>Mon compte & sécurité</span>
          </button>
        )}
      </div>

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
    </div>
  );
}

export default function DashboardScreen({ onNavigateSpace, onInstallTerminal, guideVersion = 0 }) {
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
