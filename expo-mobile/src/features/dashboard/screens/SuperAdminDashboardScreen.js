import React from "react";
import {
  ScrollView,
  View,
  Text,
  StyleSheet,
  RefreshControl,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import client from "../../../services/http/client";
import { useEntreprises } from "../../entreprises/hooks";
import { useAuth } from "../../../hooks/useAuth";
import Card from "../../../components/ui/Card";
import Badge from "../../../components/ui/Badge";
import { colors } from "../../../theme/colors";
import { spacing } from "../../../theme/spacing";
import { useThemeStyles } from '../../../theme/useThemeStyles';

export default function SuperAdminDashboard() {
  s = useThemeStyles(makeSForTheme);

  const { user } = useAuth();
  const entreprises = useEntreprises();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: async () => (await client.get("/health")).data,
    retry: false,
  });

  const refresh = () => {
    entreprises.refetch();
    health.refetch();
  };
  const serverOk = health.isSuccess;

  return (
    <ScrollView
      style={s.container}
      refreshControl={
        <RefreshControl
          refreshing={entreprises.isRefetching || health.isRefetching}
          onRefresh={refresh}
        />
      }
    >
      <Text style={s.hello}>Bienvenue 👋</Text>
      <Text style={s.muted}>{user?.email}</Text>

      <View style={s.row}>
        <Card style={s.half}>
          <Text style={s.big}>{entreprises.data?.length ?? "–"}</Text>
          <Text style={s.muted}>Entreprises</Text>
        </Card>
        <Card style={s.half}>
          <Badge
            label={
              health.isLoading
                ? "Test..."
                : serverOk
                  ? "En ligne"
                  : "Hors ligne"
            }
            tone={
              health.isLoading ? "neutral" : serverOk ? "success" : "danger"
            }
          />
          <Text style={[s.muted, { marginTop: 8 }]}>Serveur</Text>
        </Card>
      </View>
    </ScrollView>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: {
    flex: 1,
    padding: spacing.md,
    backgroundColor: colors.background,
  },
  hello: { fontSize: 22, fontWeight: "700", color: colors.text },
  muted: { color: colors.textMuted },
  big: { fontSize: 28, fontWeight: "700", color: colors.primary },
  row: { flexDirection: "row", gap: 12, marginTop: spacing.md },
  half: { flex: 1 },
});
let s = makeSForTheme();
