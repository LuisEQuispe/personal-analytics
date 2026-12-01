import { useRef, useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { BusinessError } from '@/data/errors';
import { normalizeQuantityUnit, QUANTITY_UNITS, UNIT_GROUPS, UNIT_NAMES, unitLabel } from '@/data/measurements';
import { Action, type FocusTarget, Icon, Sheet, useDesign } from './ui';

export function UnitSelect({ value, onChange, existing, disabled }: {
  value: string; onChange: (unit: string) => void; existing: string[]; disabled: boolean;
}) {
  const { styles, theme } = useDesign();
  const opener = useRef<FocusTarget>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const search = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
  const label = (unit: string) => Object.hasOwn(UNIT_NAMES, unit)
    ? `${UNIT_NAMES[unit]}${UNIT_NAMES[unit].toLowerCase() === unitLabel(unit) ? '' : ` (${unitLabel(unit)})`}` : unit;
  function close() { Keyboard.dismiss(); setOpen(false); setQuery(''); setCustom(false); setError(null); }
  function choose(unit: string) { onChange(unit); close(); }
  function saveCustom() {
    try { choose(normalizeQuantityUnit(draft)); }
    catch (cause) { if (!(cause instanceof BusinessError)) throw cause; setError(cause.message); }
  }
  const customUnits = [...new Set([...existing, value])].filter(unit => !Object.hasOwn(QUANTITY_UNITS, unit));
  const groups = [...UNIT_GROUPS, { name: 'Tus unidades', units: customUnits }];
  const filtered = groups.map(group => ({ ...group, units: group.units.filter(unit => search(label(unit)).includes(search(query.trim()))) }));
  return <View style={{ gap: 8 }}>
    <Text style={styles.muted}>Unidad</Text>
    <Action buttonRef={opener} icon="chevron-down" label={`Unidad: ${label(value)}`} disabled={disabled} onPress={() => setOpen(true)}>{label(value)}</Action>
    <Sheet visible={open} title="Unidad" onClose={close} returnFocus={opener}>
      <TextInput accessibilityLabel="Buscar unidad" value={query} onChangeText={setQuery} autoCorrect={false}
        placeholder="Buscar unidad" placeholderTextColor={theme.colors.muted} style={styles.input} />
      {filtered.filter(group => group.units.length).map(group => <View key={group.name} style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={styles.eyebrow}>{group.name}</Text>
        {group.units.map(unit => <Pressable key={unit} accessibilityRole="radio" accessibilityLabel={label(unit)} accessibilityState={{ checked: value === unit }}
          onPress={() => choose(unit)} style={({ pressed }) => [styles.row, { minHeight: 48, paddingHorizontal: 12, paddingVertical: 8,
            borderRadius: 8, backgroundColor: value === unit || pressed ? theme.colors.tint : 'transparent' }]}>
          <Text style={[styles.text, styles.rowLabel]}>{label(unit)}</Text>{value === unit && <Icon name="check" />}
        </Pressable>)}
      </View>)}
      {!filtered.some(group => group.units.length) && <Text style={styles.muted}>Sin coincidencias</Text>}
      <Action icon="edit-3" onPress={() => { setCustom(true); setDraft(query); setError(null); }}>Unidad personalizada</Action>
      {custom && <View style={{ gap: 8 }}>
        <TextInput accessibilityLabel="Nombre de unidad personalizada" value={draft} onChangeText={text => { setDraft(text); setError(null); }}
          autoCapitalize="none" autoCorrect={false} maxLength={64} placeholder="Por ejemplo: repeticiones" placeholderTextColor={theme.colors.muted} style={styles.input} />
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Action selected icon="check" onPress={saveCustom}>Usar unidad</Action>
      </View>}
    </Sheet>
  </View>;
}
