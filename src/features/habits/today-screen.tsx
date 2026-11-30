import { SectionList, Text, View } from 'react-native';
import { router } from 'expo-router';
import { formatDate } from '@/data/presentation';
import { useDailyHabits } from '@/hooks/use-daily-habits';
import { Screen, Action, EmptyState, Feedback, PageTitle, useDesign } from './ui';
import { DailyHabitRow } from './daily-habit-row';

export default function TodayScreen() {
  const { styles, theme } = useDesign();
  const model = useDailyHabits();
  const sections = model.categories.map(category => ({ title: category.name, key: String(category.id),
    data: model.day.filter(habit => habit.categoryId === category.id),
  })).filter(section => section.data.length > 0);
  const done = model.day.filter(habit => habit.completed === 1).length;
  const pending = model.day.filter(habit => habit.completed === 0).length;
  const missing = model.day.length - done - pending;
  const create = () => router.navigate({ pathname: '/manage', params: { create: model.categories.length ? 'habit' : 'category' } });
  return <Screen edges={['left', 'right']} style={styles.safe}>
    <SectionList sections={sections} keyExtractor={item => String(item.id)} keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content} stickySectionHeadersEnabled={false}
      ListHeaderComponent={<View style={{ gap: 12 }}>
        <View style={[styles.row, { alignItems: 'flex-start' }]}>
          <View style={styles.rowLabel}><PageTitle title="Hoy" subtitle={formatDate(model.date)} /></View>
          <Action quiet icon="plus" label={model.categories.length ? 'Nuevo hábito' : 'Crear categoría'} disabled={!model.ready || model.busy} onPress={create} />
          <Action quiet icon="settings" label="Abrir Ajustes" onPress={() => router.push('/settings')} />
        </View>
        {model.ready && <View style={{ paddingVertical: 8, gap: 8 }}>
          <View style={styles.row}>
            {([[done, 'Realizados', theme.colors.primary], [pending, 'Pendientes', theme.colors.warning], [missing, 'Sin registro', theme.colors.muted]] as const).map(([count, label, color]) =>
              <View key={label} style={{ flex: 1, minWidth: 76, gap: 2 }}><Text style={[styles.metric, { color, fontSize: 24 }]}>{count}</Text><Text style={styles.muted}>{label}</Text></View>)}
          </View>
          <Text style={styles.muted}>{model.day.length} hábitos programados</Text>
        </View>}
        <Feedback busy={model.busy} error={model.error} details={model.diagnostic} notice={model.notice} />
        {model.error && <Action icon="refresh-cw" disabled={model.busy} onPress={() => { void model.refresh(); }}>Reintentar</Action>}
        {model.ready && !model.day.length && <><EmptyState title="Sin hábitos para hoy" detail="Crea un hábito o revisa sus días." icon="sun" />
          <Action onPress={create} icon="plus" selected>{model.categories.length ? 'Nuevo hábito' : 'Crear categoría'}</Action></>}
      </View>}
      renderSectionHeader={({ section }) => <View style={[styles.row, { paddingTop: 8, paddingBottom: 8 }]}>
        <Text accessibilityRole="header" style={[styles.title, { flex: 1 }]}>{section.title}</Text><Text style={styles.muted}>{section.data.length} {section.data.length === 1 ? 'hábito' : 'hábitos'}</Text></View>}
      renderItem={({ item }) => <DailyHabitRow key={`${model.revision}:${model.date}:${item.id}:${item.kind}:${item.unit}`}
          habit={item} removeRecord={model.removeRecord} writeDetails={model.diagnostic} retry={model.refresh} writeError={model.error} busy={model.busy || !model.ready} record={model.record} />} />
  </Screen>;
}
