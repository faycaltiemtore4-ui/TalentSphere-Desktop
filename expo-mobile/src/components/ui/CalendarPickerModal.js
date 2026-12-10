import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { radius } from '../../theme/spacing';
import { useThemeStyles } from '../../theme/useThemeStyles';

const MONTHS_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

const WEEKDAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseYmd(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function toYmd(year, month, day) {
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

export default function CalendarPickerModal({
  visible,
  value = '',
  title = "Choisir une date",
  onSelect,
  onClose,
}) {
  s = useThemeStyles(makeSForTheme);

  const { height: windowHeight } = useWindowDimensions();
  const today = useMemo(() => new Date(), []);
  const todayStr = toYmd(today.getFullYear(), today.getMonth(), today.getDate());

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [showYears, setShowYears] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setShowYears(false);
    const parsed = parseYmd(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    } else {
      const now = new Date();
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
    }
  }, [visible, value]);

  const yearsList = useMemo(() => {
    const cur = new Date().getFullYear();
    const list = [];
    for (let y = cur + 2; y >= cur - 45; y -= 1) {
      list.push(y);
    }
    return list;
  }, []);

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const jsDow = firstDay.getDay(); // 0=Sun..6=Sat
    const offset = (jsDow + 6) % 7; // Monday=0..Sunday=6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const result = [];
    for (let i = 0; i < offset; i += 1) result.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) result.push(d);
    while (result.length % 7 !== 0) result.push(null);
    return result;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <Modal visible={Boolean(visible)} animationType="fade" transparent onRequestClose={onClose}>
      <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={(e) => e.stopPropagation?.()}
          style={[s.card, { maxHeight: Math.round(windowHeight * 0.85) }]}
        >
          <View style={s.header}>
            <Text style={s.title} numberOfLines={1}>
              {title}
            </Text>
            <TouchableOpacity onPress={onClose} style={s.iconBtn}>
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={s.monthBar}>
            <TouchableOpacity onPress={prevMonth} style={s.navBtn}>
              <Ionicons name="chevron-back" size={18} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowYears((v) => !v)} style={s.monthLabelBtn}>
              <Text style={s.monthLabel}>
                {MONTHS_FR[viewMonth]} {viewYear}
              </Text>
              <Ionicons
                name={showYears ? 'chevron-up' : 'chevron-down'}
                size={15}
                color={colors.primary}
              />
            </TouchableOpacity>
            <TouchableOpacity onPress={nextMonth} style={s.navBtn}>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {showYears ? (
            <ScrollView style={s.yearsScroll} contentContainerStyle={s.yearsGrid}>
              {yearsList.map((yr) => {
                const active = yr === viewYear;
                return (
                  <TouchableOpacity
                    key={yr}
                    style={[s.yearChip, active && s.yearChipActive]}
                    onPress={() => {
                      setViewYear(yr);
                      setShowYears(false);
                    }}
                  >
                    <Text style={[s.yearText, active && s.yearTextActive]}>{yr}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : (
            <>
              <View style={s.weekRow}>
                {WEEKDAYS_FR.map((wd) => (
                  <Text key={wd} style={s.weekText}>
                    {wd}
                  </Text>
                ))}
              </View>

              <View style={s.daysGrid}>
                {cells.map((day, idx) => {
                  if (!day) {
                    return <View key={`empty-${idx}`} style={s.dayCell} />;
                  }
                  const dateStr = toYmd(viewYear, viewMonth, day);
                  const isSelected = dateStr === String(value || '').trim();
                  const isToday = dateStr === todayStr;
                  return (
                    <TouchableOpacity
                      key={dateStr}
                      style={[
                        s.dayCell,
                        isToday && !isSelected && s.todayCell,
                        isSelected && s.selectedCell,
                      ]}
                      onPress={() => {
                        onSelect?.(dateStr);
                        onClose?.();
                      }}
                    >
                      <Text
                        style={[
                          s.dayText,
                          isToday && !isSelected && s.todayText,
                          isSelected && s.selectedText,
                        ]}
                      >
                        {day}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          <View style={s.footer}>
            <TouchableOpacity
              style={s.footerBtn}
              onPress={() => {
                onSelect?.('');
                onClose?.();
              }}
            >
              <Text style={[s.footerText, { color: colors.danger }]}>Effacer</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.footerBtn, s.todayBtn]}
              onPress={() => {
                onSelect?.(todayStr);
                onClose?.();
              }}
            >
              <Text style={[s.footerText, { color: colors.primary }]}>Aujourd&apos;hui</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.footerBtn} onPress={onClose}>
              <Text style={[s.footerText, { color: colors.textMuted }]}>Fermer</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const makeSForTheme = () => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    paddingBottom: Platform.OS === 'android' ? 18 : 16,
    elevation: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  title: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '700', color: colors.text },
  iconBtn: { padding: 4, flexShrink: 0 },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  navBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  monthLabelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  monthLabel: { fontSize: 15, fontWeight: '700', color: colors.primary },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekText: {
    width: '14.285%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.285%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    marginVertical: 1,
  },
  todayCell: {
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.accentSurface,
  },
  selectedCell: {
    backgroundColor: colors.primary,
  },
  dayText: { fontSize: 13, fontWeight: '600', color: colors.text },
  todayText: { color: colors.primary, fontWeight: '700' },
  selectedText: { color: '#fff', fontWeight: '700' },
  yearsScroll: { maxHeight: 240, marginBottom: 6 },
  yearsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', paddingVertical: 6 },
  yearChip: {
    width: '28%',
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  yearChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  yearText: { fontSize: 13, fontWeight: '600', color: colors.text },
  yearTextActive: { color: '#fff', fontWeight: '700' },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  footerBtn: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 },
  todayBtn: { backgroundColor: colors.accentSurface },
  footerText: { fontSize: 13, fontWeight: '700' },
});
let s = makeSForTheme();
