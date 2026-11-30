import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';

const { migrateDatabase } = await loadDataModule('migrations');
const { configureConnection } = await loadDataModule('connection');
const { saveCategory, saveHabit, setEntry, archiveHabit } = await loadDataModule('habits');
const { readStatistics, statisticsPeriod, statisticsIndicators, statisticsChoices, emptyCounts } = await loadDataModule('statistics');

async function withDatabase(task) {
  const sqlite = new DatabaseSync(':memory:'); const db = adapt(sqlite);
  try { await configureConnection(db); await migrateDatabase(db); await task(db, sqlite); }
  finally { sqlite.close(); }
}
async function createHabit(db, date = '2026-11-01', frequency = 127) {
  await saveCategory(db, 'Ficticia');
  await saveHabit(db, 'Hábito ficticio', 1, undefined, frequency, date);
}

test('statistics use inclusive local periods, leap/month/year boundaries and supported date limits', () => {
  assert.deepEqual(statisticsPeriod('7', '2026-01-03'), { first: '2025-12-28', last: '2026-01-03' });
  assert.deepEqual(statisticsPeriod('30', '2024-03-01'), { first: '2024-02-01', last: '2024-03-01' });
  assert.deepEqual(statisticsPeriod('month', '2024-02-29'), { first: '2024-02-01', last: '2024-02-29' });
  assert.equal(statisticsPeriod('7', '0001-01-01').first, '0001-01-01');
  assert.equal(statisticsPeriod('month', '9999-12-31').last, '9999-12-31');
  assert.throws(() => statisticsPeriod('all'));
  assert.throws(() => statisticsPeriod('7', '2026-02-29'));
});

test('empty statistics have zero counts and undefined ratios; invalid ranges/filters never become SQL', async () => {
  await withDatabase(async (db) => {
    const result = await readStatistics(db, '2026-11-01', '2026-11-27', {}, '2026-11-27');
    assert.deepEqual(result.counts, emptyCounts());
    assert.equal(result.coverage, null); assert.equal(result.doneAmongRecorded, null);
    assert.deepEqual(await statisticsChoices(db), { habits: [], categories: [] });
    for (const [first, last, filter] of [
      ['2026-11-02', '2026-11-01', {}], ['2026-10-01', '2026-11-01', {}],
      ['2026-11-01', '2026-11-28', {}], ['2026-02-29', '2026-03-01', {}],
      ['2026-11-01', '2026-11-01', { habitId: '1 OR 1=1' }],
      ['2026-11-01', '2026-11-01', { categoryId: -1 }],
    ]) await assert.rejects(readStatistics(db, first, last, filter, '2026-11-27'));
    assert.deepEqual((await readStatistics(db, '9999-12-31', '9999-12-31', {}, '9999-12-31')).counts, emptyCounts());
  });
});

test('known frequencies/lifecycles distinguish missing/rest/done/pending and change only from tomorrow', async () => {
  await withDatabase(async (db) => {
    await createHabit(db, '2026-11-02', 62); // Monday, Mon–Fri.
    await setEntry(db, 1, '2026-11-02', true);
    await setEntry(db, 1, '2026-11-03', false);
    await saveHabit(db, 'Hábito ficticio', 1, 1, 65, '2026-11-04'); // Weekends from Thursday.
    await setEntry(db, 1, '2026-11-07', true);
    await archiveHabit(db, 1, '2026-11-08'); // Sunday included.
    const result = await readStatistics(db, '2026-11-01', '2026-11-12', {}, '2026-11-12');
    assert.deepEqual(result.counts, { done: 2, pending: 1, missing: 2, rest: 2, unknown: 0 });
    assert.equal(result.doneAmongRecorded, 2 / 3); assert.equal(result.coverage, 3 / 5);
    const missing = await readStatistics(db, '2026-11-04', '2026-11-04', {}, '2026-11-12');
    assert.deepEqual(missing.counts, { done: 0, pending: 0, missing: 1, rest: 0, unknown: 0 });
    assert.equal(missing.coverage, 0); assert.equal(missing.doneAmongRecorded, null);
    const unprogrammed = await readStatistics(db, '2026-11-05', '2026-11-05', {}, '2026-11-12');
    assert.deepEqual(unprogrammed.counts, { done: 0, pending: 0, missing: 0, rest: 1, unknown: 0 });
    assert.equal(unprogrammed.coverage, null); assert.equal(unprogrammed.doneAmongRecorded, null);
    assert.equal((await readStatistics(db, '2026-11-09', '2026-11-12', {}, '2026-11-12')).rows.length, 0);
    const rest = statisticsIndicators({ done: 0, pending: 0, missing: 0, rest: 20, unknown: 10 });
    assert.equal(rest.coverage, null); assert.equal(rest.doneAmongRecorded, null);
  });
});

