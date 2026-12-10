import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { pointeusesApi } from '../features/pointeuses/api';
import { useScope, useResolvedEntId } from '../context/ScopeContext';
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
  const effectiveEntId = useResolvedEntId(entreprises, { allowAll: allowAllEnts });

  const sitesQuery = useQuery({
    queryKey: ['scope-sites', effectiveEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(effectiveEntId),
    enabled: Boolean(showSite && effectiveEntId),
  });

  const sites = sitesQuery.data || [];
  const validSiteId =
    selectedSiteId && sites.some((s) => String(s.id) === String(selectedSiteId))
      ? selectedSiteId
      : '';

  const deptsQuery = useQuery({
    queryKey: ['scope-depts', validSiteId],
    queryFn: () => pointeusesApi.departementsForSite(validSiteId),
    enabled: Boolean(showSite && showDept && validSiteId),
  });

  const depts = deptsQuery.data || [];

  return (
    <View style={[s.wrap, style]}>
      {entreprises.length > 0 && (
        <SearchableEnterpriseSelect
          entreprises={entreprises}
          value={effectiveEntId}
          onChange={selectEntreprise}
          allowAll={allowAllEnts}
        />
      )}

      {showSite && Boolean(effectiveEntId) && sites.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.row}
          contentContainerStyle={s.rowContent}
        >
          <TouchableOpacity
            style={[s.chip, !validSiteId && { backgroundColor: accentColor, borderColor: accentColor }]}
            onPress={() => selectSite('')}
          >
            <Text style={[s.chipText, !validSiteId && s.chipTextActive]}>Tous les sites</Text>
          </TouchableOpacity>
          {sites.map((site) => {
            const active = String(validSiteId) === String(site.id);
            return (
              <TouchableOpacity
                key={site.id}
                style={[s.chip, active && { backgroundColor: accentColor, borderColor: accentColor }]}
                onPress={() => selectSite(String(site.id))}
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
