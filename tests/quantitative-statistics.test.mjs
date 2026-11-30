import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';

const { migrateDatabase } = await loadDataModule('migrations');
const { configureConnection } = await loadDataModule('connection');
const habits = await loadDataModule('habits');
const { readQuantitativeStatistics: read } = await loadDataModule('quantitative-statistics');
const { MAX_VALUE, formatNumericIndicator: format } = await loadDataModule('measurements');

async function fixture(task) {
  const sqlite = new DatabaseSync(':memory:'); const db = adapt(sqlite);
  try {
    await configureConnection(db); await migrateDatabase(db);
    await habits.saveCategory(db, 'Ficticia'); await habits.saveCategory(db, 'Otra ficticia');
    for (const [name, kind, unit] of [['Cantidad A', 'quantity', 'ml'], ['Cantidad B', 'quantity', 'km'], ['Tiempo', 'duration', 's'], ['Booleano', 'boolean', null]]) {
      await habits.saveHabit(db, name, 1, undefined, 127, '2026-11-01', { kind, unit });
    }
    await task(db, sqlite);
  } finally { sqlite.close(); }
}
const range = (db, id = 1, categoryId) => read(db, '2026-11-01', '2026-11-07', id, categoryId, '2026-11-27');

test('numeric summaries with no values stay NULL and daily states never fill absence with zero', async () => {
  await fixture(async db => {
    let result = await range(db);
    assert.deepEqual({ ...result.summary }, { count: 0, total: null, average: null, min: null, max: null, incompatible: 0 });
    assert.equal(result.series.length, 7); assert.ok(result.series.every(d => d.state === 'missing' && d.value === null));
    await habits.setEntry(db, 1, '2026-11-01', true, null);
    result = await range(db);
    assert.equal(result.summary.count, 0); assert.equal(result.summary.total, null);
    assert.equal(result.series[0].state, 'noValue'); assert.equal(result.series[0].completed, 1);
    assert.equal(format(result.habit, result.summary.total), 'Sin valores');
  });
});

test('SQL includes zero and pending measurements, excludes NULL and never combines habits or units', async () => {
  await fixture(async db => {
    for (const [date, state, value] of [['2026-11-01', false, 0], ['2026-11-02', true, 1], ['2026-11-03', false, 2], ['2026-11-04', false, null]]) {
      await habits.setEntry(db, 1, date, state, value);
    }
    await habits.setEntry(db, 2, '2026-11-01', true, 999999);
    await habits.setEntry(db, 3, '2026-11-01', true, 60);
    const result = await range(db);
    assert.deepEqual({ ...result.summary }, { count: 3, total: 3, average: 1, min: 0, max: 2, incompatible: 0 });
    assert.deepEqual(result.series.map(d => d.state), ['zero', 'value', 'value', 'noValue', 'missing', 'missing', 'missing']);
    assert.equal(result.series[0].completed, 0); assert.equal(result.series[2].completed, 0);
    assert.equal(format(result.habit, result.summary.total), '0,003 ml');
    const other = await range(db, 2); assert.equal(other.summary.total, 999999); assert.equal(other.habit.unit, 'km');
    const duration = await range(db, 3); assert.equal(duration.summary.total, 60); assert.equal(format(duration.habit, 60), '1 min 0 s');
  });
});

test('zero-only samples have a real zero summary; fractional means have explicit precision and no truncation', async () => {
  await fixture(async db => {
    for (const date of ['2026-11-01', '2026-11-02', '2026-11-03']) {
      await habits.setEntry(db, 1, date, true, 0); await habits.setEntry(db, 3, date, false, 0);
    }
    let result = await range(db);
    assert.deepEqual({ ...result.summary }, { count: 3, total: 0, average: 0, min: 0, max: 0, incompatible: 0 });
    assert.equal(format(result.habit, 0), '0 ml'); assert.ok(result.series.slice(0, 3).every(d => d.state === 'zero'));
    await habits.setEntry(db, 1, '2026-11-03', true, 1); await habits.setEntry(db, 3, '2026-11-03', false, 1);
    result = await range(db); assert.equal(result.summary.average, 1 / 3);
    assert.equal(format(result.habit, result.summary.average, true), '≈ 0,000333 ml');
    const time = await range(db, 3); assert.equal(format(time.habit, time.summary.average, true), '≈ 0 min 0,333 s');
    assert.equal(format(time.habit, 59.9996, true), '≈ 1 min 0 s');
  });
});

