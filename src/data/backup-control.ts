import type { BackupDatabase } from './backup-validation';

export type BackupPointer = { active: string; preventive: string | null };
// Only generated basenames can be read from the control database. No URI/path from imported files.
export function validGeneration(name: string, original: string) {
  const mode = original === 'personal-analytics.db' ? 'normal'
    : /^personal-analytics-demo-v\d+-\d{8}-\d+-\d+\.db$/.test(original) ? 'demo' : null;
  if (!mode) return false;
  return name === original || new RegExp(`^paa-${mode}-(candidate|preventive|backup)-v\\d+-[0-9TZ.-]+-\\d+\\.db$`).test(name);
}
export async function initializeControl(db: BackupDatabase, original: string) {
  await db.execAsync(`PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS active_generation(id INTEGER PRIMARY KEY CHECK(id = 1), active TEXT NOT NULL, preventive TEXT);`);
  await db.runAsync('INSERT OR IGNORE INTO active_generation VALUES (1, ?, NULL)', original);
}
export async function readPointer(db: BackupDatabase, original: string): Promise<BackupPointer> {
  const rows = await db.getAllAsync<BackupPointer>('SELECT active, preventive FROM active_generation');
  if (rows.length !== 1 || !validGeneration(rows[0].active, original)
    || (rows[0].preventive !== null && !validGeneration(rows[0].preventive, original))) throw new Error('Registro de recuperación inválido. No se abrirá otra base.');
  return rows[0];
}
export async function commitPointer(db: BackupDatabase, active: string, preventive: string) {
  await db.withTransactionAsync(async () => {
    const result = await db.runAsync('UPDATE active_generation SET active = ?, preventive = ? WHERE id = 1', active, preventive);
    if (result.changes !== 1) throw new Error('No se pudo confirmar la generación restaurada.');
  });
}
