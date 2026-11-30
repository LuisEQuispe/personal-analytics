import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { configureConnection } from './connection';
import { migrateDatabase } from './migrations';
import { databaseTarget } from './database-target';
import { connectionSlot } from './connection-slot';
import { atStage } from './diagnostics';

let databasePromise: Promise<SQLiteDatabase> | undefined;
const slot = connectionSlot<SQLiteDatabase>();

async function openAndMigrate(): Promise<SQLiteDatabase> {
  // Native import failures must reach the loading error handler, not crash route evaluation.
  const { openDatabaseAsync } = await atStage('sqlite.import', () => import('expo-sqlite'));
  const target = databaseTarget(process.env.EXPO_PUBLIC_DEMO);
  const db = Platform.OS === 'web' ? await atStage('web.open-database', () => openDatabaseAsync(target.name))
    : await atStage('native.open-active-generation', async () => (await import('./backup-native')).openActiveGeneration());
  try {
    await atStage('connection.foreign-keys', () => configureConnection(db));
    await atStage('schema.migrate', () => migrateDatabase(db));
    if (process.env.EXPO_PUBLIC_DEMO === '1' && target.demo) {
      const { DEFAULT_DEMO, seedDemo } = await import('./demo');
      // A restored generation retains the original fixture identity but has a different filename.
      const marker = await db.getFirstAsync("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'demo_fixture'");
      if (!marker) await atStage('demo.seed', () => seedDemo(db, DEFAULT_DEMO));
      else {
        const fixture = await db.getFirstAsync<{ identity: string }>('SELECT identity FROM demo_fixture WHERE id = 1');
        if (fixture?.identity !== target.name) throw new Error('Identidad DEMO incompatible; los datos se conservan.');
      }
    }
    return db;
  } catch (error) {
    await db.closeAsync().catch((closeError: unknown) => {
      console.error('[SQLite:close-after-migration-error]', closeError);
    });
    throw error;
  }
}

// One connection per app process; failed initialization may be retried.
export function getRawDatabase(): Promise<SQLiteDatabase> {
  databasePromise ??= openAndMigrate().then(db => { slot.set(db); return db; }).catch((error: unknown) => {
    databasePromise = undefined;
    throw error;
  });
  return databasePromise;
}
export async function getDatabase(): Promise<SQLiteDatabase> {
  await getRawDatabase();
  return slot.facade;
}
export function retryDatabaseAfterMaintenanceFailure() {
  if (!slot.get()) databasePromise = undefined;
}
// Maintenance holds withDataAccess throughout. A facade already acquired by a queued read remains valid.
export function publishDatabase(db: SQLiteDatabase) { slot.set(db); databasePromise = Promise.resolve(db); }
export async function closeActiveDatabase() {
  const db = await getRawDatabase();
  slot.set(undefined);
  // Keep the old promise until publication: callers may enqueue work, but cannot open another handle.
  await db.closeAsync();
}
