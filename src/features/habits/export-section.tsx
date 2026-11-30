import { useEffect, useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';
import type { Category, Habit } from '@/data/habits';
import { localDate } from '@/data/dates';
import { useCsvExport } from '@/hooks/use-csv-export';
import { Action, Disclosure, Feedback, Select, useDesign } from './ui';

export function ExportSection({ habits, categories, ready, onBusyChange }: { habits: Habit[]; categories: Category[]; ready: boolean; onBusyChange?: (busy: boolean) => void }) {
  const { styles, theme } = useDesign();
  const model = useCsvExport();
  useEffect(() => { onBusyChange?.(model.busy); }, [model.busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  const [interval, setInterval] = useState(false);
  const [first, setFirst] = useState(localDate()); const [last, setLast] = useState(localDate());
  const [habitId, setHabitId] = useState<number>(); const [categoryId, setCategoryId] = useState<number>();
  return <View style={styles.fieldGroup}>
    <View style={styles.toolbar}><Action disabled={model.busy} selected={!interval} onPress={() => setInterval(false)}>Todas las fechas</Action>
      <Action disabled={model.busy} selected={interval} onPress={() => setInterval(true)}>Intervalo</Action></View>
    {interval && <>{([['Desde (AAAA-MM-DD)', first, setFirst], ['Hasta (AAAA-MM-DD)', last, setLast]] as const).map(([label, value, setter]) => <View key={label}>
      <Text style={styles.muted}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={setter} autoCapitalize="none" autoCorrect={false} maxLength={10} editable={!model.busy} style={styles.input} placeholderTextColor={theme.colors.muted} />
    </View>)}</>}
    <Select label="Hábito (incluye archivados)" value={habitId === undefined ? '' : String(habitId)} disabled={model.busy} options={[{ value: '', label: 'Todos los hábitos' }, ...habits.map(habit => ({ value: String(habit.id), label: habit.title + (habit.archivedAt ? ' · Archivado' : '') }))]} onChange={value => setHabitId(value ? Number(value) : undefined)} />
    <Select label="Categoría histórica del registro" value={categoryId === undefined ? '' : String(categoryId)} disabled={model.busy} options={[{ value: '', label: 'Todas las categorías' }, ...categories.map(category => ({ value: String(category.id), label: category.name }))]} onChange={value => setCategoryId(value ? Number(value) : undefined)} />
    <Action selected icon="download" disabled={!ready || model.busy} onPress={() => { void model.run({ ...(interval ? { first, last } : {}), habitId, categoryId }); }}>{Platform.OS === 'web' ? 'Descargar CSV' : 'Guardar archivo CSV'}</Action>
    {Platform.OS !== 'web' && <Action icon="share-2" disabled={!ready || model.busy} onPress={() => { void model.run({ ...(interval ? { first, last } : {}), habitId, categoryId }, 'share'); }}>Compartir CSV</Action>}
    <Feedback busy={model.busy} error={model.error} notice={model.notice} />
    <Disclosure title="Formato e importación"><Text style={styles.muted}>Solo registros guardados, con nombres históricos y duraciones en segundos. Cero y valores ausentes se conservan. En Excel: Datos → Desde texto/CSV, UTF-8 y coma. El apóstrofo protege algunos textos frente a fórmulas.</Text></Disclosure>
  </View>;
}
