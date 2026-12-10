import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useEntreprises } from '../hooks';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { colors } from '../../../theme/colors';
import { spacing } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

export default function EntreprisesScreen() {
  styles = useThemeStyles(makeStylesForTheme);

  const { data = [], isLoading, error, refetch, isRefetching } = useEntreprises();

  if (isLoading) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  return (
    <View style={styles.container}>
      <FlatList
        data={data}
        keyExtractor={(item) => String(item.id)}
        refreshing={isRefetching}
        onRefresh={refetch}
        ListEmptyComponent={<EmptyState message="Aucune entreprise enregistrée" />}
        renderItem={({ item }) => (
          <Card>
            <Text style={styles.name}>{item.nom}</Text>
            {!!item.adresse && <Text style={styles.muted}>{item.adresse}</Text>}
            {!!item.telephone && <Text style={styles.muted}>{item.telephone}</Text>}
            <View style={styles.badge}>
              <Badge label={item.statut || 'actif'} tone={item.statut === 'archive' ? 'neutral' : 'success'} />
            </View>
          </Card>
        )}
      />
    </View>
  );
}

const makeStylesForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  name: { fontSize: 16, fontWeight: '600', color: colors.text, marginBottom: 4 },
  muted: { color: colors.textMuted },
  badge: { marginTop: 8 },
});
let styles = makeStylesForTheme();
