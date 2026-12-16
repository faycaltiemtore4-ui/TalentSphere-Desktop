import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { useThemeStyles } from '../theme/useThemeStyles';

function resolveStatusInfo(row) {
  if (row.rejected) {
    return {
      label: row.resultat === 'inconnu' ? 'Inconnu' : 'Refusé',
      color: colors.dangerText,
      dot: colors.danger,
    };
  }
  if (row.isRetard) {
    return {
      label: row.retardMinutes > 0 ? `Retard ${row.retardMinutes}m` : 'Retard',
      color: colors.warningText,
      dot: colors.warning,
    };
  }
  if (row.entreePt && !row.sortiePt) {
    return {
      label: 'En cours',
      color: colors.infoText,
      dot: colors.info,
    };
  }
  return {
    label: 'Présent',
    color: colors.successText,
    dot: colors.success,
  };
}

function SortIcon({ active, dir }) {
  if (!active) {
    return <Ionicons name="swap-vertical-outline" size={12} color={colors.textMuted} />;
  }
  return (
    <Ionicons
      name={dir === 'asc' ? 'chevron-up-outline' : 'chevron-down-outline'}
      size={12}
      color={colors.teal}
    />
  );
}

export default function PairedPointagesTable({
  sessions = [],
  showEmployee = true,
  sortKey = 'date',
  sortDir = 'desc',
  onSortChange,
  onSelectSession,
  emptyMessage = 'Aucun pointage enregistré',
}) {
  const s = useThemeStyles(makeSForTheme);

  if (!sessions || sessions.length === 0) {
    return (
      <View style={s.emptyBox}>
        <Text style={s.emptyText}>{emptyMessage}</Text>
      </View>
    );
  }

  const renderHeaderCell = (colKey, label, widthStyle) => {
    const sortable = Boolean(onSortChange);
    const active = sortKey === colKey;
    return (
      <TouchableOpacity
        disabled={!sortable}
        onPress={() => onSortChange?.(colKey)}
        style={[s.headCell, widthStyle]}
      >
        <Text style={[s.headText, active && { color: colors.teal }]}>{label}</Text>
        {sortable && <SortIcon active={active} dir={sortDir} />}
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View style={{ minWidth: showEmployee ? 520 : 380 }}>
          <View style={s.headerRow}>
            {renderHeaderCell('date', 'Date', s.colDate)}
            {showEmployee && renderHeaderCell('emp', 'Employé', s.colEmp)}
            {renderHeaderCell('entree', 'Entrée', s.colTime)}
            {renderHeaderCell('sortie', 'Sortie', s.colTime)}
            <View style={[s.headCell, s.colStatus]}>
              <Text style={s.headText}>Statut</Text>
            </View>
          </View>

          {sessions.map((row, idx) => {
            const st = resolveStatusInfo(row);
            const hasMulti = row.totalPassagesDay > 1;
            return (
              <TouchableOpacity
                key={row.id || idx}
                activeOpacity={onSelectSession ? 0.7 : 1}
                disabled={!onSelectSession}
                onPress={() => onSelectSession?.(row)}
                style={[s.dataRow, idx % 2 === 1 && s.dataRowAlt]}
              >
                <View style={[s.cell, s.colDate]}>
                  <Text style={s.dateText}>{row.dateKey}</Text>
                  {hasMulti && <Text style={s.subText}>#{row.passageIndex}</Text>}
                </View>

                {showEmployee && (
                  <View style={[s.cell, s.colEmp]}>
                    <Text style={s.empText} numberOfLines={1}>
                      {row.empName}
                    </Text>
                    {row.siteNom && row.siteNom !== '—' && (
                      <Text style={s.subText} numberOfLines={1}>
                        {row.siteNom}
                      </Text>
                    )}
                  </View>
                )}

                <View style={[s.cell, s.colTime]}>
                  <Text
                    style={[
                      s.timeText,
                      row.entreeTime === '—' && { color: colors.textMuted },
                    ]}
                  >
                    {row.entreeTime}
                  </Text>
                </View>

                <View style={[s.cell, s.colTime]}>
                  <Text
                    style={[
                      s.timeText,
                      row.sortieTime === '—' && { color: colors.textMuted },
                    ]}
                  >
                    {row.sortiePt ? row.sortieTime : '-'}
                  </Text>
                  {row.durationLabel ? (
                    <Text style={s.subText}>{row.durationLabel}</Text>
                  ) : null}
                </View>

                <View style={[s.cell, s.colStatus, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                  <View style={[s.dot, { backgroundColor: st.dot }]} />
                  <Text style={[s.statusText, { color: st.color }]} numberOfLines={1}>
                    {st.label}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const makeSForTheme = () =>
  StyleSheet.create({
    wrap: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      overflow: 'hidden',
    },
    emptyBox: {
      padding: 20,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: 13,
      color: colors.textMuted,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceMuted,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      paddingVertical: 10,
      paddingHorizontal: 10,
    },
    headCell: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 4,
    },
    headText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.text,
    },
    dataRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 11,
      paddingHorizontal: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    dataRowAlt: {
      backgroundColor: colors.accentSurface,
    },
    cell: {
      paddingHorizontal: 4,
      justifyContent: 'center',
    },
    colDate: { width: 104 },
    colEmp: { width: 145 },
    colTime: { width: 88 },
    colStatus: { width: 96 },
    dateText: {
      fontSize: 12.5,
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    empText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.text,
    },
    timeText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    subText: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 1,
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      flexShrink: 0,
    },
    statusText: {
      fontSize: 12,
      fontWeight: '700',
    },
  });
