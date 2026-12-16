import React, { useState, useMemo, useEffect } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  StyleSheet,
  Platform,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { ACCESS, isAllowed } from '../config/access';
import { PERMISSIONS, NIVEAU } from '../config/permissions';
import { ROLES, ROLE_LABELS } from '../config/roles';
import { MODULE_REGISTRY } from '../modules/registry';
import { ScopeProvider } from '../context/ScopeContext';
import { NotificationProvider } from '../context/NotificationContext';
import NotificationBannerHost from '../components/NotificationBannerHost';
import LiveActivityMonitor from '../components/LiveActivityMonitor';
import ErrorBoundary from '../components/ErrorBoundary';
import { notify, wasCustomNotifyJustHandled } from '../utils/notifyBus';
import { reopenRoleGuide } from '../utils/onboardingStorage';
import { colors } from '../theme/colors';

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
import { useThemeStyles } from '../theme/useThemeStyles';
import { useI18n } from '../context/I18nContext';

function MutationErrorBridge() {
  const qc = useQueryClient();
  useEffect(() => {
    const cache = qc.getMutationCache();
    if (!cache || typeof cache.subscribe !== 'function') return undefined;
    const seenErrors = new WeakSet();
    return cache.subscribe((event) => {
      const mut = event?.mutation;
      const err = mut?.state?.error;
      if (event?.type === 'updated' && mut?.state?.status === 'error' && err && !seenErrors.has(mut)) {
        seenErrors.add(mut);
        setTimeout(() => {
          if (wasCustomNotifyJustHandled(900)) return;
          notify({
            nature: 'erreur',
            tone: 'error',
            title: 'Échec de l’opération',
            message: err?.message || 'Une erreur est survenue.',
            markHandled: false,
          });
        }, 60);
      }
    });
  }, [qc]);
  return null;
}

