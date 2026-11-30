import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import { Appearance, Platform, Text } from 'react-native';
import { useEffect, useSyncExternalStore } from 'react';
import * as SystemUI from 'expo-system-ui';
import { appearanceStore } from '@/services/appearance-storage';
import { getRecoveryNotice, subscribeRecovery } from '@/data/recovery-notice';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDesign } from '@/features/habits/ui';

export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const { theme, styles } = useDesign();
  const appearance = useSyncExternalStore(appearanceStore.subscribe, appearanceStore.getSnapshot);
  useEffect(() => { void appearanceStore.load(); }, []);
  useEffect(() => { if (Platform.OS !== 'web') Appearance.setColorScheme(appearance.preference === 'system' ? 'auto' : appearance.preference); }, [appearance.preference]);
  useEffect(() => { void SystemUI.setBackgroundColorAsync(theme.colors.background).catch(cause => console.error('[appearance:system-background]', cause)); }, [theme.colors.background]);
  const recovery = useSyncExternalStore(subscribeRecovery, getRecoveryNotice, () => null);
  return <SafeAreaView edges={['top']} style={styles.safe}>
    <StatusBar style={theme.dark ? 'light' : 'dark'} />
    <NavigationBar style={theme.dark ? 'light' : 'dark'} />
    {recovery && <Text accessibilityRole="alert" style={[styles.error, { padding: 12 }]}>{recovery}</Text>}
    {process.env.EXPO_PUBLIC_DEMO === '1' && <Text style={[styles.muted, { paddingHorizontal: 12, paddingVertical: 4 }]} accessibilityLabel="Modo DEMO. Datos ficticios separados de la base personal.">DEMO · Datos ficticios</Text>}
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="settings" options={{ title: 'Ajustes' }} />
    </Stack>
  </SafeAreaView>;
}
