import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TextInput,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { radius } from '../../theme/spacing';
import { useThemeStyles } from '../../theme/useThemeStyles';

export default function SearchableEnterpriseSelect({
  entreprises = [],
  value,
  onChange,
  placeholder = 'Sélectionner ou rechercher une entreprise...',
  allowAll = true,
  allLabel = '— Toutes les entreprises —',
  style,
}) {
  s = useThemeStyles(makeSForTheme);

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { height: windowHeight } = useWindowDimensions();

  const selectedEnt = entreprises.find((e) => String(e.id) === String(value));

  const filtered = useMemo(() => {
    if (!search.trim()) return entreprises;
    const q = search.toLowerCase();
    return entreprises.filter((e) => (e.nom || '').toLowerCase().includes(q));
  }, [entreprises, search]);

  return (
    <View style={style}>
      <TouchableOpacity style={s.trigger} onPress={() => setOpen(true)}>
        <View style={s.triggerLeft}>
          <Ionicons name="business-outline" size={16} color={colors.primary} />
          <Text
            style={[s.triggerText, !selectedEnt && !(!value && allowAll) && s.placeholder]}
            numberOfLines={1}
          >
            {selectedEnt ? selectedEnt.nom : allowAll && !value ? allLabel : placeholder}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
      </TouchableOpacity>

      <Modal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={() => setOpen(false)}>
            <View
              style={[s.sheet, { maxHeight: Math.round(windowHeight * 0.78) }]}
              onStartShouldSetResponder={() => true}
            >
              <View style={s.header}>
                <Text style={s.title}>Choisir une entreprise</Text>
                <TouchableOpacity onPress={() => setOpen(false)}>
                  <Ionicons name="close" size={22} color={colors.text} />
                </TouchableOpacity>
              </View>

              <View style={s.searchBox}>
                <Ionicons name="search" size={16} color={colors.textMuted} />
                <TextInput
                  style={s.searchInput}
                  placeholder="Taper le nom de l'entreprise..."
                  placeholderTextColor={colors.textMuted}
                  value={search}
                  onChangeText={setSearch}
                  autoFocus
                />
                {search.length > 0 && (
                  <TouchableOpacity onPress={() => setSearch('')}>
                    <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView
                style={{ maxHeight: Math.min(320, Math.round(windowHeight * 0.45)) }}
                keyboardShouldPersistTaps="handled"
              >
                {allowAll && (
                  <TouchableOpacity
                    style={[s.option, !value && s.optionActive]}
                    onPress={() => {
                      onChange('');
                      setOpen(false);
                      setSearch('');
                    }}
                  >
                    <Text style={[s.optionText, !value && s.optionTextActive]}>{allLabel}</Text>
                  </TouchableOpacity>
                )}
                {filtered.map((ent) => {
                  const active = String(ent.id) === String(value);
                  return (
                    <TouchableOpacity
                      key={ent.id}
                      style={[s.option, active && s.optionActive]}
                      onPress={() => {
                        onChange(String(ent.id));
                        setOpen(false);
                        setSearch('');
                      }}
                    >
                      <Text style={[s.optionText, active && s.optionTextActive]}>{ent.nom}</Text>
                      {active && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                    </TouchableOpacity>
                  );
                })}
                {filtered.length === 0 && (
                  <Text style={s.empty}>Aucune entreprise trouvée</Text>
                )}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  triggerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, marginRight: 6 },
  triggerText: { fontSize: 14, fontWeight: '600', color: colors.text, flex: 1, minWidth: 0 },
  placeholder: { fontWeight: '400', color: colors.textMuted },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.text, paddingVertical: 2 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  optionActive: { backgroundColor: colors.accentSurface },
  optionText: { fontSize: 14, color: colors.text, fontWeight: '500', flex: 1, minWidth: 0, marginRight: 8 },
  optionTextActive: { color: colors.primary, fontWeight: '700' },
  empty: { textAlign: 'center', color: colors.textMuted, paddingVertical: 16, fontSize: 13 },
});
let s = makeSForTheme();
