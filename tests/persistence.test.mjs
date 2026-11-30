import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';

function cleanTestDirectory(directory) {
  // Only these tests' direct children of the configured temp directory are eligible.
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
  assert.match(basename(directory), /^personal-analytics-(test|habits)-/);
  rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
}

const { migrateDatabase, DATABASE_VERSION } = await loadDataModule('migrations');
const { configureConnection } = await loadDataModule('connection');
const { createActivity, listActivities, setActivityCompleted } = await loadDataModule('activities');

test('activities and migration survive closing and reopening the SQLite file', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'personal-analytics-test-'));
  const filename = join(directory, 'activities.db');
  let sqlite = new DatabaseSync(filename);
  try {
    let db = adapt(sqlite);
    await configureConnection(db);
    await migrateDatabase(db);
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, DATABASE_VERSION);
    assert.deepEqual(await listActivities(db), []);
    const title = "Leer 'SQL'; DROP TABLE activities; -- 🧪";
    await createActivity(db, `  ${title}  `);
    let [activity] = await listActivities(db);
    assert.equal(activity.title, title);
    assert.equal(activity.completed, false);
    assert.ok(Number.isFinite(Date.parse(activity.createdAt)));
    await setActivityCompleted(db, activity.id, true);

    sqlite.close();
    sqlite = new DatabaseSync(filename);
    db = adapt(sqlite);
    await configureConnection(db);
    await migrateDatabase(db); // Idempotent: must preserve the existing row.
    [activity] = await listActivities(db);
    assert.equal(activity.title, title);
    assert.equal(activity.completed, true);
    await setActivityCompleted(db, activity.id, false);
    await createActivity(db, 'Caminar 15 minutos');

    sqlite.close();
    sqlite = new DatabaseSync(filename);
    await configureConnection(adapt(sqlite));
    assert.equal(sqlite.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    const rows = await listActivities(adapt(sqlite));
    assert.equal(rows.length, 2);
    assert.equal(rows[0].title, 'Caminar 15 minutos');
    assert.equal(rows[1].completed, false);
  } finally {
    sqlite.close();
    cleanTestDirectory(directory);
  }
});

test('rejects invalid input and missing activities without changing saved data', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const db = adapt(sqlite);
    await migrateDatabase(db);
    await assert.rejects(createActivity(db, '   '));
    await assert.rejects(createActivity(db, 'x'.repeat(121)));
    await assert.rejects(setActivityCompleted(db, 999, true));
    await assert.rejects(db.runAsync('INSERT INTO activities (title, completed) VALUES (?, ?)', 'Ejemplo', 2));
    assert.deepEqual(await listActivities(db), []);
  } finally {
    sqlite.close();
  }
});

