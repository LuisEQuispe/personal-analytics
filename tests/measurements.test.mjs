import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';

const { migrateDatabase, DATABASE_VERSION } = await loadDataModule('migrations');
const { configureConnection } = await loadDataModule('connection');
const habits = await loadDataModule('habits');
const { listHistory } = await loadDataModule('history');
const { readStatistics } = await loadDataModule('statistics');
const { BusinessError } = await loadDataModule('errors');
const { MAX_VALUE, parseQuantity, quantityInput, parseDuration, formatValue } = await loadDataModule('measurements');

async function withDatabase(task) {
  const sqlite = new DatabaseSync(':memory:'); const db = adapt(sqlite);
  try { await configureConnection(db); await migrateDatabase(db); await habits.saveCategory(db, 'Ficticia'); await task(db, sqlite); }
  finally { sqlite.close(); }
}
const create = (db, title, kind, unit) => habits.saveHabit(db, title, 1, undefined, 127, '2026-11-01', { kind, unit });

test('measurement input distinguishes blank/zero, parses decimal comma exactly and validates durations without rounding', () => {
  assert.equal(parseQuantity(''), null); assert.equal(parseQuantity('  '), null);
  assert.equal(parseQuantity('0'), 0); assert.equal(parseQuantity('0,001'), 1);
  assert.equal(parseQuantity('12.345'), 12345); assert.equal(parseQuantity('12,3'), 12300);
  assert.equal(parseQuantity('999999999,999'), MAX_VALUE);
  for (const value of [0, 1, 10, 100, 12345, MAX_VALUE]) assert.equal(parseQuantity(quantityInput(value)), value);
  for (const value of ['-1', '1e3', 'Infinity', 'NaN', '1,0000', '1.2.3', '1000000000', '1,2,3']) assert.throws(() => parseQuantity(value), BusinessError);
  assert.equal(parseDuration('', ''), null); assert.equal(parseDuration('0', ''), 0);
  assert.equal(parseDuration('', '0'), 0); assert.equal(parseDuration('2', '3'), 123);
  for (const [m, s] of [['-1', '0'], ['0', '60'], ['1.5', ''], ['1e2', ''], ['99999999999', '59']]) assert.throws(() => parseDuration(m, s), BusinessError);
  assert.equal(formatValue('quantity', 'ml', 0), '0 ml'); assert.equal(formatValue('quantity', 'ml', null), 'Sin valor');
  assert.equal(formatValue('duration', 's', 0), '0 min 0 s'); assert.equal(formatValue('duration', 's', 123), '2 min 3 s');
});

test('v4 to v5 preserves every original column, activities, states and snapshots; partial DDL rolls back', async () => {
  const sqlite = new DatabaseSync(':memory:'); const db = adapt(sqlite);
  try {
    await configureConnection(db);
    await assert.rejects(migrateDatabase({ ...db, async execAsync(sql) {
      if (sql.includes('ADD COLUMN kind')) throw new Error('Stop at v4');
      await db.execAsync(sql);
    } }), /Stop at v4/);
    await db.runAsync('INSERT INTO activities(title, completed) VALUES (?, ?)', 'Actividad conservada', 1);
    await db.runAsync('INSERT INTO categories(name, name_key) VALUES (?, ?)', 'Original', 'original');
    await db.runAsync('INSERT INTO habits(title, title_key, category_id, created_local_date) VALUES (?, ?, ?, ?)', 'Original', 'original', 1, '2026-11-01');
    await db.runAsync('INSERT INTO habit_schedules(habit_id, valid_from, weekdays) VALUES (?, ?, ?)', 1, '2026-11-01', 127);
    for (const [date, state] of [['2026-11-01', 1], ['2026-11-02', 0]]) {
      await db.runAsync('INSERT INTO habit_entries(habit_id, local_date, completed, habit_title, category_id, category_name) VALUES (?, ?, ?, ?, ?, ?)', 1, date, state, 'Nombre guardado', 1, 'Categoría guardada');
    }
    const originals = [];
    for (const table of ['activities', 'categories', 'habits', 'habit_schedules', 'habit_entries']) {
      const columns = (await db.getAllAsync(`PRAGMA table_info(${table})`)).map(row => row.name).join(',');
      originals.push([table, columns, JSON.stringify(await db.getAllAsync(`SELECT ${columns} FROM ${table} ORDER BY id`))]);
    }
    await assert.rejects(migrateDatabase({ ...db, async execAsync(sql) {
      if (sql.includes('ADD COLUMN kind')) { sqlite.exec(sql.split('PRAGMA user_version = 5')[0]); throw new Error('Failed v5'); }
      await db.execAsync(sql);
    } }), /Failed v5/);
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 4);
    assert.equal((await db.getAllAsync('PRAGMA table_info(habits)')).some(row => row.name === 'kind'), false);
    await migrateDatabase(db); await migrateDatabase(db);
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, DATABASE_VERSION);
    for (const [table, columns, original] of originals) assert.equal(JSON.stringify(await db.getAllAsync(`SELECT ${columns} FROM ${table} ORDER BY id`)), original);
    assert.deepEqual((await habits.listHabits(db, '2026-11-01')).map(h => [h.kind, h.unit, h.value, h.completed]), [['boolean', null, null, 1]]);
    assert.equal((await listHistory(db, '2026-11-02', '2026-11-03'))[0].completed, 0);
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  } finally { sqlite.close(); }
});

