import type { SQLiteDatabase } from 'expo-sqlite';
import { nextLocalDate, validateLocalDate, weekday } from './dates';

export type DemoConfig = { endDate: string; seed: number; habits: number; version?: 1 | 2 };
export const DEFAULT_DEMO: DemoConfig = { endDate: '2026-11-27', seed: 221, habits: 24, version: 2 };
type Database = Pick<SQLiteDatabase, 'getFirstAsync' | 'getAllAsync' | 'execAsync' | 'runAsync' | 'withTransactionAsync'>;

export function demoDates(config: DemoConfig): string[] {
  validateLocalDate(config.endDate);
  if (!Number.isInteger(config.seed) || config.seed < 1 || config.seed > 2147483647
    || !Number.isInteger(config.habits) || config.habits < 6 || config.habits > 240
    || ![1, 2].includes(config.version ?? 2)) {
    throw new Error('Demo: semilla 1–2147483647 y entre 6 y 240 hábitos.');
  }
  const start = new Date(`${config.endDate}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 89);
  const first = start.toISOString().slice(0, 10);
  validateLocalDate(first);
  const dates = [first];
  while (dates.length < 90) dates.push(nextLocalDate(dates[dates.length - 1]));
  return dates;
}

export function demoDatabaseName(config: DemoConfig): string {
  demoDates(config);
  return `personal-analytics-demo-v${config.version ?? 2}-${config.endDate.replaceAll('-', '')}-${config.seed}-${config.habits}.db`;
}

/** Only a verified demo file may be seeded. Never delete/reset an existing dataset. */
export async function seedDemo(db: Database, config: DemoConfig): Promise<boolean> {
  const dates = demoDates(config);
  const expected = demoDatabaseName(config);
  const files = await db.getAllAsync<{ name: string; file: string }>('PRAGMA database_list');
  const actual = files.find((file) => file.name === 'main')?.file.split(/[\\/]/).pop();
  if (actual !== expected) throw new Error('Demo: conexión no autorizada para datos ficticios. Se conserva sin cambios.');
  const marker = await db.getFirstAsync("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'demo_fixture'");
  if (marker) {
    const fixture = await db.getFirstAsync<{ identity: string }>('SELECT identity FROM demo_fixture WHERE id = 1');
    if (fixture?.identity !== expected) throw new Error('Demo: identidad de datos incompatible; no se sobrescribe.');
    return false;
  }
  let state = config.seed >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
  const names = ['[DEMO] Bienestar', '[DEMO] Aprendizaje', '[DEMO] Rutina'];
  const categoryName = (category: number, day: number) => category === 2 && day < 45 ? '[DEMO] Estudio' : names[category - 1];
  const stamp = (date: string) => `${date}T12:00:00.000Z`;
  await db.withTransactionAsync(async () => {
    const occupied = await db.getFirstAsync<{ n: number }>(`SELECT
      (SELECT count(*) FROM activities) + (SELECT count(*) FROM categories) +
      (SELECT count(*) FROM habits) + (SELECT count(*) FROM habit_entries) + (SELECT count(*) FROM habit_schedules) AS n`);
    if (occupied?.n !== 0) throw new Error('Demo: la base no está vacía. No se modifica ni se mezcla con datos existentes.');
    await db.execAsync('CREATE TABLE demo_fixture(id INTEGER PRIMARY KEY CHECK(id = 1), identity TEXT NOT NULL);');
    for (let category = 1; category <= 3; category++) {
      const name = names[category - 1];
      await db.runAsync('INSERT INTO categories(id, name, name_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        category, name, name.toLowerCase(), stamp(dates[0]), stamp(dates[category === 2 ? 45 : 0]));
    }
    for (let index = 0; index < config.habits; index++) {
      const id = index + 1;
      const created = index % 5 * 3;
      const archived = index % 6 === 5 ? 60 + index % 7 : null;
      const renamed = index % 4 === 0;
      const changed = index > 0 && index % 3 === 0;
      const originalCategory = index % 3 + 1;
      const currentCategory = renamed ? originalCategory % 3 + 1 : originalCategory;
      const originalTitle = `[DEMO] Hábito ${String(id).padStart(3, '0')}`;
      const currentTitle = originalTitle + (renamed ? ' revisado' : '');
      const initialMask = [127, 62, 65][index % 3];
      const kind = config.version === 1 ? 'boolean' : (['boolean', 'quantity', 'duration'] as const)[Math.floor(index / 3) % 3];
      const unit = kind === 'boolean' ? null : kind === 'duration' ? 's'
        : ['count', 'ml', 'km', 'pages', 'steps'][index % 5];
      await db.runAsync(`INSERT INTO habits(id, category_id, title, title_key, created_at, updated_at,
        archived_at, created_local_date, archived_local_date, kind, unit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, currentCategory, currentTitle, currentTitle.toLowerCase(), stamp(dates[created]),
      stamp(dates[archived ?? (renamed || changed ? 45 : created)]), archived === null ? null : stamp(dates[archived]),
      dates[created], archived === null ? null : dates[archived], kind, unit);
      await db.runAsync('INSERT INTO habit_schedules(habit_id, valid_from, valid_until, weekdays) VALUES (?, ?, ?, ?)',
        id, dates[created], changed ? dates[45] : null, initialMask);
      if (changed) await db.runAsync('INSERT INTO habit_schedules(habit_id, valid_from, weekdays) VALUES (?, ?, ?)', id, dates[45], 42);
      for (let day = created; day <= (archived ?? 89); day++) {
        const mask = changed && day >= 45 ? 42 : initialMask;
        if (!(mask & (1 << weekday(dates[day])))) continue;
        const sample = random();
        if (index !== 0 && sample % 5 === 0) continue; // Absence stays absence.
        const category = renamed && day >= 45 ? currentCategory : originalCategory;
        const title = renamed && day >= 45 ? currentTitle : originalTitle;
        // Derive values from the same sample: status/frequency fixture stays unchanged.
        const value = kind === 'boolean' || sample % 7 === 0 ? null : sample % 11 === 0 ? 0
          : kind === 'quantity' ? (sample % 5000) * 100 : (sample % 120) * 60 + sample % 60;
        await db.runAsync(`INSERT INTO habit_entries(habit_id, local_date, completed, habit_title,
          category_id, category_name, created_at, updated_at, kind, unit, value) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, dates[day], sample % 3 === 0 ? 0 : 1, title, category, categoryName(category, day), stamp(dates[day]), stamp(dates[day]), kind, unit, value);
      }
    }
    if (await db.getFirstAsync('PRAGMA foreign_key_check')) throw new Error('Demo: integridad referencial inválida.');
    const integrity = await db.getFirstAsync<{ integrity_check: string }>('PRAGMA integrity_check');
    if (integrity?.integrity_check !== 'ok') throw new Error('Demo: SQLite no superó integrity_check.');
    await db.runAsync('INSERT INTO demo_fixture(id, identity) VALUES (1, ?)', expected);
  });
  return true;
}
