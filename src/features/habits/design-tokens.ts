export const tokens = {
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  type: { small: 13, body: 15, title: 17, heading: 26, metric: 28 },
  radii: { small: 12, card: 16, pill: 99 }, radius: 16, touch: 48,
  elevation: { shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
};
export const palettes = {
  light: { surface: '#FFFFFF', background: '#F1F5F9', text: '#0F172A', muted: '#526176', primary: '#0F766E', accent: '#14B8A6', tint: '#E6F5F1', border: '#DEE5ED', inputBorder: '#64748B', error: '#B42318', warning: '#915B0A', warningTint: '#FFF4DE', onPrimary: '#FFFFFF' },
  dark: { surface: '#172337', background: '#0B1322', text: '#F1F5F9', muted: '#B5C3D4', primary: '#5EEAD4', accent: '#14B8A6', tint: '#153E3D', border: '#33445B', inputBorder: '#95A7BF', error: '#FDA29B', warning: '#FCD68B', warningTint: '#3C3021', onPrimary: '#082F2C' },
};
export type Theme = typeof tokens & { colors: typeof palettes.light; dark: boolean };
