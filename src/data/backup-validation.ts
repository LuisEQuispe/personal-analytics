import type { SQLiteDatabase } from 'expo-sqlite';
import { DATABASE_VERSION, migrateDatabase } from './migrations';
import { BusinessError } from './errors';
import { BackupIntegrityError } from './recovery-policy';
import { validateMeasurement, type Measurement } from './measurements';

export type BackupDatabase = Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'execAsync' | 'runAsync' | 'withTransactionAsync'>;
export type BackupIdentity = { mode: 'normal' | 'demo'; target: string };
export const BACKUP_APP_ID = 0x50414131;
export const BACKUP_APP_VERSION = '1.0.4';
export const BACKUP_META_SQL = `CREATE TABLE app_backup (
  id INTEGER PRIMARY KEY CHECK (id = 1), format INTEGER NOT NULL CHECK (format = 1),
  app TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('normal', 'demo')),
  target TEXT NOT NULL, created_at TEXT NOT NULL, app_version TEXT NOT NULL,
  schema_version INTEGER NOT NULL)`;
type Manifest = { id: number; format: number; app: string; mode: string; target: string; created_at: string; app_version: string; schema_version: number };
type SchemaRow = { type: string; name: string; tbl_name: string; sql: string };
const schemaSql = "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT GLOB 'sqlite_*' ORDER BY type, name";
const normalize = (sql: string) => sql.replace(/\s+/g, ' ').trim();
function reject(message: string): never { throw new BusinessError(message); }

export async function stampBackup(db: BackupDatabase, identity: BackupIdentity, createdAt: string) {
  await db.execAsync(`PRAGMA application_id = ${BACKUP_APP_ID};`);
  await db.execAsync(`DROP TABLE IF EXISTS app_backup; ${BACKUP_META_SQL};`);
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  await db.runAsync('INSERT INTO app_backup VALUES (1, 1, ?, ?, ?, ?, ?, ?)',
    'personal-analytics-app', identity.mode, identity.target, createdAt, BACKUP_APP_VERSION, version!.user_version);
}

