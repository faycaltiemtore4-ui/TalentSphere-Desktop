import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useEntreprisesWithModules } from '../features/entreprises/hooks';
import Badge from '../components/ui/Badge';
import { colors } from '../theme/colors';
import { useThemeStyles } from '../theme/useThemeStyles';

const MODULE_LABELS = {
  biometrie: 'Biométrie',
  qrcode: 'QR Code',
  rfid: 'RFID',
};

export default function EntreprisesScreen({ navigation }) {
  styles = useThemeStyles(makeStylesForTheme);

  const entQuery = useEntreprisesWithModules();
  const entreprises = entQuery.data || [];
  const [search, setSearch] = useState('');

  const filteredEntreprises = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return entreprises;
    return entreprises.filter((ent) =>
      `${ent.nom || ''} ${ent.adresse || ''} ${ent.telephone || ''} ${ent.contact || ''}`
        .toLowerCase()
        .includes(query)
    );
  }, [entreprises, search]);

  if (entQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Entreprises</Text>
          <Text style={styles.countText}>
            {filteredEntreprises.length} / {entreprises.length} entreprise(s)
          </Text>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Rechercher une entreprise..."
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <FlatList
        data={filteredEntreprises}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{ paddingBottom: 32 }}
        onRefresh={() => entQuery.refetch()}
        refreshing={entQuery.isRefetching}
        renderItem={({ item }) => {
          const nbSites = item.compteurs?.sites ?? item.nb_sites;
          const nbEmps = item.compteurs?.employes ?? item.nb_employes;
          const nbTerminals = item.compteurs?.pointeuses ?? item.nb_pointeuses;
          const activeMods = Array.isArray(item.modules_actifs) ? item.modules_actifs : [];

          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => navigation.navigate('EntrepriseDetail', { entrepriseId: item.id })}
              accessibilityRole="button"
            >
              <Text style={styles.cardTitle}>{item.nom}</Text>
              <Text style={styles.cardSubtitle}>
                {item.adresse || 'Adresse non renseignée'}
              </Text>
              {!!item.telephone && <Text style={styles.cardInfo}>☎ {item.telephone}</Text>}
              <View style={styles.badgesRow}>
                {nbSites != null && <Badge label={`${nbSites} site(s)`} tone="neutral" />}
                {nbEmps != null && <Badge label={`${nbEmps} employé(s)`} tone="neutral" />}
                {nbTerminals != null && <Badge label={`${nbTerminals} borne(s)`} tone="neutral" />}
                {activeMods.map((code) => (
                  <Badge key={code} label={MODULE_LABELS[code] || code} tone="success" />
                ))}
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {entreprises.length === 0
              ? 'Aucune entreprise enregistrée.'
              : 'Aucune entreprise ne correspond à votre recherche.'}
          </Text>
        }
      />
    </View>
  );
}

const makeStylesForTheme = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 20 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  title: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  countText: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, marginBottom: 14,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 14, color: colors.text },
  card: { backgroundColor: colors.card, padding: 18, borderRadius: 12, marginBottom: 10, elevation: 2 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },
  cardSubtitle: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  cardInfo: { fontSize: 13, color: colors.textMuted, marginTop: 6 },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: 30 },
});
let styles = makeStylesForTheme();
