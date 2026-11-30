import { DEFAULT_DEMO, demoDatabaseName } from './demo';

export function databaseTarget(demo: string | undefined) {
  if (demo !== undefined && demo !== '' && demo !== '0' && demo !== '1') {
    throw new Error('EXPO_PUBLIC_DEMO debe ser 0 o 1.');
  }
  return demo === '1'
    ? { name: demoDatabaseName(DEFAULT_DEMO), demo: true }
    : { name: 'personal-analytics.db', demo: false };
}
