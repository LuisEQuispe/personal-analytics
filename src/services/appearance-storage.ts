import { appearanceKey, createAppearanceStore } from '../data/appearance';
// Expo's KV store has its own database; never part of business schema/backup generations.
export const appearanceStore = createAppearanceStore({
  getItem: async key => (await import('expo-sqlite/kv-store')).default.getItem(key),
  setItem: async (key, value) => (await import('expo-sqlite/kv-store')).default.setItem(key, value),
}, appearanceKey(process.env.EXPO_PUBLIC_DEMO === '1'));
