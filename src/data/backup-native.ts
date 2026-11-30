import { sqliteFileUri } from './sqlite-file-uri';
import type { SQLiteDatabase } from 'expo-sqlite';
import { databaseTarget } from './database-target';
import { DATABASE_VERSION, migrateDatabase } from './migrations';
import { configureConnection } from './connection';
import { stampBackup, validateBackup, upgradeBackupCopy, type BackupIdentity } from './backup-validation';
import { initializeControl, readPointer, commitPointer, validGeneration } from './backup-control';
import { BusinessError } from './errors';
import { recoverGeneration } from './recover-generation';
import { reportRecovery } from './recovery-notice';
import { MissingGenerationError, canRecoverGeneration, mayCreateOriginal, assertEstablishedSchema } from './recovery-policy';
export { getRecoveryNotice } from './recovery-notice';

let sequence = 0;
export function backupIdentity(): BackupIdentity {
  const target = databaseTarget(process.env.EXPO_PUBLIC_DEMO);
  return { mode: target.demo ? 'demo' : 'normal', target: target.name };
}
export function backupName(kind: 'backup' | 'candidate' | 'preventive') {
  return `paa-${backupIdentity().mode}-${kind}-v${DATABASE_VERSION}-${new Date().toISOString().replaceAll(':', '-')}-${sequence++}.db`;
}
export async function openExisting(name: string) {
  const SQLite = await import('expo-sqlite');
  const { File } = await import('expo-file-system');
  if (!validGeneration(name, backupIdentity().target)) throw new Error('Nombre de generación no permitido.');
  if (!new File(sqliteFileUri(SQLite.defaultDatabaseDirectory), name).exists) throw new MissingGenerationError('No se encuentra el archivo de datos. Se conservan las otras copias.');
  return SQLite.openDatabaseAsync(name, { useNewConnection: true });
}
export async function verify(db: SQLiteDatabase) {
  const { openDatabaseAsync } = await import('expo-sqlite');
  const reference = await openDatabaseAsync(':memory:', { useNewConnection: true });
  try { return await validateBackup(db, reference, backupIdentity()); }
  finally { await reference.closeAsync(); }
}
export async function openControl() {
  const { openDatabaseAsync } = await import('expo-sqlite');
  const identity = backupIdentity();
  const db = await openDatabaseAsync(`${identity.target}.control.db`, { useNewConnection: true });
  try { await initializeControl(db, identity.target); return db; }
  catch (cause) { await db.closeAsync(); throw cause; }
}
export async function snapshot(source: SQLiteDatabase, kind: 'backup' | 'preventive' | 'candidate') {
  const SQLite = await import('expo-sqlite');
  const { File } = await import('expo-file-system');
  const name = backupName(kind);
  if (new File(sqliteFileUri(SQLite.defaultDatabaseDirectory), name).exists) throw new Error('El nombre de respaldo ya existe. Reintenta.');
  const db = await SQLite.openDatabaseAsync(name, { useNewConnection: true });
  try {
    await db.execAsync('PRAGMA synchronous = FULL;');
    await SQLite.backupDatabaseAsync({ sourceDatabase: source, destDatabase: db });
    await stampBackup(db, backupIdentity(), new Date().toISOString());
    await verify(db);
    // A shared backup must be a self-contained, closed file, not a WAL main-file copy.
    await db.execAsync('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;');
  } finally { await db.closeAsync(); }
  return name;
}

