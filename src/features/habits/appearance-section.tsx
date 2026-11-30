import { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import type { ThemePreference } from '@/data/appearance';
import { appearanceStore } from '@/services/appearance-storage';
import { Action, Feedback, useDesign } from './ui';

export function AppearanceSection() {
  const { styles } = useDesign();
  const state = useSyncExternalStore(appearanceStore.subscribe, appearanceStore.getSnapshot);
  return <View style={styles.fieldGroup}>
    {([['system', 'Predeterminado del sistema'], ['light', 'Tema claro'], ['dark', 'Tema oscuro']] as [ThemePreference, string][]).map(([value, label]) =>
      <Action key={value} selected={state.preference === value} icon={value === 'system' ? 'smartphone' : value === 'light' ? 'sun' : 'moon'} disabled={!state.ready || state.saving} onPress={() => { void appearanceStore.set(value).catch(cause => console.error('[appearance:save]', cause)); }}>{label}</Action>)}
    <Feedback busy={state.saving} error={state.error} notice={null} />
  </View>;
}
