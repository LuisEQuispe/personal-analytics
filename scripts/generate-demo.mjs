import { closeSync, mkdirSync, openSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';
import { adapt, loadDataModule } from './lib/sqlite-tools.mjs';

const { DEFAULT_DEMO, demoDatabaseName, demoDates, seedDemo } = await loadDataModule('demo');
const { configureConnection } = await loadDataModule('connection');
const { migrateDatabase } = await loadDataModule('migrations');
const { listHistory, listRecordedDates } = await loadDataModule('history');

const config = { ...DEFAULT_DEMO };
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 2) {
  const [key, value] = args.slice(index, index + 2);
  if (value === undefined || !['--end', '--seed', '--habits'].includes(key)) {
    throw new Error('Uso: npm.cmd run demo:generate -- --end YYYY-MM-DD --seed 221 --habits 24');
  }
  if (key === '--end') config.endDate = value;
  else config[key === '--seed' ? 'seed' : 'habits'] = Number(value);
}
const name = demoDatabaseName(config); // Validate before creating any file.
const directory = new URL('../.demo/', import.meta.url);
mkdirSync(directory, { recursive: true });
const filename = fileURLToPath(new URL(name, directory));
// Exclusive creation: no arbitrary path option, replacement, deletion or reset.
try { closeSync(openSync(filename, 'wx')); }
catch (cause) {
  if (cause.code === 'EEXIST') throw new Error(`La demo ya existe: ${filename}. Se conserva; utiliza otra semilla para un archivo nuevo.`);
  throw cause;
}
const sqlite = new DatabaseSync(filename);
try {
  const db = adapt(sqlite);
  await configureConnection(db); await migrateDatabase(db);
  const started = performance.now();
  await seedDemo(db, config);
  const populated = performance.now();
  await migrateDatabase(db); // Idempotency with populated data.
  const dates = demoDates(config);
  let rows = 0;
  const queryStarted = performance.now();
  for (const date of dates) rows += (await listHistory(db, date, config.endDate)).length;
  await listRecordedDates(db, dates[89].slice(0, 7) + '-01', dates[89], config.endDate);
  const queryMs = performance.now() - queryStarted;
  const count = sqlite.prepare('SELECT count(*) AS n FROM habit_entries').get().n;
  const archived = sqlite.prepare('SELECT count(*) AS n FROM habits WHERE archived_at IS NOT NULL').get().n;
  const frequencies = sqlite.prepare('SELECT count(*) AS n FROM habit_schedules').get().n;
  const integrity = sqlite.prepare('PRAGMA integrity_check').get().integrity_check;
  const measurements = sqlite.prepare(`SELECT kind, unit, count(*) AS entries,
    count(value) AS withValue, count(CASE WHEN value = 0 THEN 1 END) AS zeros
    FROM habit_entries GROUP BY kind, unit ORDER BY kind, unit`).all();
  if (integrity !== 'ok' || sqlite.prepare('PRAGMA foreign_key_check').get()) throw new Error('La demo no supera la integridad.');
  console.log(JSON.stringify({ filename, ...config, from: dates[0], days: 90, categories: 3,
    entries: count, archived, frequencies, historyRows: rows, measurements, integrity,
    seedMs: Math.round(populated - started), history90DaysMs: Math.round(queryMs) }, null, 2));
} finally { sqlite.close(); }
