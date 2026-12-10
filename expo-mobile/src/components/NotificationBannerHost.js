import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNotifications } from '../context/NotificationContext';
import { getToneStyle } from '../utils/notificationMeta';
import { colors } from '../theme/colors';
import { useThemeStyles } from '../theme/useThemeStyles';

const NATURE_ICON = {
  pointage: 'time-outline',
  retard: 'warning-outline',
  securite: 'shield-outline',
  site: 'location-outline',
  departement: 'layers-outline',
  employe: 'person-add-outline',
  horaire: 'calendar-outline',
  enrolement: 'finger-print-outline',
  equipement: 'hardware-chip-outline',
  entreprise: 'business-outline',
  utilisateur: 'shield-checkmark-outline',
  module: 'cube-outline',
  presence: 'bar-chart-outline',
  erreur: 'alert-circle-outline',
  systeme: 'notifications-outline',
};

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function NotificationBannerHost({
  showBottomTabs = false,
  androidBottomInset = 0,
}) {
  s = useThemeStyles(makeSForTheme);

  const ctx = useNotifications();
  if (!ctx) return null;

  const { visible, queueCount, dismiss } = ctx;
  if (!visible || visible.length === 0) return null;

  const bottomOffset = (showBottomTabs ? 68 : 12) + androidBottomInset;

  return (
    <View style={[s.host, { bottom: bottomOffset }]} pointerEvents="box-none">
      {queueCount > 0 && (
        <View style={s.queueChip} pointerEvents="none">
          <Text style={s.queueText}>+{queueCount} autre(s) en attente</Text>
        </View>
      )}

      {visible.map((item) => {
        const pal = getToneStyle(item.tone);
        const iconName =
          item.tone === 'error' && item.nature === 'systeme'
            ? 'alert-circle-outline'
            : NATURE_ICON[item.nature] || 'notifications-outline';

        const statusWord =
          item.tone === 'success'
            ? 'Succès'
            : item.tone === 'error'
              ? 'Défaut'
              : item.tone === 'warning'
                ? 'Alerte'
                : 'Info';

        return (
          <View key={item.id} pointerEvents="auto" style={s.bannerFrame}>
            <View
              style={[
                s.banner,
                {
                  backgroundColor: pal.bg,
                  borderColor: pal.border,
                  borderLeftColor: pal.accent,
                },
              ]}
            >
              <View style={[s.iconBox, { backgroundColor: pal.pillBg }]}>
                <Ionicons name={iconName} size={17} color={pal.accent} />
              </View>

              <View style={s.content}>
                <View style={s.topRow}>
                  <View style={s.metaRow}>
                    <View style={[s.natureTag, { backgroundColor: pal.pillBg }]}>
                      <Text style={[s.natureText, { color: pal.pillText }]} numberOfLines={1}>
                        {item.natureLabel} • {statusWord}
                      </Text>
                    </View>
                    <Text style={[s.timeText, { color: pal.subText }]}>
                      {formatTime(item.createdAt)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={() => dismiss(item.id)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    style={s.closeBtn}
                  >
                    <Ionicons name="close" size={16} color={pal.subText} />
                  </TouchableOpacity>
                </View>

                <Text style={[s.title, { color: pal.text }]} numberOfLines={2}>
                  {item.title}
                </Text>

                {!!item.message && (
                  <Text style={[s.message, { color: pal.subText }]} numberOfLines={2}>
                    {item.message}
                  </Text>
                )}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  host: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 999,
    elevation: 16,
    gap: 8,
  },
  queueChip: {
    alignSelf: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.84)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  queueText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  bannerFrame: {
    backgroundColor: colors.card,
    borderRadius: 10,
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  banner: {
    borderWidth: 1,
    borderLeftWidth: 4,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  natureTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    flexShrink: 1,
  },
  natureText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  timeText: {
    fontSize: 10,
    opacity: 0.85,
  },
  closeBtn: {
    padding: 2,
    flexShrink: 0,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  message: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
});
let s = makeSForTheme();