test('quantity and duration retain independent status/value and dates; absent row, NULL and zero remain distinct', async () => {
  await withDatabase(async (db) => {
    await create(db, 'Cantidad', 'quantity', 'ml'); await create(db, 'Duración', 'duration', 's');
    assert.equal((await habits.listDay(db, '2026-11-01'))[0].completed, null);
    await habits.setEntry(db, 1, '2026-11-01', true, 0);
    await habits.setEntry(db, 1, '2026-11-02', false, null);
    await habits.setEntry(db, 1, '2026-11-03', true, 12345);
    await habits.setEntry(db, 2, '2026-11-01', false, 0);
    await habits.setEntry(db, 2, '2026-11-02', true, 123);
    await habits.setEntry(db, 2, '2026-11-03', true, null);
    const rows = await db.getAllAsync('SELECT habit_id, local_date, value, completed, kind, unit FROM habit_entries ORDER BY habit_id, local_date');
    assert.deepEqual(rows.map(r => [r.value, r.completed]), [[0, 1], [null, 0], [12345, 1], [0, 0], [123, 1], [null, 1]]);
    assert.deepEqual((await listHistory(db, '2026-11-02', '2026-11-04')).map(r => [r.kind, r.unit, r.value, r.completed]), [['quantity', 'ml', null, 0], ['duration', 's', 123, 1]]);
    assert.equal((await listHistory(db, '2026-11-04', '2026-11-04'))[0].hasSnapshot, 0);
    const original = await db.getFirstAsync('SELECT * FROM habit_entries WHERE habit_id = 1 AND local_date = ?', '2026-11-01');
    await habits.saveCategory(db, 'Otra');
    await habits.saveHabit(db, 'Editada', 2, 1, undefined, '2026-11-04', { kind: 'quantity', unit: 'ml' });
    await habits.setEntry(db, 1, '2026-11-01', false, 0);
    const edited = await db.getFirstAsync('SELECT * FROM habit_entries WHERE habit_id = 1 AND local_date = ?', '2026-11-01');
    assert.equal(edited.id, original.id); assert.equal(edited.created_at, original.created_at);
    assert.equal(edited.habit_title, 'Cantidad'); assert.equal(edited.category_name, 'Ficticia'); assert.equal(edited.unit, 'ml');
    await habits.archiveHabit(db, 1, '2026-11-04');
    await assert.rejects(habits.setEntry(db, 1, '2026-11-04', true, 1));
    assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS n FROM habit_entries')).n, 6);
    const stats = await readStatistics(db, '2026-11-01', '2026-11-04', {}, '2026-11-04');
    assert.deepEqual(stats.counts, { done: 3, pending: 3, missing: 2, rest: 0, unknown: 0 });
    assert.equal(stats.doneAmongRecorded, 1 / 2); assert.equal(stats.coverage, 6 / 8);
  });
});