/** Validate only isolated copies. The reference is a new empty, trusted database. */
export async function validateBackup(db: BackupDatabase, reference: BackupDatabase, identity: BackupIdentity): Promise<Manifest> {
  await db.execAsync('PRAGMA trusted_schema = OFF; PRAGMA foreign_keys = ON;');
  const appId = await db.getFirstAsync<{ application_id: number }>('PRAGMA application_id');
  if (appId?.application_id !== BACKUP_APP_ID) reject('El archivo no es un respaldo identificado de esta aplicación.');
  const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version;
  if (!version || version > DATABASE_VERSION) reject('Versión de esquema no compatible (vacía o futura).');
  const objects = await db.getAllAsync<SchemaRow>(schemaSql);
  const manifestSchema = objects.find(row => row.name === 'app_backup');
  if (manifestSchema?.type !== 'table' || normalize(manifestSchema.sql) !== normalize(BACKUP_META_SQL)) reject('Identificación de respaldo no válida.');
  const manifests = await db.getAllAsync<Manifest>('SELECT * FROM app_backup');
  const manifest = manifests[0];
  if (manifests.length !== 1 || manifest.id !== 1 || manifest.format !== 1 || manifest.app !== 'personal-analytics-app'
    || manifest.mode !== identity.mode || manifest.target !== identity.target) reject('Respaldo ajeno a esta aplicación o base de datos.');
  if (manifest.schema_version !== version || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(manifest.created_at)
    || !Number.isFinite(Date.parse(manifest.created_at)) || !/^\d+\.\d+\.\d+$/.test(manifest.app_version)) reject('Metadatos de respaldo inválidos.');
  if (new Date(manifest.created_at).toISOString() !== manifest.created_at) reject('Fecha de respaldo inválida.');
  const suppliedVersion = manifest.app_version.split('.').map(Number);
  const supportedVersion = BACKUP_APP_VERSION.split('.').map(Number);
  for (let index = 0; index < 3; index++) {
    if (suppliedVersion[index] > supportedVersion[index]) reject('El respaldo pertenece a una versión futura de la aplicación.');
    if (suppliedVersion[index] < supportedVersion[index]) break;
  }
  await migrateDatabase(reference, version);
  const expected = await reference.getAllAsync<SchemaRow>(schemaSql);
  const actual = objects.filter(row => row.name !== 'app_backup' && row.name !== 'demo_fixture');
  if (actual.length !== expected.length || actual.some((row, index) => row.type !== expected[index].type
    || row.name !== expected[index].name || row.tbl_name !== expected[index].tbl_name
    || normalize(row.sql) !== normalize(expected[index].sql))) reject('La estructura, índices o restricciones no corresponden a esta versión.');
  const demo = objects.find(row => row.name === 'demo_fixture');
  if (identity.mode === 'normal' && demo) reject('El respaldo pertenece a otra base de datos.');
  if (identity.mode === 'demo') {
    if (!demo || demo.type !== 'table' || normalize(demo.sql) !== 'CREATE TABLE demo_fixture(id INTEGER PRIMARY KEY CHECK(id = 1), identity TEXT NOT NULL)') reject('Identidad DEMO ausente o inválida.');
    const markers = await db.getAllAsync<{ id: number; identity: string }>('SELECT * FROM demo_fixture');
    if (markers.length !== 1 || markers[0].id !== 1 || markers[0].identity !== identity.target) reject('La identidad de la fixture DEMO no coincide.');
  }
  const integrity = await db.getAllAsync<{ integrity_check: string }>('PRAGMA integrity_check');
  if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') throw new BackupIntegrityError('El respaldo no supera la comprobación de integridad.');
  if ((await db.getAllAsync('PRAGMA foreign_key_check')).length) throw new BackupIntegrityError('El respaldo contiene referencias inválidas.');
  // integrity_check verifies CHECK/UNIQUE/NOT NULL; cross-row business constraints need explicit reads.
  if (version >= 3 && await db.getFirstAsync(`SELECT 1 FROM habit_schedules a JOIN habit_schedules b
    ON a.habit_id = b.habit_id AND a.id < b.id
    WHERE (a.valid_until IS NULL OR b.valid_from < a.valid_until)
      AND (b.valid_until IS NULL OR a.valid_from < b.valid_until) LIMIT 1`)) reject('El respaldo contiene frecuencias solapadas.');
  if (version >= 6 && await db.getFirstAsync(`SELECT 1 FROM habit_inactive_periods a JOIN habit_inactive_periods b
    ON a.habit_id=b.habit_id AND a.id<b.id WHERE a.valid_from<b.valid_until AND b.valid_from<a.valid_until LIMIT 1`)) reject('El respaldo contiene períodos de inactividad solapados.');
  if (version >= 5 && await db.getFirstAsync(`SELECT 1 FROM habit_entries e JOIN habits h ON h.id = e.habit_id
    WHERE e.kind <> h.kind OR e.unit IS NOT h.unit LIMIT 1`)) reject('El respaldo contiene tipos o unidades históricos incompatibles.');
  if (version >= 7) {
    for (const item of await db.getAllAsync<Measurement>('SELECT kind, unit FROM habits UNION SELECT kind, unit FROM habit_entries')) {
      validateMeasurement(item);
    }
  }
  if (version >= 2) {
    for (const row of await db.getAllAsync<{ name: string; name_key: string }>('SELECT name, name_key FROM categories')) {
      if (row.name !== row.name.trim().normalize('NFKC') || row.name_key !== row.name.toLowerCase()) reject('Claves de categorías incoherentes.');
    }
    for (const row of await db.getAllAsync<{ title: string; title_key: string }>('SELECT title, title_key FROM habits')) {
      if (row.title !== row.title.trim().normalize('NFKC') || row.title_key !== row.title.toLowerCase()) reject('Claves de hábitos incoherentes.');
    }
  }
  return manifest;
}

export async function upgradeBackupCopy(db: BackupDatabase, identity: BackupIdentity, verify: () => Promise<Manifest>) {
  const manifest = await verify();
  await migrateDatabase(db);
  await stampBackup(db, identity, manifest.created_at);
  await verify();
  const entries = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM habit_entries');
  return { createdAt: manifest.created_at, sourceVersion: manifest.schema_version, entries: entries!.n };
}
