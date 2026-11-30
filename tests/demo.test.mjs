import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';

const { DEFAULT_DEMO, demoDatabaseName, demoDates, seedDemo } = await loadDataModule('demo');
const { databaseTarget } = await loadDataModule('database-target');
const { migrateDatabase } = await loadDataModule('migrations');
const { configureConnection } = await loadDataModule('connection');
const { listHistory, listRecordedDates, historyState } = await loadDataModule('history');
const { readStatistics, statisticsPeriod, emptyCounts } = await loadDataModule('statistics');
const { readQuantitativeStatistics } = await loadDataModule('quantitative-statistics');

async function withFile(task, name = demoDatabaseName(DEFAULT_DEMO)) {
  const directory = mkdtempSync(join(tmpdir(), 'personal-analytics-demo-'));
  const filename = join(directory, name);
  let sqlite = new DatabaseSync(filename);
  try {
    let db = adapt(sqlite);
    await configureConnection(db); await migrateDatabase(db);
    await task(db, sqlite, async () => {
      sqlite.close(); sqlite = new DatabaseSync(filename); db = adapt(sqlite);
      await configureConnection(db); await migrateDatabase(db);
      return db;
    });
  } finally {
    sqlite.close();
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
    assert.match(basename(directory), /^personal-analytics-demo-/);
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
}
const snapshot = async (db) => JSON.stringify(await Promise.all(
  ['activities', 'categories', 'habits', 'habit_schedules', 'habit_entries', 'demo_fixture'].map(
    (table) => db.getAllAsync(`SELECT * FROM ${table} ORDER BY id`))));

test('demo is deterministic, survives reopening/migrations and retains edits rather than reseeding', async () => {
  let original;
  await withFile(async (db, sqlite, reopen) => {
    assert.equal(await seedDemo(db, DEFAULT_DEMO), true);
    original = await snapshot(db);
    db = await reopen();
    assert.equal(await seedDemo(db, DEFAULT_DEMO), false);
    assert.equal(await snapshot(db), original);
    await db.runAsync('UPDATE habits SET title = ? WHERE id = ?', '[DEMO] Edición conservada', 1);
    assert.equal(await seedDemo(db, DEFAULT_DEMO), false);
    assert.equal((await db.getFirstAsync('SELECT title FROM habits WHERE id = 1')).title, '[DEMO] Edición conservada');
  });
  await withFile(async (db) => {
    await seedDemo(db, DEFAULT_DEMO);
    assert.equal(await snapshot(db), original);
  });
});

test('90-day demo has coherent lifecycles/frequencies, historical snapshots, four states and indexed queries', async () => {
  await withFile(async (db, sqlite) => {
    await seedDemo(db, DEFAULT_DEMO);
    const dates = demoDates(DEFAULT_DEMO);
    assert.equal((await db.getFirstAsync('PRAGMA integrity_check')).integrity_check, 'ok');
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM habits')).n, 24);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM habits WHERE archived_at IS NOT NULL')).n, 4);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM habit_schedules')).n, 31);
    assert.equal((await db.getFirstAsync('SELECT count(DISTINCT local_date) AS n FROM habit_entries')).n, 90);
    assert.equal(await db.getFirstAsync(`SELECT e.id FROM habit_entries e JOIN habits h ON h.id = e.habit_id
      WHERE e.local_date < h.created_local_date OR e.local_date > h.archived_local_date LIMIT 1`), null);
    assert.equal(await db.getFirstAsync(`SELECT e.id FROM habit_entries e WHERE NOT EXISTS
      (SELECT 1 FROM habit_schedules s WHERE s.habit_id = e.habit_id AND s.valid_from <= e.local_date
       AND (s.valid_until IS NULL OR s.valid_until > e.local_date)
       AND (s.weekdays & (1 << CAST(strftime('%w', e.local_date) AS INTEGER))) <> 0) LIMIT 1`), null);
    assert.equal(await db.getFirstAsync(`SELECT a.id FROM habit_schedules a JOIN habit_schedules b
      ON a.habit_id = b.habit_id AND a.id < b.id AND (a.valid_until IS NULL OR b.valid_from < a.valid_until)
      AND (b.valid_until IS NULL OR a.valid_from < b.valid_until) LIMIT 1`), null);
    const states = new Set();
    for (const date of dates) {
      const rows = await listHistory(db, date, DEFAULT_DEMO.endDate);
      for (const row of rows) states.add(historyState(row));
    }
    assert.deepEqual([...states].sort(), ['No programado', 'Pendiente', 'Realizado', 'Sin registro']);
    const original = (await listHistory(db, dates[10], DEFAULT_DEMO.endDate)).find(row => row.id === 1);
    const renamed = (await listHistory(db, dates[50], DEFAULT_DEMO.endDate)).find(row => row.id === 1);
    assert.equal(original.title, '[DEMO] Hábito 001'); assert.equal(original.categoryName, '[DEMO] Bienestar');
    assert.equal(renamed.title, '[DEMO] Hábito 001 revisado'); assert.equal(renamed.categoryName, '[DEMO] Aprendizaje');
    const plans = [];
    const inspect = { ...db, async getAllAsync(sql, ...params) {
      plans.push(...sqlite.prepare('EXPLAIN QUERY PLAN ' + sql).all(...params).map(row => row.detail));
      return db.getAllAsync(sql, ...params);
    } };
    await listHistory(inspect, dates[50], DEFAULT_DEMO.endDate);
    await listRecordedDates(inspect, '2026-11-01', '2026-11-27', DEFAULT_DEMO.endDate);
    for (const index of ['sqlite_autoindex_habit_entries_1', 'sqlite_autoindex_habit_schedules_1', 'entries_date']) {
      assert.ok(plans.some(line => line.includes(index)), index);
    }
  });
});

