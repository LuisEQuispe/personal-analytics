export type ThemePreference = 'system' | 'light' | 'dark';
export const isThemePreference = (value: unknown): value is ThemePreference => ['system', 'light', 'dark'].includes(value as string);
export const appearanceKey = (demo: boolean) => `appearance.${demo ? 'demo' : 'normal'}.v1`;
export function createAppearanceStore(storage: { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown> }, key: string) {
  let state: { preference: ThemePreference; ready: boolean; saving: boolean; error: string | null } = { preference: 'system', ready: false, saving: false, error: null };
  let loading: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const load = () => loading ??= (async () => {
    try {
      const value = await storage.getItem(key);
      if (value !== null && !isThemePreference(value)) throw new Error('Preferencia de apariencia desconocida.');
      publish({ preference: value ?? 'system', ready: true });
    } catch (cause) { console.error('[appearance:load]', cause); publish({ ready: true, error: 'No se pudo recuperar la apariencia. Puedes elegirla de nuevo.' }); }
  })();
  return { load, getSnapshot: () => state, subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    async set(preference: ThemePreference) {
      if (!isThemePreference(preference)) throw new Error('Tema no válido.');
      await load();
      if (state.saving) return;
      const previous = state.preference;
      publish({ preference, saving: true, error: null });
      try { await storage.setItem(key, preference); publish({ saving: false }); }
      catch (cause) { publish({ preference: previous, saving: false, error: 'No se pudo guardar la apariencia. Se conserva la elección anterior.' }); throw cause; }
    },
  };
}