test('SQLite rejects incompatible units/types/values and duplicate dates; repository rejects NaN and unsafe values', async () => {
  await withDatabase(async (db) => {
    await create(db, 'Booleano', 'boolean', null); await create(db, 'Cantidad', 'quantity', 'km'); await create(db, 'Duración', 'duration', 's');
    for (const [kind, unit] of [['invalid', null], ['quantity', null], ['quantity', 's'], ['duration', 'km'], ['duration', null], ['boolean', 'count']]) {
      await assert.rejects(db.runAsync('INSERT INTO habits(title, title_key, category_id, kind, unit) VALUES (?, ?, ?, ?, ?)', 'Inválido', 'invalido', 1, kind, unit), /CHECK/);
      await assert.rejects(create(db, 'Inválido', kind, unit), BusinessError);
    }
    const insert = (id, kind, unit, value) => db.runAsync(`INSERT INTO habit_entries(habit_id, local_date, completed,
      habit_title, category_id, category_name, kind, unit, value) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, '2026-11-01', 1, 'Guardado', 1, 'Ficticia', kind, unit, value);
    for (const value of [-1, 1.5, Infinity, MAX_VALUE + 1]) await assert.rejects(insert(2, 'quantity', 'km', value), /CHECK/);
    await assert.rejects(insert(1, 'boolean', null, 1), /CHECK/);
    await assert.rejects(insert(2, 'boolean', null, null), /Incompatible/);
    await assert.rejects(insert(3, 'duration', 's', 0.5), /CHECK/);
    await assert.rejects(insert(2, 'quantity', 'ml', 0), /Incompatible/);
    for (const value of [NaN, Infinity, -1, 0.1, MAX_VALUE + 1, '0']) {
      await assert.rejects(habits.setEntry(db, 2, '2026-11-01', true, value), BusinessError);
    }
    await assert.rejects(habits.setEntry(db, 1, '2026-11-01', true, 0), BusinessError);
    await insert(2, 'quantity', 'km', 0);
    await assert.rejects(insert(2, 'quantity', 'km', null), /UNIQUE/);
    assert.equal((await db.getFirstAsync('PRAGMA integrity_check')).integrity_check, 'ok');
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  });
});

test('measurement type/unit can change before first entry only; SQL guards and atomic edits protect history', async () => {
  await withDatabase(async (db) => {
    await create(db, 'Editable', 'boolean', null);
    await habits.saveHabit(db, 'Editable', 1, 1, undefined, '2026-11-01', { kind: 'quantity', unit: 'km' });
    await habits.saveHabit(db, 'Editable', 1, 1, undefined, '2026-11-01', { kind: 'duration', unit: 's' });
    await habits.setEntry(db, 1, '2026-11-01', false, null); // Even unknown measurements are history.
    const before = await db.getFirstAsync('SELECT * FROM habits WHERE id = 1');
    for (const measurement of [{ kind: 'quantity', unit: 'ml' }, { kind: 'boolean', unit: null }]) {
      await assert.rejects(habits.saveHabit(db, 'No debe guardarse', 1, 1, 62, '2026-11-01', measurement), BusinessError);
      assert.deepEqual(await db.getFirstAsync('SELECT * FROM habits WHERE id = 1'), before);
      await assert.rejects(db.runAsync('UPDATE habits SET kind = ?, unit = ? WHERE id = ?', measurement.kind, measurement.unit, 1), /locked/);
    }
    await create(db, 'Cantidad', 'quantity', 'ml'); await habits.setEntry(db, 2, '2026-11-01', true, 0);
    await assert.rejects(habits.saveHabit(db, 'Cantidad', 1, 2, undefined, '2026-11-01', { kind: 'quantity', unit: 'km' }), BusinessError);
    await assert.rejects(db.runAsync('UPDATE habit_entries SET kind = ?, unit = ? WHERE habit_id = ?', 'quantity', 'km', 1), /immutable/);
    await assert.rejects(db.runAsync('UPDATE habit_entries SET unit = ? WHERE habit_id = ?', 'km', 2), /immutable/);
    await assert.rejects(db.runAsync('UPDATE habit_entries SET habit_id = ? WHERE habit_id = ?', 2, 1), /immutable/);
    assert.equal((await habits.listHabits(db, '2026-11-01')).every(h => h.measurementLocked === 1), true);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM habit_schedules')).n, 2);
  });
});

test('numeric measurements and their units survive reopening and incremental migrations without touching v0.1 activities', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'personal-analytics-measurements-'));
  const filename = join(directory, 'measurements.db'); let sqlite = new DatabaseSync(filename);
  try {
    let db = adapt(sqlite); await configureConnection(db); await migrateDatabase(db); await habits.saveCategory(db, 'Ficticia');
    await db.runAsync('INSERT INTO activities(title) VALUES (?)', 'Actividad legado');
    await create(db, 'Cantidad', 'quantity', 'count'); await create(db, 'Duración', 'duration', 's');
    await habits.setEntry(db, 1, '2026-11-01', true, 0); await habits.setEntry(db, 1, '2026-11-02', false, null);
    await habits.setEntry(db, 2, '2026-11-01', true, 90);
    sqlite.close(); sqlite = new DatabaseSync(filename); db = adapt(sqlite);
    await configureConnection(db); await migrateDatabase(db);
    const values = await db.getAllAsync('SELECT kind, unit, value FROM habit_entries ORDER BY id');
    assert.deepEqual(values.map(v => [v.kind, v.unit, v.value]), [['quantity', 'count', 0], ['quantity', 'count', null], ['duration', 's', 90]]);
    assert.equal((await db.getFirstAsync('SELECT title FROM activities')).title, 'Actividad legado');
  } finally {
    sqlite.close(); assert.equal(dirname(resolve(directory)), resolve(tmpdir())); assert.match(basename(directory), /^personal-analytics-measurements-/);
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
});