test('31 maximal stored values sum exactly; year/leap boundaries and inclusive dates remain valid', async () => {
  await fixture(async db => {
    // Historical evidence is deliberately earlier than current lifecycle metadata.
    for (let day = 1; day <= 31; day++) {
      await db.runAsync(`INSERT INTO habit_entries(habit_id, local_date, completed, habit_title, category_id, category_name, kind, unit, value)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, 1, `2024-01-${String(day).padStart(2, '0')}`, 1, 'Guardado', 1, 'Ficticia', 'quantity', 'ml', MAX_VALUE);
    }
    const result = await read(db, '2024-01-01', '2024-01-31', 1, undefined, '2026-11-27');
    assert.equal(result.summary.total, Number(BigInt(MAX_VALUE) * 31n));
    assert.ok(Number.isSafeInteger(result.summary.total)); assert.equal(result.summary.average, MAX_VALUE);
    assert.equal(format(result.habit, result.summary.total), '30999999999,969 ml');
    assert.equal(result.summary.count, 31); assert.ok(result.series.every(d => d.state === 'value'));
    assert.equal((await read(db, '2024-02-28', '2024-03-01', 1, undefined, '2026-11-27')).series.length, 3);
    assert.equal((await read(db, '0001-01-01', '0001-01-01', 1, undefined, '2026-11-27')).series[0].state, 'outside');
    assert.equal((await read(db, '9999-12-31', '9999-12-31', 1, undefined, '9999-12-31')).series.length, 1);
    assert.equal((await read(db, '2023-12-31', '2024-01-01', 1, undefined, '2026-11-27')).summary.count, 1);
  });
});

test('category filters use historical snapshots and excluded/unknown days never enter the numeric denominator', async () => {
  await fixture(async db => {
    await habits.setEntry(db, 1, '2026-11-01', true, 0);
    await habits.saveHabit(db, 'Nombre nuevo', 2, 1, undefined, '2026-11-02');
    await habits.setEntry(db, 1, '2026-11-02', false, 1000);
    const old = await range(db, 1, 1), changed = await range(db, 1, 2);
    assert.equal(old.summary.count, 1); assert.equal(old.summary.total, 0); assert.equal(old.series[0].title, 'Cantidad A');
    assert.equal(old.series[1].state, 'excluded'); assert.equal(old.series[1].value, null); assert.equal(old.series[1].completed, null);
    assert.equal(old.series[2].state, 'unknown');
    assert.equal(changed.summary.total, 1000); assert.equal(changed.series[0].state, 'excluded');
    assert.equal(changed.series[1].title, 'Nombre nuevo'); assert.equal(changed.series[1].categoryName, 'Otra ficticia');
    assert.equal((await range(db, 1, 999)).summary.total, null);
  });
});

test('daily series respects historical frequencies, archive boundaries, lifecycle uncertainty and schedule gaps', async () => {
  await fixture(async db => {
    await habits.setEntry(db, 1, '2026-11-01', true, 1);
    await habits.saveHabit(db, 'Cantidad A', 1, 1, 62, '2026-11-02'); // Mon–Fri from November 3.
    await habits.archiveHabit(db, 1, '2026-11-08');
    const result = await read(db, '2026-10-31', '2026-11-09', 1, undefined, '2026-11-27');
    assert.equal(result.series[0].state, 'outside'); assert.equal(result.series[1].state, 'value');
    assert.equal(result.series[2].state, 'missing'); assert.equal(result.series[8].state, 'rest');
    assert.equal(result.series[9].state, 'outside');
    await db.runAsync('UPDATE habit_schedules SET valid_until = ? WHERE habit_id = ? AND valid_from = ?', '2026-11-05', 1, '2026-11-03');
    assert.equal((await range(db)).series[4].state, 'unknown');
    await db.runAsync('UPDATE habits SET created_local_date = NULL, archived_local_date = NULL WHERE id = ?', 1);
    const unknown = await range(db); assert.equal(unknown.series[0].state, 'value'); assert.equal(unknown.series[1].state, 'unknown');
    assert.equal(unknown.summary.count, 1);
  });
});

test('invalid dates, identifiers and boolean selection are rejected; incompatible historical units fail visibly', async () => {
  await fixture(async db => {
    for (const args of [
      ['2026-11-01', '2026-11-02', 4], ['2026-11-01', '2026-11-02', 999],
      ['2026-11-01', '2026-11-02', undefined], ['2026-11-01', '2026-11-02', '1 OR 1=1'],
      ['2026-11-01', '2026-11-02', 1, 0], ['2026-11-01', '2026-11-02', 1, '1'],
      ['2026-11-02', '2026-11-01', 1], ['2026-10-01', '2026-11-01', 1],
      ['2026-02-29', '2026-03-01', 1], ['2026-11-27', '2026-11-28', 1],
    ]) {
      const [first, last, habitId, categoryId] = args;
      await assert.rejects(read(db, first, last, habitId, categoryId, '2026-11-27'));
    }
    // Simulate unsupported external tampering only in this temporary in-memory DB.
    await db.execAsync('DROP TRIGGER entries_measurement_insert');
    await db.runAsync(`INSERT INTO habit_entries(habit_id, local_date, completed, habit_title, category_id, category_name, kind, unit, value)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, 1, '2026-11-01', 1, 'Guardado', 1, 'Ficticia', 'quantity', 'km', 1000);
    await assert.rejects(range(db), /incompatible/);
  });
});