/** Called before exposing any native connection, including after a process restart. */
export async function openActiveGeneration(): Promise<SQLiteDatabase> {
  const SQLite = await import('expo-sqlite');
  const { File, Directory } = await import('expo-file-system');
  const identity = backupIdentity();
  const controlExists = new File(sqliteFileUri(SQLite.defaultDatabaseDirectory), `${identity.target}.control.db`).exists;
  const originalExists = new File(sqliteFileUri(SQLite.defaultDatabaseDirectory), identity.target).exists;
  const directory = new Directory(sqliteFileUri(SQLite.defaultDatabaseDirectory));
  const hasGenerations = !controlExists && directory.exists
    && directory.list().some(file => file.name.startsWith(`paa-${identity.mode}-`));
  const createOriginal = mayCreateOriginal(controlExists, originalExists, hasGenerations);
  if (!controlExists) {
    // Finish initialization before control exists. A crash cannot turn an established zero-length file into a new dataset.
    const first = createOriginal ? await SQLite.openDatabaseAsync(identity.target, { useNewConnection: true }) : await openExisting(identity.target);
    try { await configureConnection(first); await migrateDatabase(first); }
    finally { await first.closeAsync(); }
  }
  const control = await openControl();
  try {
    const pointer = await readPointer(control, backupIdentity().target);
    let active: SQLiteDatabase | undefined;
    try {
      active = await openExisting(pointer.active);
      const version = await active.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      assertEstablishedSchema(version?.user_version);
      // A downgrade must never silently fall back to older data.
      if ((version?.user_version ?? 0) > DATABASE_VERSION) {
        await active.closeAsync(); active = undefined;
        throw new BusinessError('La base activa pertenece a una versión futura; utiliza la versión correspondiente.');
      }
      if (pointer.active !== identity.target) await verify(active);
      return active;
    } catch (cause) {
      if (active) await active.closeAsync();
      if (!pointer.preventive || !canRecoverGeneration(cause)) throw cause;
      console.error('[restore:recover-generation]', cause);
      const preventive = pointer.preventive;
      const db = await recoverGeneration({
        openPreventive: () => openExisting(preventive),
        verify: async db => { await verify(db); },
        snapshot: db => snapshot(db, 'candidate'),
        close: db => db.closeAsync(), open: openExisting,
        commit: name => commitPointer(control, name, preventive),
      });
      reportRecovery('Se recuperó la copia preventiva tras un fallo de apertura. Los archivos anteriores se conservaron. Revisa tus datos antes de continuar.');
      return db;
    }
  } finally { await control.closeAsync(); }
}

export type PreparedBackup = { name: string; createdAt: string; sourceVersion: number; entries: number };
const prepared = new Set<string>();
export async function pickBackup(): Promise<PreparedBackup | null> {
  const { File } = await import('expo-file-system');
  const SQLite = await import('expo-sqlite');
  const selected = await File.pickFileAsync();
  if (selected.canceled) return null;
  const name = backupName('candidate');
  const copy = new File(sqliteFileUri(SQLite.defaultDatabaseDirectory), name);
  if (copy.exists) throw new Error('Ya existe una copia temporal con ese nombre.');
  // Copy only the selected external artifact, never the open active database or its WAL.
  await selected.result.copy(copy);
  const db = await openExisting(name);
  try {
    await db.execAsync('PRAGMA synchronous = FULL;');
    const summary = await upgradeBackupCopy(db, backupIdentity(), () => verify(db));
    await db.execAsync('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;');
    prepared.add(name);
    return { name, ...summary };
  } finally { await db.closeAsync(); }
}
export function assertPrepared(name: string) {
  if (!prepared.has(name)) throw new BusinessError('Selecciona y valida de nuevo el respaldo antes de confirmar.');
}
export function consumePrepared(name: string) { prepared.delete(name); }
export async function shareBackup(name: string) {
  const Sharing = await import('expo-sharing');
  const { defaultDatabaseDirectory } = await import('expo-sqlite');
  const { File } = await import('expo-file-system');
  if (!await Sharing.isAvailableAsync()) throw new BusinessError('No hay un destino para compartir archivos en este dispositivo.');
  await Sharing.shareAsync(new File(sqliteFileUri(defaultDatabaseDirectory), name).uri,
    { mimeType: 'application/octet-stream', dialogTitle: 'Compartir respaldo SQLite', UTI: 'public.database' });
}

export async function saveBackupFile(name: string, directory: import('expo-file-system').Directory) {
  const db = await openExisting(name);
  try { await verify(db); } finally { await db.closeAsync(); }
  const { File } = await import('expo-file-system');
  const SQLite = await import('expo-sqlite');
  const { saveFile } = await import('../services/save-file');
  return saveFile(new File(sqliteFileUri(SQLite.defaultDatabaseDirectory), name), 'application/octet-stream', directory);
}
