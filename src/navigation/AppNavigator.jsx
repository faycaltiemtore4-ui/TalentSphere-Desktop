import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Home,
  Building2,
  MapPin,
  Users,
  CalendarClock,
  Cpu,
  Fingerprint,
  Clock,
  QrCode,
  Smartphone,
  CreditCard,
  FileBarChart2,
  Blocks,
  ShieldCheck,
  ShieldOff,
  Bell,
  SlidersHorizontal,
  UserCircle2,
  Menu,
  ArrowLeft,
  ChevronRight,
  X,
  Radio,
  IdCard,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { ACCESS, isAllowed } from '../config/access';
import { PERMISSIONS, NIVEAU } from '../config/permissions';
import { ROLES, ROLE_LABELS } from '../config/roles';
import { MODULE_REGISTRY } from '../modules/registry';
import { ScopeProvider } from '../context/ScopeContext';
import NotificationBannerHost from '../components/NotificationBannerHost';
import LiveActivityMonitor from '../components/LiveActivityMonitor';
import PWAInstallButton from '../components/PWAInstallButton';
import { reopenRoleGuide } from '../utils/onboardingStorage';
import { isMobilePhoneDevice } from '../utils/platform';
import { useI18n } from '../context/I18nContext';

import DashboardScreen from '../features/dashboard/screens/DashboardScreen';
import EntreprisesScreen from '../screens/EntreprisesScreen';
import EntrepriseDetailScreen from '../screens/EntrepriseDetailScreen';
import InstallationAssistantScreen from '../screens/InstallationAssistantScreen';
import SitesDeptsScreen from '../features/organisation/screens/SitesDeptsScreen';
import EmployesScreen from '../features/employes/screens/EmployesScreen';
import PointeusesScreen from '../features/pointeuses/screens/PointeusesScreen';
import PointagesScreen from '../features/pointages/screens/PointagesScreen';
import QrCodeModuleScreen from '../features/modules/screens/QrCodeModuleScreen';
import RfidModuleScreen from '../features/modules/screens/RfidModuleScreen';
import RapportsScreen from '../features/rapports/screens/RapportsScreen';
import EquipementsScreen from '../features/admin/screens/EquipementsScreen';
import UtilisateursScreen from '../features/utilisateurs/screens/UtilisateursScreen';
import DemandesSuppressionScreen from '../features/admin/screens/DemandesSuppressionScreen';
import ModulesScreen from '../features/modules/screens/ModulesScreen';
import NotificationsScreen from '../features/notifications/screens/NotificationsScreen';
import MoreScreen from '../features/auth/screens/MoreScreen';

const ICON_MAP = {
  Home,
  Building2,
  MapPin,
  Users,
  CalendarClock,
  Cpu,
  Fingerprint,
  Clock,
  QrCode,
  Smartphone,
  CreditCard,
  FileBarChart2,
  Blocks,
  ShieldCheck,
  ShieldOff,
  Bell,
  SlidersHorizontal,
  UserCircle2,
  Radio,
  IdCard,
};

