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
  Bell,
  SlidersHorizontal,
  UserCircle2,
  Radio,
  IdCard,
};

export default function AppNavigator() {
  const ctx = useAuth();
  const { user } = ctx;
  const canUsePhoneQrClockIn = isMobilePhoneDevice();

  const spaces = useMemo(() => {
    const modRuleByCode = {
      biometrie: ACCESS.moduleBiometrie,
      qrcode: ACCESS.moduleQrcode,
      rfid: ACCESS.moduleRfid,
    };

    const moduleSpaces = MODULE_REGISTRY.map((mod) => ({
      key: `mod_${mod.code}`,
      group: 'Modules de pointage',
      title: mod.label,
      shortTitle: mod.shortLabel,
      subtitle: mod.description,
      Icon: mod.code === 'qrcode' ? QrCode : mod.code === 'rfid' ? CreditCard : Cpu,
      rule: modRuleByCode[mod.code],
      tabs: mod.tabs.map((t) => {
        if (mod.code === 'biometrie' && t.key === 'enrolements') {
          return {
            ...t,
            Icon: ICON_MAP[t.icon] || Fingerprint,
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          };
        }
        if (mod.code === 'biometrie' && t.key === 'pointeuses') {
          return { ...t, Icon: ICON_MAP[t.icon] || Cpu, rule: ACCESS.pointeuses };
        }
        if (mod.code === 'qrcode' && (t.key === 'sites_qr' || t.key === 'enrolement_mobile')) {
          return {
            ...t,
            Icon: ICON_MAP[t.icon] || (t.key === 'sites_qr' ? QrCode : Smartphone),
            rule: { roles: [ROLES.SUPERADMIN, ROLES.ADMIN, ROLES.RH, ROLES.TECHNICIEN] },
          };
        }
        if (mod.code === 'rfid' && t.key === 'lecteurs') {
          return { ...t, Icon: ICON_MAP[t.icon] || Radio, rule: ACCESS.pointeuses };
        }
        if (mod.code === 'rfid' && t.key === 'badges') {
          return {
            ...t,
            Icon: ICON_MAP[t.icon] || IdCard,
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          };
        }
        if (t.key === 'pointages') {
          return { ...t, Icon: ICON_MAP[t.icon] || Clock, rule: ACCESS.pointages };
        }
        return { ...t, Icon: ICON_MAP[t.icon] || Smartphone, rule: null };
      }),
    }));

    return [
      {
        key: 'accueil',
        group: 'Tableau de bord',
        title: 'Accueil',
        shortTitle: 'Accueil',
        subtitle: 'Vue consolidée et raccourcis',
        Icon: Home,
        rule: null,
        tabs: [],
      },
      {
        key: 'organisation',
        group: 'Organisation (Cœur RH)',
        title: 'Organisation',
        shortTitle: 'Organisation',
        subtitle: 'Entreprises, sites GPS, départements, employés & horaires',
        Icon: Building2,
        rule: ACCESS.sectionOrganisation,
        tabs: [
          { key: 'entreprises', label: 'Entreprises', Icon: Building2, rule: ACCESS.entreprises },
          { key: 'sites', label: 'Sites & Dépts', Icon: MapPin, rule: ACCESS.sitesDepts },
          {
            key: 'employes',
            label: 'Employés',
            Icon: Users,
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          },
          {
            key: 'horaires',
            label: 'Horaires',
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
        group: 'Suivi RH',
        title: 'Présences & Rapports',
        shortTitle: 'Présences',
        subtitle: 'Feuille consolidée (toutes méthodes) et exports PDF/CSV',
        Icon: FileBarChart2,
        rule: ACCESS.sectionPresences,
        tabs: [
          { key: 'presences', label: 'Présences jour', Icon: FileBarChart2, rule: ACCESS.sectionPresences },
          { key: 'historique', label: 'Historique', Icon: Clock, rule: ACCESS.pointages },
        ],
      },
      {
        key: 'admin',
        group: 'Administration',
        title: 'Administration',
        shortTitle: 'Admin',
        subtitle: 'Provisionnement matériel, licences, droits & alertes',
        Icon: SlidersHorizontal,
        rule: ACCESS.sectionAdmin,
        tabs: [
          { key: 'equipements', label: 'Équipements', Icon: Blocks, rule: ACCESS.equipements },
          { key: 'utilisateurs', label: 'Utilisateurs', Icon: ShieldCheck, rule: ACCESS.menuUtilisateurs },
          { key: 'modules', label: 'Modules', Icon: SlidersHorizontal, rule: ACCESS.menuModules },
          { key: 'alertes', label: 'Alertes', Icon: Bell, rule: null },
        ],
      },
      {
        key: 'compte',
        group: 'Compte',
        title: 'Mon compte',
        shortTitle: 'Compte',
        subtitle: 'Profil, sécurité & déconnexion',
        Icon: UserCircle2,
        rule: null,
        tabs: [],
      },
    ];
  }, []);

  const isEmployee = user?.role === ROLES.EMPLOYE;
  const hasExplicitQr = isAllowed(ACCESS.moduleQrcode, ctx);
  const canEmployeeUseQr = canUsePhoneQrClockIn && isEmployee && hasExplicitQr;
  const allowEmployeeQrFallback =
    canUsePhoneQrClockIn && isEmployee && (hasExplicitQr || (ctx.modules || []).length === 0);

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
                title: 'Pointer (QR Code)',
                shortTitle: 'Pointer',
                subtitle: 'Scanner le QR Code du site et enregistrer votre présence',
              }
            : {}),
          visibleTabs: (s.tabs || []).filter((t) => {
            if (!canUsePhoneQrClockIn && s.key === 'mod_qrcode' && t.key === 'pointer') {
              return false;
            }
            return isEmployee
              ? (s.key !== 'presences' || ['presences', 'historique'].includes(t.key)) &&
                  isAllowed(t.rule, ctx)
              : isAllowed(t.rule, ctx);
          }),
        })),
    [spaces, ctx, isEmployee, allowEmployeeQrFallback, canUsePhoneQrClockIn]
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
        title: 'Notifications & Alertes',
        canBack: true,
        onBack: () => setHeaderNotifications(false),
      };
    }
    if (currentSpaceKey === 'organisation' && currentTabKey === 'entreprises') {
      if (currentEntrepriseEntry.screen === 'EntrepriseDetail') {
        return { title: 'Fiche entreprise', canBack: true, onBack: entreprisesNav.goBack };
      }
      if (currentEntrepriseEntry.screen === 'InstallationAssistant') {
        return { title: "Assistant d'installation", canBack: true, onBack: entreprisesNav.goBack };
      }
    }
    if (currentSpaceKey === 'mod_biometrie' && currentTabKey === 'pointeuses') {
      if (currentBioEntry.screen === 'InstallationAssistant') {
        return { title: "Assistant d'installation", canBack: true, onBack: bioNav.goBack };
      }
    }
    if (currentSpaceKey === 'compte' && compteNotifications) {
      return {
        title: 'Notifications & Alertes',
        canBack: true,
        onBack: () => setCompteNotifications(false),
      };
    }
    const activeTabObj = visibleTabs.find((t) => t.key === currentTabKey);
    return {
      title: activeTabObj?.label || currentSpace?.title || 'Accueil',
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
      if (currentTabKey === 'pointeuses') {
        if (currentBioEntry.screen === 'InstallationAssistant') {
          return (
            <InstallationAssistantScreen
              route={{ params: currentBioEntry.params }}
              navigation={bioNav}
            />
          );
        }
        return <PointeusesScreen navigation={bioNav} moduleFilter="biometrie" />;
      }
      if (currentTabKey === 'enrolements') return <EmployesScreen key="biometrie_enroll" sectionMode="biometrie_enroll" />;
      if (currentTabKey === 'pointages') return <PointagesScreen defaultMethode="biometrie" />;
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
            aria-label="Menu principal"
            title="Ouvrir le menu"
          >
            <Menu size={21} />
          </button>
          {header.canBack && (
            <button
              type="button"
              className="icon-btn"
              onClick={header.onBack}
              aria-label="Retour"
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <h1 className="top-header-title">{header.title}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <PWAInstallButton variant="compact" />
          {!isEmployee && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setHeaderNotifications((v) => !v)}
              aria-label="Notifications"
              title="Notifications & Alertes"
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
            {currentSpace?.shortTitle || 'Menu'}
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
                  Navigation TalentSphere
                </div>
                <div style={{ fontSize: 12, color: 'var(--ts-text-muted)' }}>
                  {user?.email} • {ROLE_LABELS[user?.role] || user?.role}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMenuOpen(false)}
                aria-label="Fermer le menu"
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