export default function AppNavigator() {
  const s = useThemeStyles(makeSForTheme);
  const { lang, setLang, t } = useI18n();

  const ctx = useAuth();
  const { user } = ctx;
  const qc = useQueryClient();
  const prevUserIdRef = React.useRef(user?.id ?? null);
  useEffect(() => {
    const nextId = user?.id ?? null;
    if (prevUserIdRef.current !== nextId) {
      prevUserIdRef.current = nextId;
      qc.clear();
    }
  }, [user?.id, qc]);
  const { height: windowHeight } = useWindowDimensions();
  const androidTopInset = Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 24) : 0;
  const androidBottomInset = Platform.OS === 'android' ? 14 : 0;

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
      icon:
        mod.code === 'qrcode'
          ? 'qr-code-outline'
          : mod.code === 'rfid'
            ? 'card-outline'
            : 'hardware-chip-outline',
      rule: modRuleByCode[mod.code],
      tabs: mod.tabs.map((tab) => {
        const translatedTab = { ...tab, label: t(`nav.tabs.${tab.key}`, tab.label) };
        if (mod.code === 'biometrie' && tab.key === 'enrolements') {
          return {
            ...translatedTab,
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          };
        }
        if (mod.code === 'biometrie' && tab.key === 'pointeuses') {
          return { ...translatedTab, rule: ACCESS.pointeuses };
        }
        if (mod.code === 'qrcode' && (tab.key === 'sites_qr' || tab.key === 'enrolement_mobile')) {
          return {
            ...translatedTab,
            rule: { roles: [ROLES.SUPERADMIN, ROLES.ADMIN, ROLES.RH, ROLES.TECHNICIEN] },
          };
        }
        if (mod.code === 'rfid' && tab.key === 'lecteurs') {
          return { ...translatedTab, rule: ACCESS.pointeuses };
        }
        if (mod.code === 'rfid' && tab.key === 'badges') {
          return {
            ...translatedTab,
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          };
        }
        if (tab.key === 'pointages') {
          return { ...translatedTab, rule: ACCESS.pointages };
        }
        return { ...translatedTab, rule: null };
      }),
    }));

    return [
      {
        key: 'accueil',
        group: t('nav.groups.dashboard'),
        title: t('nav.spaces.accueil.title'),
        shortTitle: t('nav.spaces.accueil.shortTitle'),
        subtitle: t('nav.spaces.accueil.subtitle'),
        icon: 'home-outline',
        rule: null,
        tabs: [],
      },
      {
        key: 'organisation',
        group: t('nav.groups.organisation'),
        title: t('nav.spaces.organisation.title'),
        shortTitle: t('nav.spaces.organisation.shortTitle'),
        subtitle: t('nav.spaces.organisation.subtitle'),
        icon: 'business-outline',
        rule: ACCESS.sectionOrganisation,
        tabs: [
          { key: 'entreprises', label: t('nav.tabs.entreprises'), icon: 'business-outline', rule: ACCESS.entreprises },
          { key: 'sites', label: t('nav.tabs.sites'), icon: 'location-outline', rule: ACCESS.sitesDepts },
          {
            key: 'employes',
            label: t('nav.tabs.employes'),
            icon: 'people-outline',
            rule: { permission: PERMISSIONS.GERER_EMPLOYES, niveau: NIVEAU.LECTURE },
          },
          {
            key: 'horaires',
            label: t('nav.tabs.horaires'),
            icon: 'calendar-outline',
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
        icon: 'bar-chart-outline',
        rule: ACCESS.sectionPresences,
        tabs: [
          { key: 'presences', label: t('nav.tabs.presences'), icon: 'bar-chart-outline', rule: ACCESS.sectionPresences },
          { key: 'historique', label: t('nav.tabs.historique'), icon: 'time-outline', rule: ACCESS.pointages },
        ],
      },
      {
        key: 'admin',
        group: t('nav.groups.admin'),
        title: t('nav.spaces.admin.title'),
        shortTitle: t('nav.spaces.admin.shortTitle'),
        subtitle: t('nav.spaces.admin.subtitle'),
        icon: 'options-outline',
        rule: ACCESS.sectionAdmin,
        tabs: [
          { key: 'equipements', label: t('nav.tabs.equipements'), icon: 'cube-outline', rule: ACCESS.equipements },
          { key: 'utilisateurs', label: t('nav.tabs.utilisateurs'), icon: 'shield-checkmark-outline', rule: ACCESS.menuUtilisateurs },
          { key: 'modules', label: t('nav.tabs.modules'), icon: 'layers-outline', rule: ACCESS.menuModules },
          { key: 'alertes', label: t('nav.tabs.alertes'), icon: 'notifications-outline', rule: null },
        ],
      },
      {
        key: 'compte',
        group: t('nav.groups.account'),
        title: t('nav.spaces.compte.title'),
        shortTitle: t('nav.spaces.compte.shortTitle'),
        subtitle: t('nav.spaces.compte.subtitle'),
        icon: 'person-circle-outline',
        rule: null,
        tabs: [],
      },
    ];
  }, [t]);

  const isEmployee = user?.role === ROLES.EMPLOYE;
  const hasExplicitQr = isAllowed(ACCESS.moduleQrcode, ctx);
  const canEmployeeUseQr = isEmployee && hasExplicitQr;
  const allowEmployeeQrFallback = canEmployeeUseQr;

  const visibleSpaces = useMemo(
    () =>
      spaces
        .filter((sp) =>
          isEmployee
            ? ['accueil', 'presences', 'compte'].includes(sp.key) ||
              (sp.key === 'mod_qrcode' && allowEmployeeQrFallback)
            : isAllowed(sp.rule, ctx)
        )
        .map((sp) => ({
          ...sp,
          ...(isEmployee && sp.key === 'mod_qrcode'
            ? {
                title: t('nav.spaces.mod_qrcode_emp.title'),
                shortTitle: t('nav.spaces.mod_qrcode_emp.shortTitle'),
                subtitle: t('nav.spaces.mod_qrcode_emp.subtitle'),
              }
            : {}),
          visibleTabs: (sp.tabs || []).filter((tab) =>
            isEmployee
              ? (sp.key !== 'presences' || ['presences', 'historique'].includes(tab.key)) &&
                isAllowed(tab.rule, ctx)
              : isAllowed(tab.rule, ctx)
          ),
        })),
    [spaces, ctx, isEmployee, allowEmployeeQrFallback, t]
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSpaceKey, setActiveSpaceKey] = useState(() =>
    canEmployeeUseQr ? 'mod_qrcode' : 'accueil'
  );
  const [tabBySpace, setTabBySpace] = useState(() =>
    canEmployeeUseQr ? { mod_qrcode: 'pointer' } : {}
  );
  const [entreprisesStack, setEntreprisesStack] = useState([{ screen: 'EntreprisesList', params: {} }]);
  const [bioStack, setBioStack] = useState([{ screen: 'PointeusesList', params: {} }]);
  const [compteNotifications, setCompteNotifications] = useState(false);
  const [headerNotifications, setHeaderNotifications] = useState(false);
  const [guideVersion, setGuideVersion] = useState(0);
  const lastEmployeeLandingRef = React.useRef(null);

  useEffect(() => {
    const landingSig = `${user?.id || ''}:${canEmployeeUseQr}`;
    if (lastEmployeeLandingRef.current === landingSig) return;
    lastEmployeeLandingRef.current = landingSig;
    if (isEmployee) {
      setHeaderNotifications(false);
      setCompteNotifications(false);
      if (canEmployeeUseQr) {
        setActiveSpaceKey('mod_qrcode');
        setTabBySpace((prev) => ({ ...prev, mod_qrcode: 'pointer' }));
      } else {
        setActiveSpaceKey('accueil');
      }
    }
  }, [user?.id, isEmployee, canEmployeeUseQr]);

  const currentSpace =
    visibleSpaces.find((sp) => sp.key === activeSpaceKey) || visibleSpaces[0];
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
    if (headerNotifications && user?.role !== ROLES.EMPLOYE) {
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
    if (currentSpaceKey === 'compte' && compteNotifications && user?.role !== ROLES.EMPLOYE) {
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
    if (headerNotifications && user?.role !== ROLES.EMPLOYE) {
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
          activeTab={currentTabKey || 'pointer'}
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
      if (compteNotifications && user?.role !== ROLES.EMPLOYE) return <NotificationsScreen />;
      return (
        <MoreScreen
          onOpenNotifications={() => setCompteNotifications(true)}
          onReopenGuide={async () => {
            await reopenRoleGuide(user?.id);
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
    <ErrorBoundary>
    <NotificationProvider>
    <ScopeProvider>
      <SafeAreaView style={s.safe}>
        <View style={[s.header, { paddingTop: androidTopInset, minHeight: 54 + androidTopInset }]}>
          <View style={s.headerLeft}>
            <TouchableOpacity onPress={() => setMenuOpen(true)} style={s.iconBtn}>
              <Ionicons name="menu" size={24} color={colors.primary} />
            </TouchableOpacity>
            {header.canBack && (
              <TouchableOpacity onPress={header.onBack} style={s.iconBtn}>
                <Ionicons name="arrow-back" size={22} color={colors.primary} />
              </TouchableOpacity>
            )}
            <Text style={s.headerTitle} numberOfLines={1} ellipsizeMode="tail">
              {header.title}
            </Text>
          </View>
          <View style={s.headerRight}>
            <TouchableOpacity
              onPress={() => setLang(lang === 'fr' ? 'en' : 'fr')}
              style={s.langBtn}
            >
              <Text style={s.langBtnText}>{lang.toUpperCase()}</Text>
            </TouchableOpacity>
            {user?.role !== ROLES.EMPLOYE && (
              <TouchableOpacity
                onPress={() => setHeaderNotifications((v) => !v)}
                style={[s.iconBtn, headerNotifications && { backgroundColor: colors.accentSurface, borderRadius: 8 }]}
              >
                <Ionicons
                  name={headerNotifications ? 'notifications' : 'notifications-outline'}
                  size={21}
                  color={colors.primary}
                />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={s.spacePill} onPress={() => setMenuOpen(true)}>
              <Text style={s.spacePillText} numberOfLines={1} ellipsizeMode="tail">
                {currentSpace?.shortTitle || t('nav.menuLabel')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View
          style={[
            s.body,
            (!showBottomTabs || (headerNotifications && user?.role !== ROLES.EMPLOYE)) && androidBottomInset > 0
              ? { paddingBottom: androidBottomInset }
              : null,
          ]}
        >
          {renderScreen()}
        </View>

        {showBottomTabs && !(headerNotifications && user?.role !== ROLES.EMPLOYE) && (
        <View
          style={[
            s.bottomBar,
            {
              paddingBottom: Platform.OS === 'android' ? androidBottomInset : 4,
              minHeight: 58 + androidBottomInset,
            },
          ]}
        >
          {visibleTabs.map((t) => {
            const active = t.key === currentTabKey;
            return (
              <TouchableOpacity
                key={t.key}
                style={s.tabBtn}
                onPress={() => {
                  if (t.key === currentTabKey && currentSpaceKey === 'organisation') {
                    setEntreprisesStack([{ screen: 'EntreprisesList', params: {} }]);
                  }
                  if (t.key === currentTabKey && currentSpaceKey === 'mod_biometrie') {
                    setBioStack([{ screen: 'PointeusesList', params: {} }]);
                  }
                  setTabBySpace((prev) => ({ ...prev, [currentSpaceKey]: t.key }));
                }}
              >
                <Ionicons
                  name={t.icon}
                  size={20}
                  color={active ? colors.primary : colors.textMuted}
                />
                <Text style={[s.tabText, active && s.tabTextActive]} numberOfLines={1}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <Modal
        visible={menuOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setMenuOpen(false)}
      >
        <TouchableOpacity
          style={s.menuBackdrop}
          activeOpacity={1}
          onPress={() => setMenuOpen(false)}
        >
          <View
            style={[
              s.menuPanel,
              {
                paddingTop: androidTopInset ? androidTopInset + 12 : 36,
                maxHeight: Math.round(windowHeight * 0.86),
              },
            ]}
            onStartShouldSetResponder={() => true}
          >
            <View style={s.menuHeader}>
              <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                <Text style={s.menuTitle} numberOfLines={1}>{t('nav.drawerTitle')}</Text>
                <Text style={s.menuSub} numberOfLines={1} ellipsizeMode="tail">
                  {user?.email} • {ROLE_LABELS[user?.role] || user?.role}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setMenuOpen(false)} style={s.iconBtn}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ maxHeight: Math.max(260, Math.round(windowHeight * 0.65)) }}
              contentContainerStyle={{ paddingBottom: 12 }}
              showsVerticalScrollIndicator
            >
              {groupedSpaces.map((grp) => (
                <View key={grp.title}>
                  <Text style={s.groupTitle}>{grp.title}</Text>
                  {grp.items.map((sp) => {
                    const active = sp.key === currentSpaceKey;
                    return (
                      <TouchableOpacity
                        key={sp.key}
                        style={[s.menuItem, active && s.menuItemActive]}
                        onPress={() => navigateSpace(sp.key)}
                      >
                        <Ionicons
                          name={sp.icon}
                          size={20}
                          color={active ? colors.primary : colors.text}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[s.menuItemTitle, active && { color: colors.primary }]} numberOfLines={1}>
                            {sp.title}
                          </Text>
                          <Text style={s.menuItemSub} numberOfLines={2}>
                            {sp.subtitle}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
      </SafeAreaView>
      <MutationErrorBridge />
      <LiveActivityMonitor />
      <NotificationBannerHost
        showBottomTabs={showBottomTabs && !(headerNotifications && user?.role !== ROLES.EMPLOYE)}
        androidBottomInset={androidBottomInset}
      />
    </ScopeProvider>
    </NotificationProvider>
    </ErrorBoundary>
  );
}

const makeSForTheme = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    minHeight: 54,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingBottom: 6,
    gap: 6,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  iconBtn: { padding: 6 },
  langBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  langBtnText: { fontSize: 11, fontWeight: '700', color: colors.text },
  headerTitle: { fontSize: 16, fontWeight: '700', color: colors.text, flex: 1, minWidth: 0 },
  spacePill: {
    backgroundColor: colors.accentSurface,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: 108,
  },
  spacePillText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  body: { flex: 1, minWidth: 0 },
  bottomBar: {
    minHeight: 58,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  tabBtn: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingVertical: 4, paddingHorizontal: 2 },
  tabText: { fontSize: 10.5, color: colors.textMuted, marginTop: 2, fontWeight: '500', textAlign: 'center' },
  tabTextActive: { color: colors.primary, fontWeight: '700' },
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-start' },
  menuPanel: {
    backgroundColor: colors.card,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    padding: 16,
    paddingTop: 36,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  menuTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  menuSub: { fontSize: 12, color: colors.textMuted },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    marginTop: 12,
    marginBottom: 6,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceMuted,
    padding: 10,
    borderRadius: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  menuItemActive: { backgroundColor: colors.accentSurface, borderColor: colors.primary },
  menuItemTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  menuItemSub: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
});