export default function AppNavigator() {
  const ctx = useAuth();
  const { user } = ctx;
  const { lang, setLang, t } = useI18n();
  const canUsePhoneQrClockIn = isMobilePhoneDevice();

  const spaces = useMemo(() => {
    const modRuleByCode = {
      biometrie: ACCESS.moduleBiometrie,
      qrcode: ACCESS.moduleQrcode,
      rfid: ACCESS.moduleRfid,
    };

    const moduleSpaces = MODULE_REGISTRY.map((mod) => ({
      key: `mod_${mod.code}`,
      group: t('nav.groups.modules'),
      title: t(`nav.spaces.mod_${mod.code}.title`, mod.label),
      shortTitle: t(`nav.spaces.mod_${mod.code}.shortTitle`, mod.shortLabel),
      subtitle: t(`nav.spaces.mod_${mod.code}.subtitle`, mod.description),
      Icon: mod.code === 'qrcode' ? QrCode : mod.code === 'rfid' ? CreditCard : Cpu,
      rule: modRuleByCode[mod.code],
      tabs: mod.tabs.map((tab) => {
        const translatedTab = { ...tab, label: t(`nav.tabs.${tab.key}`, tab.label) };
        if (mod.code === 'biometrie' && tab.key === 'enrolements') {
          return {
            ...translatedTab,
            Icon: ICON_MAP[tab.icon] || Fingerprint,
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          };
        }
        if (mod.code === 'biometrie' && tab.key === 'pointeuses') {
          return { ...translatedTab, Icon: ICON_MAP[tab.icon] || Cpu, rule: ACCESS.pointeuses };
        }
        if (mod.code === 'qrcode' && (tab.key === 'sites_qr' || tab.key === 'enrolement_mobile')) {
          return {
            ...translatedTab,
            Icon: ICON_MAP[tab.icon] || (tab.key === 'sites_qr' ? QrCode : Smartphone),
            rule: { roles: [ROLES.SUPERADMIN, ROLES.ADMIN, ROLES.RH, ROLES.TECHNICIEN] },
          };
        }
        if (mod.code === 'rfid' && tab.key === 'lecteurs') {
          return { ...translatedTab, Icon: ICON_MAP[tab.icon] || Radio, rule: ACCESS.pointeuses };
        }
        if (mod.code === 'rfid' && tab.key === 'badges') {
          return {
            ...translatedTab,
            Icon: ICON_MAP[tab.icon] || IdCard,
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          };
        }
        if (tab.key === 'pointages') {
          return { ...translatedTab, Icon: ICON_MAP[tab.icon] || Clock, rule: ACCESS.pointages };
        }
        return { ...translatedTab, Icon: ICON_MAP[tab.icon] || Smartphone, rule: null };
      }),
    }));

    return [
      {
        key: 'accueil',
        group: t('nav.groups.dashboard'),
        title: t('nav.spaces.accueil.title'),
        shortTitle: t('nav.spaces.accueil.shortTitle'),
        subtitle: t('nav.spaces.accueil.subtitle'),
        Icon: Home,
        rule: null,
        tabs: [],
      },
      {
        key: 'organisation',
        group: t('nav.groups.organisation'),
        title: t('nav.spaces.organisation.title'),
        shortTitle: t('nav.spaces.organisation.shortTitle'),
        subtitle: t('nav.spaces.organisation.subtitle'),
        Icon: Building2,
        rule: ACCESS.sectionOrganisation,
        tabs: [
          { key: 'entreprises', label: t('nav.tabs.entreprises'), Icon: Building2, rule: ACCESS.entreprises },
          { key: 'sites', label: t('nav.tabs.sites'), Icon: MapPin, rule: ACCESS.sitesDepts },
          {
            key: 'employes',
            label: t('nav.tabs.employes'),
            Icon: Users,
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          },
          {
            key: 'horaires',
            label: t('nav.tabs.horaires'),
            Icon: CalendarClock,
            rule: {
              anyOf: [
                { permission: PERMISSIONS.GERER_HORAIRES, niveau: NIVEAU.LECTURE },
                { permission: PERMISSIONS.GERER_JOURS_FERIES, niveau: NIVEAU.LECTURE },
              ],
            },
          },
        ],
      },
      ...moduleSpaces,
      {
        key: 'presences',
        group: t('nav.groups.presences'),
        title: t('nav.spaces.presences.title'),
        shortTitle: t('nav.spaces.presences.shortTitle'),
        subtitle: t('nav.spaces.presences.subtitle'),
        Icon: FileBarChart2,
        rule: ACCESS.sectionPresences,
        tabs: [
          { key: 'presences', label: t('nav.tabs.presences'), Icon: FileBarChart2, rule: ACCESS.sectionPresences },
          { key: 'historique', label: t('nav.tabs.historique'), Icon: Clock, rule: ACCESS.pointages },
        ],
      },
      {
        key: 'admin',
        group: t('nav.groups.admin'),
        title: t('nav.spaces.admin.title'),
        shortTitle: t('nav.spaces.admin.shortTitle'),
        subtitle: t('nav.spaces.admin.subtitle'),
        Icon: SlidersHorizontal,
        rule: ACCESS.sectionAdmin,
        tabs: [
          { key: 'equipements', label: t('nav.tabs.equipements'), Icon: Blocks, rule: ACCESS.equipements },
          { key: 'utilisateurs', label: t('nav.tabs.utilisateurs'), Icon: ShieldCheck, rule: ACCESS.menuUtilisateurs },
          { key: 'rgpd', label: t('nav.tabs.rgpd'), Icon: ShieldOff, rule: ACCESS.menuUtilisateurs },
          { key: 'modules', label: t('nav.tabs.modules'), Icon: SlidersHorizontal, rule: ACCESS.menuModules },
          { key: 'alertes', label: t('nav.tabs.alertes'), Icon: Bell, rule: null },
        ],
      },
      {
        key: 'compte',
        group: t('nav.groups.account'),
        title: t('nav.spaces.compte.title'),
        shortTitle: t('nav.spaces.compte.shortTitle'),
        subtitle: t('nav.spaces.compte.subtitle'),
        Icon: UserCircle2,
        rule: null,
        tabs: [],
      },
    ];
  }, [t]);

  const isEmployee = user?.role === ROLES.EMPLOYE;
  const hasExplicitQr = isAllowed(ACCESS.moduleQrcode, ctx);
  const canEmployeeUseQr = canUsePhoneQrClockIn && isEmployee && hasExplicitQr;
  const allowEmployeeQrFallback = canEmployeeUseQr;

  const visibleSpaces = useMemo(
    () =>
      spaces
        .filter((s) =>
          isEmployee
            ? ['accueil', 'presences', 'compte'].includes(s.key) ||
              (s.key === 'mod_qrcode' && allowEmployeeQrFallback)
            : isAllowed(s.rule, ctx)
        )
        .map((s) => ({
          ...s,
          ...(isEmployee && s.key === 'mod_qrcode'
            ? {
                title: t('nav.spaces.mod_qrcode_emp.title'),
                shortTitle: t('nav.spaces.mod_qrcode_emp.shortTitle'),
                subtitle: t('nav.spaces.mod_qrcode_emp.subtitle'),
              }
            : {}),
          visibleTabs: (s.tabs || []).filter((tab) => {
            if (!canUsePhoneQrClockIn && s.key === 'mod_qrcode' && tab.key === 'pointer') {
              return false;
            }
            return isEmployee
              ? (s.key !== 'presences' || ['presences', 'historique'].includes(tab.key)) &&
                  isAllowed(tab.rule, ctx)
              : isAllowed(tab.rule, ctx);
          }),
        })),
    [spaces, ctx, isEmployee, allowEmployeeQrFallback, canUsePhoneQrClockIn, t]
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSpaceKey, setActiveSpaceKey] = useState(() =>
    canEmployeeUseQr ? 'mod_qrcode' : 'accueil'
  );
  const [tabBySpace, setTabBySpace] = useState(() =>
    canEmployeeUseQr ? { mod_qrcode: 'pointer' } : {}
  );
  const lastEmployeeLandingRef = useRef(null);
  useEffect(() => {
    const landingSig = `${user?.id || ''}:${canEmployeeUseQr}`;
    if (lastEmployeeLandingRef.current === landingSig) return;
    lastEmployeeLandingRef.current = landingSig;
    if (canEmployeeUseQr) {
      setActiveSpaceKey('mod_qrcode');
      setTabBySpace((prev) => ({ ...prev, mod_qrcode: 'pointer' }));
    } else if (isEmployee) {
      setActiveSpaceKey('accueil');
    }
  }, [user?.id, isEmployee, canEmployeeUseQr]);
  const [entreprisesStack, setEntreprisesStack] = useState([{ screen: 'EntreprisesList', params: {} }]);
  const [bioStack, setBioStack] = useState([{ screen: 'PointeusesList', params: {} }]);
  const [compteNotifications, setCompteNotifications] = useState(false);
  const [headerNotifications, setHeaderNotifications] = useState(false);
  const [guideVersion, setGuideVersion] = useState(0);

  const currentSpace =
    visibleSpaces.find((s) => s.key === activeSpaceKey) || visibleSpaces[0];
  const currentSpaceKey = currentSpace?.key || 'accueil';
  const visibleTabs = currentSpace?.visibleTabs || [];
  const requestedTab = tabBySpace[currentSpaceKey];
  const currentTabKey =
    visibleTabs.find((t) => t.key === requestedTab)?.key || visibleTabs[0]?.key || '';

  const showBottomTabs = visibleTabs.length >= 2;

  const navigateSpace = (spaceKey, tabKey) => {
    setActiveSpaceKey(spaceKey);
    if (tabKey) {
      setTabBySpace((prev) => ({ ...prev, [spaceKey]: tabKey }));
    }
    if (spaceKey === 'organisation') {
      setEntreprisesStack([{ screen: 'EntreprisesList', params: {} }]);
    }
    if (spaceKey === 'mod_biometrie') {
      setBioStack([{ screen: 'PointeusesList', params: {} }]);
    }
    setCompteNotifications(false);
    setHeaderNotifications(false);
    setMenuOpen(false);
  };

  const openInstallTerminal = () => {
    setActiveSpaceKey('mod_biometrie');
    setTabBySpace((prev) => ({ ...prev, mod_biometrie: 'pointeuses' }));
    setBioStack([
      { screen: 'PointeusesList', params: {} },
      { screen: 'InstallationAssistant', params: {} },
    ]);
    setMenuOpen(false);
  };

  const makeNavigation = (setStack) => ({
    navigate: (screen, params = {}) =>
      setStack((prev) => [...prev, { screen, params }]),
    goBack: () =>
      setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev)),
  });

  const entreprisesNav = makeNavigation(setEntreprisesStack);
  const bioNav = makeNavigation(setBioStack);
  const currentEntrepriseEntry = entreprisesStack[entreprisesStack.length - 1];
  const currentBioEntry = bioStack[bioStack.length - 1];

  const getHeader = () => {
    if (headerNotifications) {
      return {
        title: t('nav.notificationsHeader'),
        canBack: true,
        onBack: () => setHeaderNotifications(false),
      };
    }
    if (currentSpaceKey === 'organisation' && currentTabKey === 'entreprises') {
      if (currentEntrepriseEntry.screen === 'EntrepriseDetail') {
        return { title: t('nav.companySheet'), canBack: true, onBack: entreprisesNav.goBack };
      }
      if (currentEntrepriseEntry.screen === 'InstallationAssistant') {
        return { title: t('nav.installAssistant'), canBack: true, onBack: entreprisesNav.goBack };
      }
    }
    if (currentSpaceKey === 'mod_biometrie' && currentTabKey === 'pointeuses') {
      if (currentBioEntry.screen === 'InstallationAssistant') {
        return { title: t('nav.installAssistant'), canBack: true, onBack: bioNav.goBack };
      }
    }
    if (currentSpaceKey === 'compte' && compteNotifications) {
      return {
        title: t('nav.notificationsHeader'),
        canBack: true,
        onBack: () => setCompteNotifications(false),
      };
    }
    const activeTabObj = visibleTabs.find((tab) => tab.key === currentTabKey);
    return {
      title: activeTabObj?.label || currentSpace?.title || t('nav.spaces.accueil.title'),
      canBack: false,
    };
  };

  const header = getHeader();

  const renderScreen = () => {
    if (headerNotifications && !isEmployee) {
      return <NotificationsScreen />;
    }
    if (currentSpaceKey === 'accueil') {
      return (
        <DashboardScreen
          onNavigateSpace={navigateSpace}
          onInstallTerminal={openInstallTerminal}
          guideVersion={guideVersion}
        />
      );
    }

    if (currentSpaceKey === 'organisation') {
      if (currentTabKey === 'entreprises') {
        if (currentEntrepriseEntry.screen === 'EntrepriseDetail') {
          return (
            <EntrepriseDetailScreen
              route={{ params: currentEntrepriseEntry.params }}
              navigation={entreprisesNav}
            />
          );
        }
        if (currentEntrepriseEntry.screen === 'InstallationAssistant') {
          return (
            <InstallationAssistantScreen
              route={{ params: currentEntrepriseEntry.params }}
              navigation={entreprisesNav}
            />
          );
        }
        return <EntreprisesScreen navigation={entreprisesNav} />;
      }
      if (currentTabKey === 'sites') return <SitesDeptsScreen />;
      if (currentTabKey === 'employes') return <EmployesScreen key="hr_employes" sectionMode="hr_employes" />;
      if (currentTabKey === 'horaires') return <EmployesScreen key="hr_horaires" sectionMode="hr_horaires" />;
    }

    if (currentSpaceKey === 'mod_biometrie') {
      const goAdminEquip = () => navigateSpace('admin', 'equipements');
      if (currentTabKey === 'pointeuses') {
        if (currentBioEntry.screen === 'InstallationAssistant') {
          return (
            <InstallationAssistantScreen
              route={{ params: currentBioEntry.params }}
              navigation={bioNav}
            />
          );
        }
        return (
          <PointeusesScreen
            navigation={bioNav}
            moduleFilter="biometrie"
            onNavigateAdmin={goAdminEquip}
          />
        );
      }
      if (currentTabKey === 'enrolements') {
        return (
          <EmployesScreen
            key="biometrie_enroll"
            sectionMode="biometrie_enroll"
            onNavigateAdmin={goAdminEquip}
          />
        );
      }
      if (currentTabKey === 'pointages') {
        return <PointagesScreen defaultMethode="biometrie" onNavigateAdmin={goAdminEquip} />;
      }
    }

    if (currentSpaceKey === 'mod_qrcode') {
      return (
        <QrCodeModuleScreen
          activeTab={currentTabKey || (canUsePhoneQrClockIn ? 'pointer' : 'sites_qr')}
          onNavigateAdmin={() => navigateSpace('admin', 'equipements')}
        />
      );
    }

    if (currentSpaceKey === 'mod_rfid') {
      return (
        <RfidModuleScreen
          activeTab={currentTabKey || 'lecteurs'}
          navigation={bioNav}
          onNavigateTab={(tabKey) => navigateSpace('mod_rfid', tabKey)}
          onNavigateAdmin={() => navigateSpace('admin', 'equipements')}
        />
      );
    }

    if (currentSpaceKey === 'presences') {
      if (currentTabKey === 'historique') return <PointagesScreen defaultMethode="" />;
      return <RapportsScreen />;
    }

    if (currentSpaceKey === 'admin') {
      if (currentTabKey === 'equipements') {
        return <EquipementsScreen onNavigateSpace={navigateSpace} />;
      }
      if (currentTabKey === 'utilisateurs') return <UtilisateursScreen />;
      if (currentTabKey === 'rgpd') return <DemandesSuppressionScreen />;
      if (currentTabKey === 'modules') return <ModulesScreen />;
      if (currentTabKey === 'alertes') return <NotificationsScreen />;
    }

    if (currentSpaceKey === 'compte') {
      if (compteNotifications && !isEmployee) return <NotificationsScreen />;
      return (
        <MoreScreen
          onOpenNotifications={() => setCompteNotifications(true)}
          onReopenGuide={() => {
            reopenRoleGuide(user?.id);
            setGuideVersion((v) => v + 1);
            navigateSpace('accueil');
          }}
        />
      );
    }

    return null;
  };

  const groupedSpaces = useMemo(() => {
    const groups = [];
    for (const sp of visibleSpaces) {
      let grp = groups.find((g) => g.title === sp.group);
      if (!grp) {
        grp = { title: sp.group, items: [] };
        groups.push(grp);
      }
      grp.items.push(sp);
    }
    return groups;
  }, [visibleSpaces]);

  return (
    <ScopeProvider>
      <header className="top-header">
        <div className="top-header-left">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={t('nav.openMenu')}
            title={t('nav.openMenu')}
          >
            <Menu size={21} />
          </button>
          {header.canBack && (
            <button
              type="button"
              className="icon-btn"
              onClick={header.onBack}
              aria-label={t('common.back')}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <h1 className="top-header-title">{header.title}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
            title={t('common.language')}
            aria-label={t('common.language')}
            style={{
              border: '1px solid var(--ts-border)',
              backgroundColor: 'var(--ts-surface-muted)',
              color: 'var(--ts-text)',
              borderRadius: 6,
              padding: '3px 7px',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {lang.toUpperCase()}
          </button>
          {!isEmployee && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setHeaderNotifications((v) => !v)}
              aria-label={t('nav.tabs.alertes')}
              title={t('nav.notificationsHeader')}
              style={{
                color: headerNotifications ? 'var(--ts-primary)' : undefined,
                backgroundColor: headerNotifications ? 'var(--ts-accent-surface)' : undefined,
                borderRadius: 8,
              }}
            >
              <Bell size={19} />
            </button>
          )}
          <button
            type="button"
            className="space-pill"
            style={{ border: 'none', cursor: 'pointer' }}
            onClick={() => setMenuOpen(true)}
          >
            {currentSpace?.shortTitle || t('nav.menuLabel')}
          </button>
        </div>
      </header>

      <main className={`screen-content ${showBottomTabs && !(headerNotifications && !isEmployee) ? '' : 'no-bottom-tabs'}`}>
        {renderScreen()}
      </main>

      {showBottomTabs && !(headerNotifications && !isEmployee) && (
        <nav className="bottom-tabs" aria-label="Sous-navigation de la section">
          {visibleTabs.map((t) => {
            const isActive = t.key === currentTabKey;
            const IconComponent = t.Icon;
            return (
              <button
                key={t.key}
                type="button"
                className={`tab-btn ${isActive ? 'active' : ''}`}
                onClick={() => {
                  if (t.key === currentTabKey && currentSpaceKey === 'organisation') {
                    setEntreprisesStack([{ screen: 'EntreprisesList', params: {} }]);
                  }
                  if (t.key === currentTabKey && currentSpaceKey === 'mod_biometrie') {
                    setBioStack([{ screen: 'PointeusesList', params: {} }]);
                  }
                  setTabBySpace((prev) => ({ ...prev, [currentSpaceKey]: t.key }));
                }}
              >
                <IconComponent size={20} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {menuOpen && (
        <div
          className="menu-dropdown-backdrop"
          onClick={() => setMenuOpen(false)}
          role="presentation"
        >
          <div className="menu-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ts-text)' }}>
                  {t('nav.drawerTitle')}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ts-text-muted)' }}>
                  {user?.email} • {ROLE_LABELS[user?.role] || user?.role}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMenuOpen(false)}
                aria-label={t('nav.closeMenu')}
              >
                <X size={20} />
              </button>
            </div>

            {groupedSpaces.map((grp) => (
              <div key={grp.title}>
                <div className="menu-group-title">{grp.title}</div>
                {grp.items.map((sp) => {
                  const SpIcon = sp.Icon;
                  const active = sp.key === currentSpaceKey;
                  return (
                    <button
                      key={sp.key}
                      type="button"
                      className={`menu-space-item ${active ? 'active' : ''}`}
                      onClick={() => navigateSpace(sp.key)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
                        <SpIcon size={18} />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>{sp.title}</div>
                          <div style={{ fontSize: 11, color: 'var(--ts-text-muted)', marginTop: 1 }}>
                            {sp.subtitle}
                          </div>
                        </div>
                      </div>
                      <ChevronRight size={16} color="var(--ts-text-muted)" />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      <LiveActivityMonitor />
      <NotificationBannerHost showBottomTabs={showBottomTabs && !(headerNotifications && !isEmployee)} />
    </ScopeProvider>
  );
}
