import React, { useEffect, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { pointeusesApi } from '../features/pointeuses/api';
import { useScope, useResolvedEntId } from '../context/ScopeContext';
import { useScope as useAuthScope } from '../hooks/useScope';
import SearchableEnterpriseSelect from './ui/SearchableEnterpriseSelect';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { useThemeStyles } from '../theme/useThemeStyles';

export default function ModuleScopeBar({
  entreprises = [],
  allowAllEnts = false,
  showSite = true,
  showDept = true,
  accentColor = colors.primary,
  style,
}) {
  s = useThemeStyles(makeSForTheme);

  const { selectedSiteId, selectedDeptId, selectEntreprise, selectSite, selectDept } = useScope();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const effectiveEntId = useResolvedEntId(entreprises, { allowAll: allowAllEnts });

  const sitesQuery = useQuery({
    queryKey: ['scope-sites', effectiveEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(effectiveEntId),
    enabled: Boolean(showSite && effectiveEntId),
  });

  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );

  const sites = useMemo(() => {
    const raw = sitesQuery.data || [];
    if (!allowedSiteSet) return raw;
    return raw.filter((site) => allowedSiteSet.has(String(site.id)));
  }, [sitesQuery.data, allowedSiteSet]);

  useEffect(() => {
    if (!showSite || !isRestrictedToSites || !sitesQuery.data) return;
    if (sites.length === 1) {
      const onlyId = String(sites[0].id);
      if (String(selectedSiteId) !== onlyId) {
        selectSite(onlyId);
      }
    } else if (
      sites.length > 0 &&
      selectedSiteId &&
      !sites.some((site) => String(site.id) === String(selectedSiteId))
    ) {
      selectSite('');
    }
  }, [showSite, isRestrictedToSites, sitesQuery.data, sites, selectedSiteId, selectSite]);

  const validSiteId =
    selectedSiteId && sites.some((site) => String(site.id) === String(selectedSiteId))
      ? selectedSiteId
      : isRestrictedToSites && sites.length === 1
        ? String(sites[0].id)
        : '';

  const deptsQuery = useQuery({
    queryKey: ['scope-depts', validSiteId],
    queryFn: () => pointeusesApi.departementsForSite(validSiteId),
    enabled: Boolean(showSite && showDept && validSiteId),
  });

  const depts = deptsQuery.data || [];
  const lockedSingleSite = isRestrictedToSites && sites.length <= 1;

  return (
    <View style={[s.wrap, style]}>
      {entreprises.length > 0 && (
        <SearchableEnterpriseSelect
          entreprises={entreprises}
          value={effectiveEntId}
          onChange={selectEntreprise}
          allowAll={allowAllEnts && !isRestrictedToSites}
        />
      )}

      {showSite && Boolean(effectiveEntId) && sites.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.row}
          contentContainerStyle={s.rowContent}
        >
          {!lockedSingleSite && (
            <TouchableOpacity
              style={[s.chip, !validSiteId && { backgroundColor: accentColor, borderColor: accentColor }]}
              onPress={() => selectSite('')}
            >
              <Text style={[s.chipText, !validSiteId && s.chipTextActive]}>
                {isRestrictedToSites ? 'Mes sites' : 'Tous les sites'}
              </Text>
            </TouchableOpacity>
          )}
          {sites.map((site) => {
            const active = String(validSiteId) === String(site.id);
            return (
              <TouchableOpacity
                key={site.id}
                style={[s.chip, active && { backgroundColor: accentColor, borderColor: accentColor }]}
                onPress={() => {
                  if (!lockedSingleSite) selectSite(String(site.id));
                }}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{site.nom}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {showSite && showDept && Boolean(validSiteId) && depts.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.row}
          contentContainerStyle={s.rowContent}
        >
          <TouchableOpacity
            style={[s.chip, !selectedDeptId && { backgroundColor: accentColor, borderColor: accentColor }]}
            onPress={() => selectDept('')}
          >
            <Text style={[s.chipText, !selectedDeptId && s.chipTextActive]}>Tous dépts</Text>
          </TouchableOpacity>
          {depts.map((dept) => {
            const active = String(selectedDeptId) === String(dept.id);
            return (
              <TouchableOpacity
                key={dept.id}
                style={[s.chip, active && { backgroundColor: accentColor, borderColor: accentColor }]}
                onPress={() => selectDept(String(dept.id))}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{dept.nom}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  wrap: { gap: 8, marginBottom: 10 },
  row: { flexGrow: 0 },
  rowContent: { alignItems: 'center', paddingRight: 8 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginRight: 6,
  },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#fff' },
});
let s = makeSForTheme();
