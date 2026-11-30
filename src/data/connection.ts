import type { SQLiteDatabase } from 'expo-sqlite';

type ConnectionDatabase = Pick<SQLiteDatabase, 'execAsync' | 'getFirstAsync'>;

// Must run on every connection, outside a transaction, before migrations or writes.
export async function configureConnection(db: ConnectionDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const settings = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
  if (settings?.foreign_keys !== 1) {
    throw new Error('No se pudo activar la integridad referencial de SQLite.');
  }
  const violation = await db.getFirstAsync('PRAGMA foreign_key_check');
  if (violation) {
    throw new Error('La base contiene referencias inválidas. Se conservan los datos sin modificarlos.');
  }
}
