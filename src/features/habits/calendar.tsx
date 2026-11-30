import type { DailyCounts } from '@/data/visual-analytics';
import { useRef, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { monthDays, weekday } from '@/data/dates';
import { calendarColumns, formatDate, formatMonth } from '@/data/presentation';
import { WEEKDAYS } from '@/data/schedules';
import { Action, type FocusTarget, Sheet, useDesign } from './ui';

export function Calendar(props: { date: string; today: string; recorded: string[]; days?: DailyCounts[]; loading?: boolean; onSelect: (date: string) => void }) {
  const { styles } = useDesign();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState(false);
  const opener = useRef<FocusTarget>(null);
  const columns = calendarColumns(width || Math.min(720, window.width) - 24, window.fontScale);
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {columns === 7 ? <CalendarGrid {...props} columns={7} /> : <View style={{ padding: 12, gap: 8 }}>
      <Action buttonRef={opener} icon="calendar" onPress={() => setOpen(true)}>Ver días del mes</Action>
      <Text style={styles.muted}>Elige un día con botones amplios o usa «Elegir fecha».</Text>
    </View>}
    <Sheet visible={open} title={formatMonth(props.date)} returnFocus={opener} onClose={() => setOpen(false)}>
      <Text style={styles.muted}>R: entradas reales · 0: día programado sin entrada · —: no programado · ?: información incompleta · ∅: sin información.</Text>
      <CalendarGrid {...props} columns={columns === 7 ? 3 : columns} onSelect={date => { props.onSelect(date); setOpen(false); }} />
    </Sheet>
  </View>;
}
function CalendarGrid({ date, today, recorded, days: information, loading, onSelect, columns }: {
  date: string; today: string; recorded: string[]; days?: DailyCounts[]; loading?: boolean; onSelect: (date: string) => void; columns: number;
}) {
  const { styles, theme } = useDesign();
  const days = monthDays(date);
  const offset = columns === 7 ? (weekday(days[0]) + 6) % 7 : 0;
  const cell = { width: `${100 / columns}%` as `${number}%` };
  return <View>
    {columns === 7 && <View style={{ flexDirection: 'row' }}>{['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(label =>
      <Text key={label} aria-hidden style={[styles.muted, cell, { textAlign: 'center' }]}>{label}</Text>)}</View>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: offset }, (_, index) => <View key={`blank-${index}`} style={cell} />)}
      {days.map(day => {
        const selected = day === date;
        const info = !loading ? information?.find(item => item.date === day) : undefined;
        const marker = day > today ? '' : info ? info.recorded ? 'R'+info.recorded : info.unknown ? '?' : info.missing ? '0' : info.rest ? '—' : '∅' : recorded.includes(day) ? '●' : '';
        const description = info ? ', '+info.recorded+' registros, '+info.missing+' sin registro, '+info.rest+' no programados, '+info.unknown+' desconocidos' : '';
        return <Pressable key={day} disabled={day > today || loading} accessibilityRole="button"
          accessibilityLabel={`${formatDate(day)}${loading ? ', cargando información' : recorded.includes(day) ? ', con registros' : ', sin registros guardados'}${day === today ? ', hoy' : ''}${day > today ? ', fecha futura' : description}`}
          accessibilityState={{ selected, disabled: day > today || loading }} onPress={() => onSelect(day)}
          style={({ pressed }) => [cell, { minHeight: theme.touch, paddingVertical: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 2, borderColor: day === today ? theme.colors.primary : 'transparent' },
            selected && styles.selected, selected && day === today && { backgroundColor: theme.colors.tint }, pressed && { borderColor: theme.colors.text, ...(!selected ? { backgroundColor: theme.colors.tint } : {}) }]}>
          {columns !== 7 && <Text style={[styles.muted, selected && day !== today && styles.selectedText]}>{WEEKDAYS[weekday(day)].slice(0, 3)}</Text>}
          <Text style={[styles.text, selected && day !== today && styles.selectedText, { maxWidth: '100%', textAlign: 'center', fontWeight: selected ? '700' : '400', textDecorationLine: day === today ? 'underline' : day > today ? 'line-through' : 'none' }]}>
            {Number(day.slice(8))}{selected ? ' ✓' : ''}
          </Text>
          <Text aria-hidden style={[styles.muted, selected && day !== today && styles.selectedText, { lineHeight: 18, fontSize: 11 }]}>{marker || ' '}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}
