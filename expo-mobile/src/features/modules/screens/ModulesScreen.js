import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  Switch,
  StyleSheet,
  Alert,
  RefreshControl,
  TextInput,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { useEntrepriseModules, useToggleModule } from '../hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { MODULE_REGISTRY, normalizeModuleCode } from '../../../modules/registry';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify } from '../../../utils/notifyBus';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

function mapDeviceTypeToModule(typeAppareil) {
  if (typeAppareil === 'qrcode' || typeAppareil === 'qrcode_site') return 'qrcode';
  if (typeAppareil === 'rfid') return 'rfid';
  return 'biometrie';
}

function EntrepriseModules({ entreprise, deviceCountsByMod }) {
  const s = useThemeStyles(makeSForTheme);
  const { data: catalogue = [], isLoading, error } = useEntrepriseModules(entreprise.id);
  const toggle = useToggleModule(entreprise.id);

  const performToggle = (m, enable) => {
    toggle.mutate(
      { code: m.code, enable },
      {
        onSuccess: () =>
          notify({
            nature: 'module',
            tone: 'success',
            title: enable ? 'Module activé' : 'Module désactivé',
            message: `${m.nom} • ${entreprise.nom}`,
          }),
        onError: (e) =>
          notify({
            nature: 'module',
            tone: 'error',
            title: 'Échec modification module',
            message: e.message,
          }),
      }
    );
  };

  const handleToggle = (m, enable) => {
    const modKey = normalizeModuleCode(m.code) || m.code;
    const attached = deviceCountsByMod[modKey] || 0;
    if (!enable && attached > 0) {
      Alert.alert(
        'Équipements rattachés',
        `${attached} équipement(s) sont encore rattachés à ${m.nom} pour ${entreprise.nom}. Désactiver quand même ?`,
        [
          { text: 'Annuler', style: 'cancel' },
          { text: 'Désactiver', style: 'destructive', onPress: () => performToggle(m, false) },
        ]
      );
      return;
    }
    performToggle(m, enable);
  };

  const totalDevices = Object.values(deviceCountsByMod).reduce((acc, n) => acc + n, 0);

  return (
    <Card>
      <View style={s.entHeader}>
        <Text style={[s.entTitle, { flex: 1, marginBottom: 0 }]}>{entreprise.nom}</Text>
        {totalDevices > 0 && <Badge label={`${totalDevices} équip.`} tone="neutral" />}
      </View>

      {isLoading ? (
        <Text style={s.muted}>Chargement...</Text>
      ) : error ? (
        <Text style={s.errorText}>{error.message || 'Impossible de charger les modules'}</Text>
      ) : catalogue.length === 0 ? (
        <Text style={s.muted}>Aucun module configuré</Text>
      ) : (
        catalogue.map((m) => {
          const modKey = normalizeModuleCode(m.code) || m.code;
          const attached = deviceCountsByMod[modKey] || 0;
          return (
            <View key={m.code} style={s.modRow}>
              <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
                <Text style={s.modTitle}>
                  {m.nom}
                  {attached > 0 ? ` (${attached})` : ''}
                </Text>
                {!!m.description && <Text style={s.modDesc}>{m.description}</Text>}
              </View>
              <Switch
                value={Boolean(m.active)}
                disabled={toggle.isPending}
                onValueChange={(enable) => handleToggle(m, enable)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.card}
              />
            </View>
          );
        })
      )}
    </Card>
  );
}

export default function ModulesScreen() {
  const s = useThemeStyles(makeSForTheme);

  const { data = [], isLoading, error, refetch, isRefetching } = useEntreprisesWithModules();
  const [search, setSearch] = useState('');
  const [modFilter, setModFilter] = useState('tous');

  const pointeusesQuery = useQuery({
    queryKey: ['modules-all-pointeuses'],
    queryFn: async () => {
      try {
        return await pointeusesApi.list();
      } catch {
        return [];
      }
    },
  });

  const deviceCountsByEnt = useMemo(() => {
    const map = {};
    for (const p of pointeusesQuery.data || []) {
      const entId = String(p.entreprise_id || '');
      if (!entId) continue;
      if (!map[entId]) map[entId] = {};
      const code = mapDeviceTypeToModule(p.device_type || p.type_appareil);
      map[entId][code] = (map[entId][code] || 0) + 1;
    }
    return map;
  }, [pointeusesQuery.data]);

  const moduleStats = useMemo(() => {
    const counts = {};
    for (const m of MODULE_REGISTRY) counts[m.code] = 0;
    for (const ent of data) {
      const activeList = Array.isArray(ent.modules_actifs) ? ent.modules_actifs : [];
      for (const code of activeList) {
        counts[code] = (counts[code] || 0) + 1;
      }
    }
    return counts;
  }, [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter((ent) => {
      if (q && !(ent.nom || '').toLowerCase().includes(q)) return false;
      if (modFilter !== 'tous') {
        const activeList = Array.isArray(ent.modules_actifs) ? ent.modules_actifs : [];
        if (!activeList.includes(modFilter)) return false;
      }
      return true;
    });
  }, [data, search, modFilter]);

  if (isLoading) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  return (
    <View style={s.container}>
      <Card style={{ marginBottom: 10 }}>
        <View style={s.summaryRow}>
          <Text style={s.count}>
            {filtered.length} / {data.length} entreprise(s)
          </Text>
          <View style={s.statsInline}>
            {MODULE_REGISTRY.map((mod) => (
              <Text key={mod.code} style={s.statPill}>
                {mod.shortLabel}: {moduleStats[mod.code] || 0}
              </Text>
            ))}
          </View>
        </View>

        <View style={s.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={s.searchInput}
            placeholder="Rechercher une entreprise..."
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {[
            { id: 'tous', label: 'Toutes' },
            ...MODULE_REGISTRY.map((m) => ({ id: m.code, label: m.shortLabel })),
          ].map((chip) => {
            const active = modFilter === chip.id;
            return (
              <TouchableOpacity
                key={chip.id}
                style={[s.chip, active && s.chipActive]}
                onPress={() => setModFilter(chip.id)}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{chip.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </Card>

      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              refetch();
              pointeusesQuery.refetch();
            }}
          />
        }
        ListEmptyComponent={<EmptyState message="Aucune entreprise ne correspond" />}
        renderItem={({ item }) => (
          <EntrepriseModules
            entreprise={item}
            deviceCountsByMod={deviceCountsByEnt[String(item.id)] || {}}
          />
        )}
      />
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  count: { fontSize: 13, fontWeight: '700', color: colors.text },
  statsInline: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  statPill: {
    fontSize: 11.5,
    color: colors.textMuted,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 8,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: colors.text, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginRight: 6,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#fff' },
  entHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  entTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 8 },
  modRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  modTitle: { fontSize: 14.5, fontWeight: '600', color: colors.text },
  modDesc: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  muted: { fontSize: 13, color: colors.textMuted },
  errorText: { fontSize: 13, color: colors.danger },
});
