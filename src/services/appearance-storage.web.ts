import { appearanceKey, createAppearanceStore } from '../data/appearance';
export const appearanceStore = createAppearanceStore({
  getItem: async key => localStorage.getItem(key),
  setItem: async (key, value) => localStorage.setItem(key, value),
}, appearanceKey(process.env.EXPO_PUBLIC_DEMO === '1'));