test('seeder refuses personal/wrong files and populated unmarked databases without changes', async () => {
  await withFile(async (db) => {
    await db.runAsync('INSERT INTO activities(title) VALUES (?)', 'Prueba de aislamiento');
    await assert.rejects(seedDemo(db, DEFAULT_DEMO), /conexión no autorizada/);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM activities')).n, 1);
    assert.equal(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'demo_fixture'"), null);
  }, 'personal-analytics.db');
  await withFile(async (db) => {
    await db.runAsync('INSERT INTO categories(name, name_key) VALUES (?, ?)', 'Existente', 'existente');
    await assert.rejects(seedDemo(db, DEFAULT_DEMO), /no está vacía/);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM categories')).n, 1);
    assert.equal(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'demo_fixture'"), null);
  });
  assert.equal(databaseTarget(undefined).name, 'personal-analytics.db');
  assert.equal(databaseTarget('0').demo, false);
  assert.notEqual(databaseTarget('1').name, 'personal-analytics.db');
  assert.throws(() => databaseTarget('true'), /0 o 1/);
});

test('demo population is atomic and rejects incompatible fixture markers', async () => {
  await withFile(async (db) => {
    const broken = { ...db, async runAsync(sql, ...params) {
      if (sql.startsWith('INSERT INTO habit_entries')) throw new Error('Simulated demo failure');
      return db.runAsync(sql, ...params);
    } };
    await assert.rejects(seedDemo(broken, DEFAULT_DEMO), /Simulated/);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM habits')).n, 0);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM categories')).n, 0);
    assert.equal(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'demo_fixture'"), null);
    await seedDemo(db, DEFAULT_DEMO);
    await db.runAsync('UPDATE demo_fixture SET identity = ?', 'different-fixture');
    await assert.rejects(seedDemo(db, DEFAULT_DEMO), /identidad/);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS n FROM habits')).n, 24);
  });
  for (const config of [{ ...DEFAULT_DEMO, seed: 0 }, { ...DEFAULT_DEMO, habits: 241 }, { ...DEFAULT_DEMO, endDate: '0001-01-01' }]) {
    assert.throws(() => demoDatabaseName(config));
  }
});