test('rolls back a failed migration and refuses a newer schema', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const db = adapt(sqlite);
    const failingDb = {
      ...db,
      async execAsync(sql) {
        if (sql.includes('CREATE TABLE activities')) {
          sqlite.exec(sql.split('PRAGMA user_version')[0]);
          throw new Error('Simulated migration failure');
        }
        return db.execAsync(sql);
      },
    };
    await assert.rejects(migrateDatabase(failingDb));
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 0);
    assert.equal(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'activities'"), null);
    await migrateDatabase(db); // Recovery after rollback.
    await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION + 1}`);
    await assert.rejects(migrateDatabase(db), /más reciente/);
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, DATABASE_VERSION + 1);
  } finally {
    sqlite.close();
  }
});

const habits = await loadDataModule('habits');
const dates = await loadDataModule('dates');

async function withHabits(task) {
  const sqlite = new DatabaseSync(':memory:');
  const db = adapt(sqlite);
  try {
    await configureConnection(db); await migrateDatabase(db);
    await habits.saveCategory(db, 'Bienestar');
    const [category] = await habits.listCategories(db);
    await habits.saveHabit(db, 'Caminar', category.id, undefined, 127, '2026-11-27');
    const [habit] = await habits.listHabits(db);
    await task(db, sqlite, category, habit);
  } finally { sqlite.close(); }
}

test('daily entries distinguish missing, pending and done on independent dates', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    assert.equal((await habits.listDay(db, '2026-11-27'))[0].completed, null);
    await habits.setEntry(db, habit.id, '2026-11-27', false);
    await habits.setEntry(db, habit.id, '2026-11-28', true);
    assert.equal((await habits.listDay(db, '2026-11-27'))[0].completed, 0);
    assert.equal((await habits.listDay(db, '2026-11-28'))[0].completed, 1);
    assert.equal((await habits.listDay(db, '2026-11-29'))[0].completed, null);
    await habits.setEntry(db, habit.id, '2026-11-27', true);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM habit_entries').get().count, 2);
    const entry = sqlite.prepare('SELECT * FROM habit_entries LIMIT 1').get();
    assert.ok(entry.created_at.endsWith('Z'));
    await assert.rejects(db.runAsync(`INSERT INTO habit_entries
      (habit_id, local_date, completed, habit_title, category_id, category_name) VALUES (?, ?, ?, ?, ?, ?)`,
      habit.id, '2026-11-27', 0, 'Caminar', category.id, 'Bienestar'), /UNIQUE/);
  });
});

test('editing and archiving retain entries and original historical labels', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    await habits.setEntry(db, habit.id, '2026-11-27', true);
    const original = { ...sqlite.prepare('SELECT * FROM habit_entries').get() };
    await habits.saveCategory(db, 'Salud', category.id);
    await habits.saveCategory(db, 'Aprendizaje');
    const next = (await habits.listCategories(db)).find((item) => item.name === 'Aprendizaje');
    await habits.saveHabit(db, 'Leer', next.id, habit.id);
    assert.deepEqual({ ...sqlite.prepare('SELECT * FROM habit_entries').get() }, original);
    await habits.setEntry(db, habit.id, '2026-11-27', false);
    const edited = sqlite.prepare('SELECT * FROM habit_entries').get();
    assert.equal(edited.habit_title, 'Caminar'); assert.equal(edited.category_name, 'Bienestar');
    assert.equal(edited.category_id, category.id); assert.equal(edited.created_at, original.created_at);
    await habits.archiveHabit(db, habit.id);
    assert.deepEqual(await habits.listDay(db, '2026-11-27'), []);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM habit_entries').get().count, 1);
    assert.ok((await habits.listHabits(db))[0].archivedAt.endsWith('Z'));
    await assert.rejects(habits.setEntry(db, habit.id, '2026-11-28', true));
    await assert.rejects(habits.saveHabit(db, 'Renombrar', next.id, habit.id));
    await assert.rejects(db.runAsync('DELETE FROM habits WHERE id = ?', habit.id), /FOREIGN KEY/);
    await assert.rejects(db.runAsync('DELETE FROM categories WHERE id = ?', category.id), /FOREIGN KEY/);
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  });
});

test('rejects duplicate names, invalid references and invalid calendar dates', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    await assert.rejects(habits.saveCategory(db, ' BIENESTAR '), /Ya existe una categoría/);
    await assert.rejects(habits.saveHabit(db, ' CAMINAR ', category.id), /Ya existe un hábito/);
    await assert.rejects(habits.saveCategory(db, '   '));
    await assert.rejects(habits.saveHabit(db, 'Otro', 999), /FOREIGN KEY/);
    await assert.rejects(db.runAsync(`INSERT INTO habit_entries
      (habit_id, local_date, completed, habit_title, category_id, category_name) VALUES (?, ?, ?, ?, ?, ?)`,
      999, '2026-11-27', 1, 'Ausente', category.id, 'Bienestar'), /FOREIGN KEY/);
    await assert.rejects(habits.setEntry(db, 999, '2026-11-27', true));
    for (const date of ['2026-02-29', '2026-04-31', '0000-01-01', '2026-13-01', '27/11/2026']) {
      await assert.rejects(habits.setEntry(db, habit.id, date, true));
      await assert.rejects(db.runAsync(`INSERT INTO habit_entries
        (habit_id, local_date, completed, habit_title, category_id, category_name) VALUES (?, ?, ?, ?, ?, ?)`,
        habit.id, date, 1, 'Caminar', category.id, 'Bienestar'), /CHECK/);
    }
    dates.validateLocalDate('2024-02-29');
    await habits.saveCategory(db, 'Salud', category.id);
    assert.equal((await habits.listCategories(db))[0].name, 'Salud');
    await assert.rejects(habits.saveCategory(db, 'Ausente', 999));
  });
});

test('upgrades v1 incrementally without converting or altering legacy activities; rolls v2 back on failure', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const db = adapt(sqlite);
    await configureConnection(db);
    sqlite.exec(`CREATE TABLE activities (
      id INTEGER PRIMARY KEY NOT NULL, title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
      completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN(0,1)),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
      PRAGMA user_version = 1;`);
    await createActivity(db, 'Actividad ficticia conservada');
    const original = await listActivities(db);
    await assert.rejects(migrateDatabase({ ...db, async execAsync(sql) {
      if (sql.includes('CREATE TABLE categories')) {
        sqlite.exec(sql.split('CREATE TABLE habits')[0]);
        throw new Error('Simulated v2 failure');
      }
      return db.execAsync(sql);
    } }));
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 1);
    assert.equal(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'categories'"), null);
    assert.deepEqual(await listActivities(db), original);
    await migrateDatabase(db); await migrateDatabase(db);
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, DATABASE_VERSION);
    assert.deepEqual(await listActivities(db), original);
    assert.deepEqual(await habits.listHabits(db), []);
    assert.deepEqual(await habits.listCategories(db), []);
  } finally { sqlite.close(); }
});

test('uses local calendar dates across UTC midnight and DST changes', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'America/Lima';
    assert.equal(dates.localDate(new Date('2026-11-28T02:30:00Z')), '2026-11-27');
    process.env.TZ = 'America/New_York';
    assert.equal(dates.localDate(new Date('2026-03-08T06:59:00Z')), '2026-03-08');
    assert.equal(dates.localDate(new Date('2026-03-08T07:01:00Z')), '2026-03-08');
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});

test('persists categories, habits and dated entries across reopening a database file', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'personal-analytics-habits-'));
  const filename = join(directory, 'habits.db');
  let sqlite = new DatabaseSync(filename);
  try {
    let db = adapt(sqlite);
    await configureConnection(db); await migrateDatabase(db);
    await habits.saveCategory(db, 'Lectura');
    const [category] = await habits.listCategories(db);
    await habits.saveHabit(db, 'Leer', category.id, undefined, 127, '2026-11-27');
    const [habit] = await habits.listHabits(db);
    await habits.setEntry(db, habit.id, '2026-11-27', true);
    await habits.setEntry(db, habit.id, '2026-11-28', false);
    await habits.saveHabit(db, 'Leer', category.id, habit.id, 65, '2026-11-27');
    sqlite.close(); sqlite = new DatabaseSync(filename); db = adapt(sqlite);
    await configureConnection(db); await migrateDatabase(db);
    assert.equal((await habits.listCategories(db))[0].name, 'Lectura');
    assert.equal((await habits.listDay(db, '2026-11-27'))[0].completed, 1);
    assert.equal((await habits.listDay(db, '2026-11-28'))[0].completed, 0);
    assert.equal((await habits.listDay(db, '2026-11-29'))[0].completed, null);
    assert.deepEqual(await habits.listDay(db, '2026-11-30'), []);
    assert.equal((await schedules.scheduleAt(db, habit.id, '2026-11-27')).weekdays, 127);
    assert.equal((await schedules.scheduleAt(db, habit.id, '2026-11-28')).weekdays, 65);
  } finally {
    sqlite.close();
    cleanTestDirectory(directory);
  }
});

test('enables foreign keys and rejects orphan inserts and deletion of referenced rows', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const db = adapt(sqlite);
    sqlite.exec(`
      PRAGMA foreign_keys = OFF;
      CREATE TABLE parents (id INTEGER PRIMARY KEY);
      CREATE TABLE children (parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE RESTRICT);
      INSERT INTO parents VALUES (1);
      INSERT INTO children VALUES (1);
    `);
    await configureConnection(db);
    assert.equal(sqlite.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    await assert.rejects(db.runAsync('INSERT INTO children VALUES (?)', 999), /FOREIGN KEY/);
    await assert.rejects(db.runAsync('DELETE FROM parents WHERE id = ?', 1), /FOREIGN KEY/);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM children').get().count, 1);
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  } finally {
    sqlite.close();
  }
});

test('reports pre-existing orphan rows without deleting or repairing data', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(`
      PRAGMA foreign_keys = OFF;
      CREATE TABLE parents (id INTEGER PRIMARY KEY);
      CREATE TABLE children (parent_id INTEGER REFERENCES parents(id));
      INSERT INTO children VALUES (999);
    `);
    await assert.rejects(configureConnection(adapt(sqlite)), /referencias inválidas/);
    assert.equal(sqlite.prepare('SELECT parent_id FROM children').get().parent_id, 999);
  } finally {
    sqlite.close();
  }
});

test('refuses to continue when foreign key enforcement cannot be enabled', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec('PRAGMA foreign_keys = OFF; BEGIN');
    // SQLite ignores changing foreign_keys inside an active transaction.
    await assert.rejects(configureConnection(adapt(sqlite)), /No se pudo activar/);
    sqlite.exec('ROLLBACK');
  } finally {
    sqlite.close();
  }
});


test('expected duplicates retain their SQLite cause; unexpected failures propagate unchanged', async () => {
  const { BusinessError, rethrowDuplicate } = await loadDataModule('errors');
  await withHabits(async (db) => {
    await assert.rejects(habits.saveCategory(db, 'Bienestar'), (error) =>
      error instanceof BusinessError && /categoría/.test(error.message) && /UNIQUE/.test(error.cause.message));
  });
  const unexpected = new Error('disk I/O error');
  assert.throws(() => rethrowDuplicate(unexpected), (error) => error === unexpected);
  const otherConstraint = new Error('UNIQUE constraint failed: other_table.id');
  assert.throws(() => rethrowDuplicate(otherConstraint), (error) => error === otherConstraint);
});


const schedules = await loadDataModule('schedules');

test('weekly masks cover every weekday; unscheduled, missing, pending and done remain distinct', async () => {
  await withHabits(async (db, sqlite, category) => {
    for (let day = 0; day < 7; day++) {
      await habits.saveHabit(db, 'Día ' + day, category.id, undefined, 1 << day, '2026-11-22');
    }
    for (let offset = 0; offset < 7; offset++) {
      const date = '2026-11-' + (22 + offset);
      const rows = await habits.listDay(db, date);
      assert.equal(rows.filter(row => row.title.startsWith('Día')).length, 1);
      const row = rows.find(row => row.title === 'Día ' + offset);
      assert.equal(habits.dayState(row), 'Sin registro');
      await habits.setEntry(db, row.id, date, false);
      assert.equal(habits.dayState((await habits.listDay(db, date)).find(item => item.id === row.id)), 'Pendiente');
      await habits.setEntry(db, row.id, date, true);
      assert.equal(habits.dayState((await habits.listDay(db, date)).find(item => item.id === row.id)), 'Realizado');
      const other = (await habits.listHabits(db, date)).find(item => item.title === 'Día ' + ((offset + 1) % 7));
      assert.equal(habits.dayState(other), 'No programado');
      await assert.rejects(habits.setEntry(db, other.id, date, true), /no está programado/);
    }
    for (const mask of [0, -1, 128, 1.5, NaN]) {
      await assert.rejects(habits.saveHabit(db, 'Inválido', category.id, undefined, mask), /al menos un día/);
    }
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM habit_entries').get().n, 7);
  });
});

test('frequency changes start tomorrow; repeated edits replace only the not-yet-effective period', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    await habits.setEntry(db, habit.id, '2026-11-27', true); // Friday
    const original = { ...sqlite.prepare('SELECT * FROM habit_entries').get() };
    const edit = (mask, date = '2026-11-27') => habits.saveHabit(db, 'Caminar', category.id, habit.id, mask, date);
    await edit(2); // Monday only, effective Saturday
    assert.equal((await habits.listDay(db, '2026-11-27'))[0].completed, 1);
    assert.deepEqual(await habits.listDay(db, '2026-11-28'), []);
    assert.equal((await habits.listDay(db, '2026-11-30')).length, 1);
    const [today] = await habits.listHabits(db, '2026-11-27');
    assert.equal(today.weekdays, 127); assert.equal(today.nextWeekdays, 2); assert.equal(today.nextFrom, '2026-11-28');
    await edit(64); // replace tomorrow's pending choice with Saturday
    assert.equal((await habits.listDay(db, '2026-11-28')).length, 1);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM habit_schedules').get().n, 2);
    await edit(127); // cancel the pending restriction without changing today
    assert.equal((await habits.listDay(db, '2026-11-29')).length, 1);
    await edit(2);
    await edit(1, '2026-11-28'); // Sunday from the 29th
    assert.deepEqual(await habits.listDay(db, '2026-11-28'), []);
    assert.equal((await habits.listDay(db, '2026-11-29')).length, 1);
    assert.deepEqual(await habits.listDay(db, '2026-11-30'), []);
    assert.equal((await schedules.scheduleAt(db, habit.id, '2026-11-27')).weekdays, 127);
    assert.equal((await schedules.scheduleAt(db, habit.id, '2026-11-28')).weekdays, 2);
    assert.equal((await schedules.scheduleAt(db, habit.id, '2026-11-29')).weekdays, 1);
    await assert.rejects(edit(127, '2026-11-27'), /fecha del dispositivo/);
    assert.deepEqual({ ...sqlite.prepare('SELECT * FROM habit_entries').get() }, original);
    const periods = sqlite.prepare('SELECT * FROM habit_schedules ORDER BY valid_from').all();
    await habits.archiveHabit(db, habit.id);
    assert.deepEqual(sqlite.prepare('SELECT * FROM habit_schedules ORDER BY valid_from').all(), periods);
    assert.deepEqual({ ...sqlite.prepare('SELECT * FROM habit_entries').get() }, original);
  });
});

test('SQLite rejects overlapping periods, invalid dates, empty masks and orphan schedules', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    await habits.saveHabit(db, 'Caminar', category.id, habit.id, 2, '2026-11-27');
    const insert = (id, start, end, mask) => db.runAsync(
      'INSERT INTO habit_schedules(habit_id, valid_from, valid_until, weekdays) VALUES (?, ?, ?, ?)', id, start, end, mask);
    await assert.rejects(insert(habit.id, '2026-11-26', '2026-11-29', 1), /Overlapping/);
    await assert.rejects(db.runAsync('UPDATE habit_schedules SET valid_until = NULL WHERE habit_id = ? AND valid_from = ?', habit.id, '2026-11-27'), /Overlapping/);
    await assert.rejects(insert(999, '2026-11-01', null, 127), /FOREIGN KEY/);
    for (const [start, end, mask] of [['2026-02-30', '2026-03-01', 1], ['2026-11-26', '2026-11-26', 1], ['2026-11-26', '2026-02-30', 1], ['2026-11-25', '2026-11-26', 0], ['2026-11-25', '2026-11-26', 128]]) {
      await assert.rejects(insert(habit.id, start, end, mask), /CHECK/);
    }
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
    await assert.rejects(db.runAsync('DELETE FROM habits WHERE id = ?', habit.id), /FOREIGN KEY/);
  });
});

test('v2 to v3 migrates daily schedules including archived habits; rollback and re-run preserve all data', async () => {
  const sqlite = new DatabaseSync(':memory:'); const db = adapt(sqlite);
  try {
    await configureConnection(db);
    const stopAtV2 = { ...db, async execAsync(sql) {
      if (sql.includes('CREATE TABLE habit_schedules')) throw new Error('Stop at v2');
      return db.execAsync(sql);
    } };
    await assert.rejects(migrateDatabase(stopAtV2), /Stop at v2/);
    await db.runAsync('INSERT INTO categories(name, name_key) VALUES (?, ?)', 'Ejemplo', 'ejemplo');
    await db.runAsync('INSERT INTO habits(category_id, title, title_key) VALUES (1, ?, ?)', 'Legado', 'legado');
    await db.runAsync('INSERT INTO habits(category_id, title, title_key, archived_at) VALUES (1, ?, ?, ?)', 'Archivado', 'archivado', '2026-11-26T10:00:00Z');
    await db.runAsync('INSERT INTO habit_entries(habit_id, local_date, completed, habit_title, category_id, category_name) VALUES (1, ?, 1, ?, 1, ?)', '2020-01-01', 'Legado', 'Ejemplo');
    await createActivity(db, 'Conservada');
    const tables = ['activities', 'categories', 'habits', 'habit_entries'].map(table => ({ table, columns: sqlite.prepare('PRAGMA table_info(' + table + ')').all().map(column => column.name).join(', ') }));
    const snapshot = () => JSON.stringify(tables.map(({table, columns}) => sqlite.prepare('SELECT ' + columns + ' FROM ' + table).all()));
    const before = snapshot();
    await assert.rejects(migrateDatabase({ ...db, async execAsync(sql) {
      if (sql.includes('CREATE TABLE habit_schedules')) {
        sqlite.exec(sql.split('PRAGMA user_version = 3')[0]);
        throw new Error('Simulated v3 failure');
      }
      return db.execAsync(sql);
    } }), /Simulated/);
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 2);
    assert.equal(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'habit_schedules'"), null);
    assert.equal(snapshot(), before);
    await migrateDatabase(db); await migrateDatabase(db);
    assert.equal(snapshot(), before);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM habit_schedules WHERE weekdays = 127').get().n, 2);
    assert.equal((await habits.listDay(db, '2020-01-01'))[0].completed, 1);
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  } finally { sqlite.close(); }
});

test('failed frequency save rolls metadata back; writes from other hooks cannot join its transaction', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    const failSchedule = { ...db, async runAsync(sql, ...params) {
      if (sql.startsWith('INSERT INTO habit_schedules')) throw new Error('Simulated disk failure');
      return db.runAsync(sql, ...params);
    } };
    const operations = await Promise.allSettled([
      habits.saveHabit(failSchedule, 'No debe guardarse', category.id, habit.id, 2, '2026-11-27'),
      habits.saveCategory(db, 'Otra categoría'),
    ]);
    assert.equal(operations[0].status, 'rejected'); assert.equal(operations[1].status, 'fulfilled');
    assert.equal((await habits.listHabits(db))[0].title, 'Caminar');
    assert.equal((await schedules.scheduleAt(db, habit.id, '2026-11-28')).weekdays, 127);
    assert.equal((await habits.listCategories(db)).length, 2);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM habit_schedules').get().n, 1);
    await assert.rejects(habits.saveHabit(failSchedule, 'Nuevo', category.id, undefined, 2, '2026-11-27'), /Simulated/);
    assert.equal((await habits.listHabits(db)).length, 1);
  });
});

test('calendar next-day arithmetic handles month/year/leap/DST boundaries without timezone drift', () => {
  const previous = process.env.TZ;
  try {
    for (const zone of ['America/Lima', 'America/New_York', 'Pacific/Auckland']) {
      process.env.TZ = zone;
      for (const [date, next] of [['2026-12-31', '2027-01-01'], ['2024-02-28', '2024-02-29'], ['2024-02-29', '2024-03-01'], ['2026-03-08', '2026-03-09'], ['2026-11-01', '2026-11-02']]) {
        assert.equal(dates.nextLocalDate(date), next);
      }
      assert.equal(dates.weekday('2026-11-27'), 5);
    }
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});


const history = await loadDataModule('history');

test('history respects creation, archive day inclusive and versioned frequencies; queries never write', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    const at = date => history.listHistory(db, date, '2026-12-31');
    assert.deepEqual(await at('2026-11-26'), []);
    assert.equal(history.historyState((await at('2026-11-27'))[0]), 'Sin registro');
    await habits.setEntry(db, habit.id, '2026-11-27', false);
    await habits.saveHabit(db, 'Caminar', category.id, habit.id, 1, '2026-11-27'); // Sunday from 28th
    await habits.archiveHabit(db, habit.id, '2026-11-30');
    const before = sqlite.prepare('SELECT total_changes() AS n').get().n;
    assert.equal(history.historyState((await at('2026-11-27'))[0]), 'Pendiente');
    assert.equal(history.historyState((await at('2026-11-28'))[0]), 'No programado');
    assert.equal(history.historyState((await at('2026-11-29'))[0]), 'Sin registro');
    assert.equal(history.historyState((await at('2026-11-30'))[0]), 'No programado');
    assert.deepEqual(await at('2026-12-01'), []);
    assert.equal(sqlite.prepare('SELECT total_changes() AS n').get().n, before);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM habit_entries').get().n, 1);
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  });
});

test('historical entries keep exact names/categories; unrecorded days label current metadata explicitly', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    await habits.setEntry(db, habit.id, '2026-11-27', true);
    await habits.saveCategory(db, 'Nueva');
    const next = (await habits.listCategories(db)).find(row => row.name === 'Nueva');
    await habits.saveHabit(db, 'Nuevo título', next.id, habit.id);
    await habits.saveCategory(db, 'Nombre cambiado', category.id);
    const [recorded] = await history.listHistory(db, '2026-11-27', '2026-12-31');
    assert.equal(recorded.title, 'Caminar'); assert.equal(recorded.categoryName, 'Bienestar');
    assert.equal(recorded.categoryId, category.id); assert.equal(recorded.hasSnapshot, 1);
    assert.equal(history.historyState(recorded), 'Realizado');
    const [missing] = await history.listHistory(db, '2026-11-28', '2026-12-31');
    assert.equal(missing.title, 'Nuevo título'); assert.equal(missing.categoryName, 'Nueva');
    assert.equal(missing.hasSnapshot, 0); assert.equal(missing.completed, null);
    // A saved row remains evidence even if old/inconsistent lifecycle data disagrees.
    await db.runAsync('UPDATE habits SET created_local_date = ? WHERE id = ?', '2026-11-28', habit.id);
    assert.equal((await history.listHistory(db, '2026-11-27', '2026-12-31'))[0].completed, 1);
  });
});

test('v3 to v4 preserves unknown local dates, derives only real schedule creation and rolls back atomically', async () => {
  const sqlite = new DatabaseSync(':memory:'); const db = adapt(sqlite);
  try {
    await configureConnection(db);
    await assert.rejects(migrateDatabase({ ...db, async execAsync(sql) {
      if (sql.includes('ADD COLUMN created_local_date')) throw new Error('Stop at v3');
      return db.execAsync(sql);
    } }), /Stop at v3/);
    await db.runAsync('INSERT INTO categories(name, name_key) VALUES (?, ?)', 'Ejemplo', 'ejemplo');
    await db.runAsync('INSERT INTO habits(category_id, title, title_key) VALUES (1, ?, ?)', 'Legado', 'legado');
    await db.runAsync('INSERT INTO habits(category_id, title, title_key, archived_at) VALUES (1, ?, ?, ?)', 'Archivado', 'archivado', '2026-11-28T02:00:00Z');
    await db.runAsync('INSERT INTO habits(category_id, title, title_key) VALUES (1, ?, ?)', 'Con fecha', 'con fecha');
    await db.runAsync('INSERT INTO habit_schedules(habit_id, valid_from, weekdays) VALUES (1, ?, 127)', '0001-01-01');
    await db.runAsync('INSERT INTO habit_schedules(habit_id, valid_from, weekdays) VALUES (2, ?, 127)', '2026-11-27');
    await db.runAsync('INSERT INTO habit_schedules(habit_id, valid_from, weekdays) VALUES (3, ?, 127)', '2026-11-27');
    await db.runAsync('INSERT INTO habit_entries(habit_id, local_date, completed, habit_title, category_id, category_name) VALUES (1, ?, 1, ?, 1, ?)', '2026-11-27', 'Legado original', 'Ejemplo original');
    await assert.rejects(migrateDatabase({ ...db, async execAsync(sql) {
      if (sql.includes('ADD COLUMN created_local_date')) {
        sqlite.exec(sql.split('PRAGMA user_version = 4')[0]); throw new Error('Simulated v4 failure');
      }
      return db.execAsync(sql);
    } }), /Simulated/);
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 3);
    assert.equal(sqlite.prepare('PRAGMA table_info(habits)').all().some(row => row.name === 'created_local_date'), false);
    await migrateDatabase(db); await migrateDatabase(db);
    const rows = sqlite.prepare('SELECT * FROM habits ORDER BY id').all();
    assert.equal(rows[0].created_local_date, null); assert.equal(rows[1].archived_local_date, null);
    assert.equal(rows[2].created_local_date, '2026-11-27');
    assert.equal(await history.hasIncompleteHistory(db), true);
    assert.deepEqual(await history.listHistory(db, '2026-11-26', '2026-12-31'), []);
    const day = await history.listHistory(db, '2026-11-27', '2026-12-31');
    assert.equal(day.length, 2); assert.equal(day.find(row => row.id === 1).title, 'Legado original');
    assert.equal(day.some(row => row.id === 2), false); // unknown archive date: do not invent unrecorded days
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM habit_entries').get().n, 1);
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  } finally { sqlite.close(); }
});

test('calendar navigation handles boundaries, leap months and year 0001 without rolling over invalid dates', () => {
  assert.equal(dates.shiftDay('0001-01-01', -1), null);
  assert.equal(dates.shiftDay('9999-12-31', 1), null);
  assert.equal(dates.shiftMonth('0001-01-01', -1), null);
  assert.equal(dates.shiftMonth('9999-12-31', 1), null);
  assert.equal(dates.shiftMonth('2024-01-31', 1), '2024-02-29');
  assert.equal(dates.shiftMonth('2026-03-31', -1), '2026-02-28');
  assert.equal(dates.shiftMonth('2026-12-31', 1), '2027-01-31');
  assert.equal(dates.shiftDay('2026-03-08', 1), '2026-03-09');
  assert.equal(dates.monthDays('0001-02-01').length, 28);
  assert.equal(dates.monthDays('9999-12-31').at(-1), '9999-12-31');
  assert.equal(dates.monthDays('2024-02-01').length, 29);
  assert.throws(() => dates.shiftDay('2026-02-30', 1), /inválida/);
});

test('history validates dates, uses indexed day/month queries and bounds markers without synthesizing records', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    await habits.setEntry(db, habit.id, '2026-11-27', true);
    await habits.setEntry(db, habit.id, '2026-11-28', false);
    await habits.setEntry(db, habit.id, '2026-12-01', true);
    assert.deepEqual(await history.listRecordedDates(db, '2026-11-01', '2026-11-30', '2026-11-27'), ['2026-11-27']);
    assert.deepEqual(await history.listRecordedDates(db, '2026-12-01', '2026-12-31', '2026-12-31'), ['2026-12-01']);
    await assert.rejects(history.listHistory(db, '2026-11-28', '2026-11-27'), /hasta hoy/);
    for (const date of ['0000-01-01', '2026-02-30', "2026-11-27' OR 1=1--"]) {
      await assert.rejects(history.listHistory(db, date));
    }
    await assert.rejects(history.listRecordedDates(db, '2026-12-01', '2026-11-01'));
    await assert.rejects(history.listRecordedDates(db, '2026-11-01', '2026-12-01'));
    const plans = [];
    const inspect = { ...db, async getAllAsync(sql, ...params) {
      plans.push(...sqlite.prepare('EXPLAIN QUERY PLAN ' + sql).all(...params).map(row => row.detail));
      return db.getAllAsync(sql, ...params);
    } };
    await history.listHistory(inspect, '2026-11-27', '2026-12-31');
    await history.listRecordedDates(inspect, '2026-11-01', '2026-11-30', '2026-12-31');
    assert.ok(plans.some(line => /sqlite_autoindex_habit_entries_1/.test(line)));
    assert.ok(plans.some(line => /sqlite_autoindex_habit_schedules_1/.test(line)));
    assert.ok(plans.some(line => /entries_date/.test(line)));
    await assert.rejects(db.runAsync('UPDATE habits SET archived_local_date = ? WHERE id = ?', '2026-11-26', habit.id), /CHECK/);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM habit_entries').get().n, 3);
  });
});


test('reads wait for pending writes and never publish metadata from a transaction that rolls back', async () => {
  await withHabits(async (db, sqlite, category, habit) => {
    let signalStarted, release;
    const started = new Promise(resolve => { signalStarted = resolve; });
    const blocked = new Promise(resolve => { release = resolve; });
    const failing = { ...db, async runAsync(sql, ...params) {
      const result = await db.runAsync(sql, ...params);
      if (sql.startsWith('UPDATE habits SET title')) {
        signalStarted(); await blocked; throw new Error('Simulated write rollback');
      }
      return result;
    } };
    const saving = habits.saveHabit(failing, 'Transitorio', category.id, habit.id);
    const failure = assert.rejects(saving, /Simulated/);
    await started;
    assert.equal((await db.getFirstAsync('SELECT title FROM habits WHERE id = ?', habit.id)).title, 'Transitorio');
    let readDone = false;
    const reading = history.listHistory(db, '2026-11-27', '2026-12-31').then(rows => { readDone = true; return rows; });
    try {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(readDone, false);
    } finally { release(); }
    await failure;
    assert.equal((await reading)[0].title, 'Caminar');
  });
});

test('habit queries accept the last supported calendar day without computing an invalid tomorrow', async () => {
  await withHabits(async (db) => {
    const [habit] = await habits.listHabits(db, '9999-12-31');
    assert.equal(habit.title, 'Caminar');
    assert.equal(habit.nextFrom, null);
  });
});


test('successful writes notify all screens after commit; rejected writes do not notify and unsubscribe works', async () => {
  const { subscribeToChanges } = await loadDataModule('changes');
  await withHabits(async (db) => {
    let inside = false, calls = 0;
    const tracked = { ...db, async withTransactionAsync(task) {
      inside = true;
      try { await db.withTransactionAsync(task); } finally { inside = false; }
    } };
    const unsubscribe = subscribeToChanges(() => { assert.equal(inside, false); calls++; });
    try {
      await habits.saveHabit(tracked, 'Notificación', (await habits.listCategories(db))[0].id);
      assert.equal(calls, 1);
      await assert.rejects(habits.saveCategory(db, 'Bienestar'));
      assert.equal(calls, 1);
      unsubscribe();
      await habits.saveCategory(db, 'Sin suscripción');
      assert.equal(calls, 1);
    } finally { unsubscribe(); }
  });
});

test('Spanish civil dates round trip and responsive calendar keeps touch targets for narrow and enlarged layouts', async () => {
  const view = await loadDataModule('presentation');
  assert.equal(view.formatDate('2026-11-27'), '27 de noviembre de 2026');
  assert.equal(view.formatMonth('2026-11-27'), 'noviembre de 2026');
  assert.equal(view.parseInputDate(view.inputDate('2024-02-29')), '2024-02-29');
  assert.throws(() => view.parseInputDate('29/02/2026'));
  assert.throws(() => view.parseInputDate('2026-11-27'));
  for (const width of [240, 296, 336, 480, 696]) {
    for (const scale of [1, 1.5, 2, 3]) assert.ok(width / view.calendarColumns(width, scale) >= 48);
  }
  assert.equal(view.calendarColumns(336, 1), 7);
  assert.ok(view.calendarColumns(336, 2) < 7);
});