test('snapshots survive renaming/moving; category filters never attribute missing days to current categories', async () => {
  await withDatabase(async (db) => {
    await createHabit(db); await setEntry(db, 1, '2026-11-01', true);
    await saveCategory(db, 'Nueva');
    await saveCategory(db, 'Renombrada', 1);
    await saveHabit(db, 'Nombre nuevo', 2, 1, undefined, '2026-11-02');
    await setEntry(db, 1, '2026-11-02', false);
    const all = await readStatistics(db, '2026-11-01', '2026-11-03', {}, '2026-11-03');
    assert.deepEqual(all.counts, { done: 1, pending: 1, missing: 1, rest: 0, unknown: 0 });
    assert.equal(all.rows.find(row => row.state === 'done').title, 'Hábito ficticio');
    assert.equal(all.rows.find(row => row.state === 'done').categoryName, 'Ficticia');
    assert.equal(all.rows.find(row => row.state === 'pending').categoryName, 'Nueva');
    assert.equal(all.rows.find(row => row.state === 'missing').categoryId, null);
    const old = await readStatistics(db, '2026-11-01', '2026-11-03', { categoryId: 1 }, '2026-11-03');
    assert.deepEqual(old.counts, { done: 1, pending: 0, missing: 0, rest: 0, unknown: 1 });
    assert.equal(old.doneAmongRecorded, 1); assert.equal(old.coverage, null);
    const moved = await readStatistics(db, '2026-11-01', '2026-11-03', { habitId: 1, categoryId: 2 }, '2026-11-03');
    assert.equal(moved.counts.pending, 1); assert.equal(moved.counts.done, 0);
    assert.equal((await readStatistics(db, '2026-11-01', '2026-11-03', { habitId: 999 }, '2026-11-03')).rows.length, 0);
  });
});

test('legacy migrations retain entries as evidence, unknown local lifecycle stays unknown and schedule gaps are explicit', async () => {
  const sqlite = new DatabaseSync(':memory:'); const db = adapt(sqlite);
  try {
    await configureConnection(db);
    await assert.rejects(migrateDatabase({ ...db, async execAsync(sql) {
      if (sql.includes('CREATE TABLE habit_schedules')) throw new Error('Stop at v2');
      await db.execAsync(sql);
    } }), /Stop at v2/);
    await db.runAsync('INSERT INTO categories(name, name_key) VALUES (?, ?)', 'Legado', 'legado');
    await db.runAsync('INSERT INTO habits(title, title_key, category_id, archived_at) VALUES (?, ?, ?, ?)',
      'Legado', 'legado', 1, '2026-11-02T00:00:00Z');
    await db.runAsync('INSERT INTO habit_entries(habit_id, local_date, completed, habit_title, category_id, category_name) VALUES (?, ?, ?, ?, ?, ?)',
      1, '2026-11-03', 1, 'Guardado', 1, 'Guardada');
    await migrateDatabase(db); await migrateDatabase(db);
    const result = await readStatistics(db, '2026-11-01', '2026-11-04', {}, '2026-11-04');
    assert.deepEqual(result.counts, { done: 1, pending: 0, missing: 0, rest: 0, unknown: 3 });
    assert.equal(result.coverage, 1); // Only the one observed entry; uncertainty is not a failure.
    await db.runAsync('UPDATE habits SET created_local_date = ?, archived_local_date = ? WHERE id = ?', '2026-11-01', '2026-11-02', 1);
    await db.runAsync('UPDATE habit_schedules SET valid_from = ? WHERE habit_id = ?', '2026-11-02', 1);
    const gap = await readStatistics(db, '2026-11-01', '2026-11-04', {}, '2026-11-04');
    assert.deepEqual(gap.counts, { done: 1, pending: 0, missing: 1, rest: 0, unknown: 1 });
    assert.equal((await db.getFirstAsync('PRAGMA integrity_check')).integrity_check, 'ok');
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  } finally { sqlite.close(); }
});