test('populated 90-day v3 fixture migrates to v4 without losing entries, frequencies or snapshots', async () => {
  const legacyConfig = { ...DEFAULT_DEMO, version: 1 };
  await withFile(async (source) => {
    await seedDemo(source, legacyConfig);
    const sqlite = new DatabaseSync(':memory:'); const legacy = adapt(sqlite);
    try {
      await configureConnection(legacy);
      await assert.rejects(migrateDatabase({ ...legacy, async execAsync(sql) {
        if (sql.includes('ADD COLUMN created_local_date')) throw new Error('Stop at v3');
        return legacy.execAsync(sql);
      } }), /Stop at v3/);
      // Copy only columns actually supported by v3, in foreign-key order. No fake version tag.
      const tables = ['activities', 'categories', 'habits', 'habit_schedules', 'habit_entries'];
      for (const table of tables) {
        const columns = (await legacy.getAllAsync(`PRAGMA table_info(${table})`)).map(row => row.name);
        for (const row of await source.getAllAsync(`SELECT ${columns.join(',')} FROM ${table} ORDER BY id`)) {
          await legacy.runAsync(`INSERT INTO ${table}(${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
            ...columns.map(column => row[column]));
        }
      }
      const entryColumns = (await legacy.getAllAsync('PRAGMA table_info(habit_entries)')).map(row => row.name).join(',');
      const entries = JSON.stringify(await legacy.getAllAsync(`SELECT ${entryColumns} FROM habit_entries ORDER BY id`));
      const periods = JSON.stringify(await legacy.getAllAsync('SELECT * FROM habit_schedules ORDER BY id'));
      await migrateDatabase(legacy); await migrateDatabase(legacy);
      assert.equal(JSON.stringify(await legacy.getAllAsync(`SELECT ${entryColumns} FROM habit_entries ORDER BY id`)), entries);
      assert.equal(JSON.stringify(await legacy.getAllAsync('SELECT * FROM habit_schedules ORDER BY id')), periods);
      assert.equal((await legacy.getFirstAsync('SELECT count(*) AS n FROM habits')).n, 24);
      assert.equal((await legacy.getFirstAsync('SELECT count(*) AS n FROM habits WHERE archived_at IS NOT NULL AND archived_local_date IS NULL')).n, 4);
      for (const date of demoDates(DEFAULT_DEMO)) {
        const recorded = await legacy.getAllAsync('SELECT habit_id AS id, completed, habit_title AS title, category_name AS categoryName FROM habit_entries WHERE local_date = ?', date);
        const history = await listHistory(legacy, date, DEFAULT_DEMO.endDate);
        for (const row of recorded) {
          const actual = history.find(item => item.id === row.id);
          assert.equal(actual.completed, row.completed); assert.equal(actual.title, row.title);
          assert.equal(actual.categoryName, row.categoryName);
        }
      }
      assert.equal((await legacy.getFirstAsync('PRAGMA integrity_check')).integrity_check, 'ok');
      assert.equal(await legacy.getFirstAsync('PRAGMA foreign_key_check'), null);
    } finally { sqlite.close(); }
  }, demoDatabaseName(legacyConfig));
});

test('statistics match independent raw-row enumeration and entry SQL on reproducible 90-day fixtures', async (context) => {
  // Oracle loads each table separately, enumerates civil dates in JS and never
  // calls the production classifier/history/period query for expected counts.
  for (const config of [DEFAULT_DEMO, { ...DEFAULT_DEMO, seed: 222, habits: 240 }]) {
    await withFile(async (db, sqlite) => {
      await seedDemo(db, config);
      const before = await snapshot(db);
      const habits = await db.getAllAsync('SELECT * FROM habits');
      const entries = await db.getAllAsync('SELECT * FROM habit_entries');
      const schedules = await db.getAllAsync('SELECT * FROM habit_schedules');
      const indexedEntries = new Map(entries.map(e => [`${e.habit_id}:${e.local_date}`, e]));
      const indexedSchedules = new Map(habits.map(h => [h.id, schedules.filter(s => s.habit_id === h.id)]));
      const enumerate = (first, last, filter) => {
        const counts = emptyCounts();
        for (const cursor = new Date(`${first}T12:00:00Z`); cursor.toISOString().slice(0, 10) <= last; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
          const date = cursor.toISOString().slice(0, 10);
          for (const h of habits) {
            if (filter.habitId && h.id !== filter.habitId) continue;
            const entry = indexedEntries.get(`${h.id}:${date}`);
            if (entry) {
              if (!filter.categoryId || entry.category_id === filter.categoryId) counts[entry.completed ? 'done' : 'pending']++;
              continue;
            }
            if (date < h.created_local_date || (h.archived_local_date && date > h.archived_local_date)) continue;
            if (filter.categoryId) { counts.unknown++; continue; }
            const schedule = indexedSchedules.get(h.id).find(s => s.valid_from <= date && (!s.valid_until || date < s.valid_until));
            const weekdays = Array.from({ length: 7 }, (_, i) => i).filter(day => Math.floor(schedule.weekdays / 2 ** day) % 2);
            counts[weekdays.includes(cursor.getUTCDay()) ? 'missing' : 'rest']++;
          }
        }
        return counts;
      };
      let queries = 0; const plans = [];
      const tracked = { ...db, async getAllAsync(sql, ...params) {
        queries++;
        if (!plans.length) plans.push(...sqlite.prepare('EXPLAIN QUERY PLAN ' + sql).all(...params).map(row => row.detail));
        return db.getAllAsync(sql, ...params);
      } };
      const started = performance.now();
      for (const [first, last] of [
        ['2026-08-30', '2026-09-29'], ['2026-09-30', '2026-10-30'], ['2026-10-31', '2026-11-27'],
        ...['7', '30', 'month'].map(period => { const range = statisticsPeriod(period, config.endDate); return [range.first, range.last]; }),
      ]) {
        for (const filter of [{}, { habitId: 1 }, { habitId: 6 }, { categoryId: 1 }, { categoryId: 2, habitId: 1 }]) {
          const actual = await readStatistics(tracked, first, last, filter, config.endDate);
          assert.deepEqual(actual.counts, enumerate(first, last, filter));
          const independent = await db.getFirstAsync(`SELECT
            COUNT(CASE WHEN completed = 1 THEN 1 END) AS done,
            COUNT(CASE WHEN completed = 0 THEN 1 END) AS pending FROM habit_entries
            WHERE local_date BETWEEN ? AND ? AND (? IS NULL OR habit_id = ?)
              AND (? IS NULL OR category_id = ?)`, first, last,
          filter.habitId ?? null, filter.habitId ?? null, filter.categoryId ?? null, filter.categoryId ?? null);
          assert.equal(actual.counts.done, independent.done); assert.equal(actual.counts.pending, independent.pending);
        }
      }
      assert.equal(queries, 30); // One grouped SQL query per period/filter, not per cell.
      for (const index of ['sqlite_autoindex_habit_entries_1', 'sqlite_autoindex_habit_schedules_1']) {
        assert.ok(plans.some(line => line.includes(index)), index);
      }
      assert.equal(await snapshot(db), before); // Statistics are strictly read-only.
      assert.equal((await db.getFirstAsync('PRAGMA integrity_check')).integrity_check, 'ok');
      assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
      context.diagnostic(`${config.habits} habits: ${queries} aggregate queries + independent validation in ${Math.round(performance.now() - started)} ms (Node, not Android)`);
    }, demoDatabaseName(config));
  }
});

test('v2 demo contains reproducible boolean/quantity/duration, zero/null/positive values and compatible snapshots', async () => {
  await withFile(async (db) => {
    await seedDemo(db, DEFAULT_DEMO);
    const types = await db.getAllAsync('SELECT DISTINCT kind FROM habits ORDER BY kind');
    assert.deepEqual(types.map(r => r.kind), ['boolean', 'duration', 'quantity']);
    for (const kind of ['quantity', 'duration']) {
      const row = await db.getFirstAsync(`SELECT
        COUNT(CASE WHEN value = 0 THEN 1 END) AS zeros,
        COUNT(CASE WHEN value IS NULL THEN 1 END) AS missing,
        COUNT(CASE WHEN value > 0 THEN 1 END) AS positive FROM habit_entries WHERE kind = ?`, kind);
      assert.ok(row.zeros > 0); assert.ok(row.missing > 0); assert.ok(row.positive > 0);
    }
    assert.equal(await db.getFirstAsync(`SELECT e.id FROM habit_entries e JOIN habits h ON h.id = e.habit_id
      WHERE e.kind <> h.kind OR e.unit IS NOT h.unit OR (e.value IS NOT NULL AND typeof(e.value) <> 'integer') LIMIT 1`), null);
    const current = await listHistory(db, DEFAULT_DEMO.endDate, DEFAULT_DEMO.endDate);
    for (const kind of ['quantity', 'duration']) assert.ok(current.some(h => h.kind === kind && h.scheduled));
    assert.equal((await db.getFirstAsync('PRAGMA integrity_check')).integrity_check, 'ok');
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
  });
});

test('legacy v1 demo remains boolean, keeps edits on reopening and cannot be reseeded as v2', async () => {
  const legacy = { ...DEFAULT_DEMO, version: 1 };
  assert.notEqual(demoDatabaseName(legacy), demoDatabaseName(DEFAULT_DEMO));
  await withFile(async (db, sqlite, reopen) => {
    await seedDemo(db, legacy);
    assert.equal((await db.getFirstAsync("SELECT COUNT(*) AS n FROM habits WHERE kind <> 'boolean'")).n, 0);
    await db.runAsync('UPDATE habits SET title = ? WHERE id = ?', '[DEMO] Edición antigua conservada', 1);
    const before = await snapshot(db);
    db = await reopen();
    assert.equal(await seedDemo(db, legacy), false);
    await assert.rejects(seedDemo(db, DEFAULT_DEMO), /conexión no autorizada/);
    assert.equal(await snapshot(db), before);
  }, demoDatabaseName(legacy));
});

test('numeric aggregates and daily series match independent BigInt/JS calculations on reproducible DEMO v2', async (context) => {
  await withFile(async (db, sqlite) => {
    await seedDemo(db, DEFAULT_DEMO);
    const before = await snapshot(db);
    const habits = await db.getAllAsync("SELECT * FROM habits WHERE kind <> 'boolean'");
    const entries = await db.getAllAsync('SELECT * FROM habit_entries ORDER BY local_date');
    const schedules = await db.getAllAsync('SELECT * FROM habit_schedules');
    const indexedEntries = new Map(entries.map(e => [`${e.habit_id}:${e.local_date}`, e]));
    let comparisons = 0; const plans = [];
    const inspected = { ...db, async getFirstAsync(sql, ...params) {
      if (sql.includes('SUM(value)')) plans.push(...sqlite.prepare('EXPLAIN QUERY PLAN ' + sql).all(...params).map(p => p.detail));
      return db.getFirstAsync(sql, ...params);
    }, async getAllAsync(sql, ...params) {
      plans.push(...sqlite.prepare('EXPLAIN QUERY PLAN ' + sql).all(...params).map(p => p.detail));
      return db.getAllAsync(sql, ...params);
    } };
    for (const [first, last] of [
      ...['7', '30', 'month'].map(period => { const r = statisticsPeriod(period, DEFAULT_DEMO.endDate); return [r.first, r.last]; }),
      ['2026-09-28', '2026-10-28'],
    ]) for (const habit of habits) for (const category of [undefined, 1, 2, 3]) {
      const observed = entries.filter(e => e.habit_id === habit.id && e.local_date >= first && e.local_date <= last
        && (category === undefined || e.category_id === category) && e.value !== null);
      const total = observed.length ? Number(observed.reduce((n, e) => n + BigInt(e.value), 0n)) : null;
      const actual = await readQuantitativeStatistics(inspected, first, last, habit.id, category, DEFAULT_DEMO.endDate);
      assert.equal(actual.summary.count, observed.length); assert.equal(actual.summary.total, total);
      assert.equal(actual.summary.min, observed.length ? Math.min(...observed.map(e => e.value)) : null);
      assert.equal(actual.summary.max, observed.length ? Math.max(...observed.map(e => e.value)) : null);
      assert.equal(actual.summary.average, observed.length ? total / observed.length : null);
      const dates = [];
      for (const cursor = new Date(`${first}T12:00:00Z`); cursor.toISOString().slice(0, 10) <= last; cursor.setUTCDate(cursor.getUTCDate() + 1)) dates.push(cursor.toISOString().slice(0, 10));
      assert.deepEqual(actual.series.map(d => d.date), dates);
      for (const day of actual.series) {
        const entry = indexedEntries.get(`${habit.id}:${day.date}`);
        if (entry && (category === undefined || entry.category_id === category)) {
          assert.equal(day.value, entry.value); assert.equal(day.completed, entry.completed);
          assert.equal(day.title, entry.habit_title); assert.equal(day.categoryName, entry.category_name);
          assert.equal(day.state, entry.value === null ? 'noValue' : entry.value === 0 ? 'zero' : 'value');
        } else {
          assert.equal(day.value, null);
          if (entry) assert.equal(day.state, 'excluded');
          else if (day.date < habit.created_local_date || (habit.archived_local_date && day.date > habit.archived_local_date)) assert.equal(day.state, 'outside');
          else if (category !== undefined) assert.equal(day.state, 'unknown');
          else {
            const schedule = schedules.find(s => s.habit_id === habit.id && s.valid_from <= day.date && (!s.valid_until || day.date < s.valid_until));
            const weekday = new Date(`${day.date}T12:00:00Z`).getUTCDay();
            const programmed = Math.floor(schedule.weekdays / 2 ** weekday) % 2;
            assert.equal(day.state, programmed ? 'missing' : 'rest');
          }
        }
      }
      comparisons++;
    }
    assert.equal(comparisons, 240);
    for (const index of ['sqlite_autoindex_habit_entries_1', 'sqlite_autoindex_habit_schedules_1']) assert.ok(plans.some(p => p.includes(index)), index);
    assert.equal(await snapshot(db), before);
    assert.equal((await db.getFirstAsync('PRAGMA integrity_check')).integrity_check, 'ok');
    assert.equal(await db.getFirstAsync('PRAGMA foreign_key_check'), null);
    context.diagnostic(`${comparisons} numerical period/habit/category comparisons plus daily series; independent integer sums, states and snapshots.`);
  });
});
