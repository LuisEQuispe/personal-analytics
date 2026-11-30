import { withDataAccess } from './habits';
import { notifyChanges, advanceDataRevision } from './changes';
import { getRawDatabase, publishDatabase, closeActiveDatabase, retryDatabaseAfterMaintenanceFailure } from './database';
import { backupIdentity, snapshot, verify, openExisting, openControl, assertPrepared, consumePrepared, saveBackupFile } from './backup-native';
import { pickSaveDirectory } from '../services/save-file';
import { readPointer, commitPointer } from './backup-control';
import { restoreGeneration } from './restore-generation';
import { configureConnection } from './connection';
import { BusinessError } from './errors';

export const createBackup = () => withDataAccess(async () => snapshot(await getRawDatabase(), 'backup'));
export async function saveBackupExternally() {
  // Cancel before snapshotting: no new private generations/copies on cancelled folder selection.
  const directory = await pickSaveDirectory();
  if (!directory) return { status: 'cancelled' } as const;
  return saveBackupFile(await createBackup(), directory);
}
export const getPreventiveBackup = () => withDataAccess(async () => {
  await getRawDatabase();
  const control = await openControl();
  try {
    const pointer = await readPointer(control, backupIdentity().target);
    if (!pointer.preventive) throw new BusinessError('Todavía no existe una copia preventiva de una restauración.');
    const db = await openExisting(pointer.preventive);
    try { await verify(db); } finally { await db.closeAsync(); }
    return pointer.preventive;
  } finally { await control.closeAsync(); }
});
export async function restoreBackup(name: string) {
  const preventive = await withDataAccess(async () => {
    assertPrepared(name);
    // Revalidate under the data lock immediately before any active-connection maintenance.
    const candidate = await openExisting(name);
    try { await verify(candidate); } finally { await candidate.closeAsync(); }
    await getRawDatabase();
    const control = await openControl();
    try {
      const result = await restoreGeneration({
        readPointer: () => readPointer(control, backupIdentity().target),
        createPreventive: async () => snapshot(await getRawDatabase(), 'preventive'),
        closeCurrent: closeActiveDatabase,
        open: async file => { const db = await openExisting(file); try { await configureConnection(db); return db; } catch (error) { await db.closeAsync(); throw error; } },
        validate: async db => { await verify(db); },
        close: db => db.closeAsync(),
        commitPointer: (active, backup) => commitPointer(control, active, backup),
        publish: publishDatabase,
      }, name);
      advanceDataRevision();
      return result;
    } catch (cause) { retryDatabaseAfterMaintenanceFailure(); throw cause; }
    finally { await control.closeAsync().catch(cause => console.error('[restore:control-close]', cause)); }
  });
  consumePrepared(name);
  notifyChanges();
  return preventive;
}
