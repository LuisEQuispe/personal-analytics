import { useCallback, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import { Action, Feedback, Icon, PageTitle, Screen, type IconName, useDesign } from '@/features/habits/ui';
import { AppearanceSection } from '@/features/habits/appearance-section';
import { BackupSection } from '@/features/habits/backup-section';
import { ExportSection } from '@/features/habits/export-section';
import { useDailyHabits } from '@/hooks/use-daily-habits';

const groups: { title: string; items: { id: string; title: string; icon: IconName }[] }[] = [
  { title: 'Preferencias', items: [{ id: 'appearance', title: 'Apariencia', icon: 'sun' }] },
  { title: 'Datos', items: [
    { id: 'export', title: 'Exportar CSV', icon: 'download' },
    { id: 'backup', title: 'Respaldo y restauración', icon: 'shield' },
  ] },
  { title: 'Información', items: [{ id: 'about', title: 'Acerca de Personal Analytics', icon: 'info' }] },
];

export default function SettingsScreen() {
  const { styles, theme } = useDesign();
  const params = useLocalSearchParams<{ section?: string }>();
  const section = groups.flatMap(group => group.items).find(item => item.id === params.section);
  const [busy, setBusy] = useState(false);
  // Native pickers own Back. Keep operation feedback visible until completion.
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => busy);
    return () => listener.remove();
  }, [busy]));
  const back = () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
  return <Screen edges={['left', 'right', 'bottom']} style={styles.safe}>
    <Stack.Screen options={{ gestureEnabled: !busy }} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.toolbar}><Action icon="arrow-left" disabled={busy} onPress={back} label="Volver">Volver</Action></View>
      <PageTitle title={section?.title ?? 'Ajustes'} />
      {!section ? groups.map(group => <View key={group.title} style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={styles.eyebrow}>{group.title}</Text>
        <View style={[styles.fieldGroup, { paddingVertical: 0, gap: 0 }]}>
          {group.items.map((item, index) => <View key={item.id}>
            {index > 0 && <View style={styles.rule} />}
            <Pressable accessibilityRole="button" accessibilityLabel={item.title}
              onPress={() => router.push({ pathname: '/settings', params: { section: item.id } })}
              style={({ pressed }) => [styles.row, { minHeight: 56, paddingVertical: 8, backgroundColor: pressed ? theme.colors.tint : 'transparent' }]}>
              <Icon name={item.icon} /><Text style={[styles.title, styles.rowLabel]}>{item.title}</Text><Icon name="chevron-right" size={18} />
            </Pressable>
          </View>)}
        </View>
      </View>) : section.id === 'appearance' ? <AppearanceSection />
        : section.id === 'export' ? <RecordExport onBusyChange={setBusy} />
          : section.id === 'backup' ? <BackupSection onBusyChange={setBusy} />
            : <View style={styles.fieldGroup}>
              <Text style={styles.title}>Personal Analytics</Text>
              <Text style={styles.text}>Versión {Constants.expoConfig?.version ?? 'no disponible'}</Text>
              <Text style={styles.muted}>Hábitos y análisis personales, sin conexión. Tus datos permanecen en este dispositivo.</Text>
            </View>}
    </ScrollView>
  </Screen>;
}

function RecordExport({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const model = useDailyHabits();
  return <><ExportSection habits={model.habits} categories={model.categories} ready={model.ready && !model.busy} onBusyChange={onBusyChange} />
    <Feedback busy={model.busy} error={model.error} details={model.diagnostic} notice={null} />
    {model.error && <Action icon="refresh-cw" onPress={() => { void model.refresh(); }}>Reintentar</Action>}</>;
}
