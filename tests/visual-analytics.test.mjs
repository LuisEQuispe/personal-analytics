import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';

const { migrateDatabase } = await loadDataModule('migrations');
const { saveCategory, saveHabit, setEntry, archiveHabit } = await loadDataModule('habits');
const { readVisualAnalytics, median, numericWeekdays, seriesSegments } = await loadDataModule('visual-analytics');
const { statisticsPeriod, emptyCounts, statisticsChoices } = await loadDataModule('statistics');
const { readQuantitativeStatistics } = await loadDataModule('quantitative-statistics');
const { listHistory, historyState } = await loadDataModule('history');
const { DEFAULT_DEMO, demoDates, demoDatabaseName, seedDemo } = await loadDataModule('demo');
const { weekday } = await loadDataModule('dates');

async function withMemory(task) {
  const sqlite = new DatabaseSync(':memory:'), db = adapt(sqlite);
  try { await migrateDatabase(db); await task(db, sqlite); } finally { sqlite.close(); }
}

test('visual analytics: 90 inclusive local days, leap boundaries, empty ranges and invalid filters', async () => {
  assert.deepEqual(statisticsPeriod('90', '2024-03-01'), { first: '2023-12-03', last: '2024-03-01' });
  await withMemory(async db => {
    const result = await readVisualAnalytics(db, '2024-01-01', '2024-03-30', {}, '2024-03-30');
    assert.equal(result.daily.length, 90); assert.deepEqual(result.counts, emptyCounts());
    assert.equal(result.coverage, null); assert.equal(result.doneAmongRecorded, null);
    assert.ok(result.weekdays.every(day => day.knownDays === 0));
    assert.equal(result.daily[59].date, '2024-02-29');
    for (const [first, last, filter] of [['2024-01-01','2024-03-31',{}],['2024-03-02','2024-03-01',{}],['2024-03-01','2024-03-31',{}],['2024-02-30','2024-03-01',{}],['2024-03-01','2024-03-01',{habitId:'1 OR 1=1'}]]) {
      await assert.rejects(readVisualAnalytics(db,first,last,filter,'2024-03-30'));
    }
    assert.equal((await readVisualAnalytics(db,'0001-01-01','0001-01-01',{},'0001-01-01')).daily.length,1);
    assert.equal((await readVisualAnalytics(db,'9999-12-31','9999-12-31',{},'9999-12-31')).daily.length,1);
  });
});

test('visual analytics: independent entries SQL agrees with series, category denominators and historical filters', async () => {
  await withMemory(async (db, sqlite) => {
    await saveCategory(db,'Antes'); await saveCategory(db,'Después');
    await saveHabit(db,'Original',1,undefined,127,'2026-11-01');
    await setEntry(db,1,'2026-11-01',true);
    await saveHabit(db,'Renombrado',2,1,62,'2026-11-02');
    await setEntry(db,1,'2026-11-03',false); await archiveHabit(db,1,'2026-11-06');
    const result = await readVisualAnalytics(db,'2026-11-01','2026-11-10',{},'2026-11-10');
    const actual = sqlite.prepare('SELECT completed, COUNT(*) n FROM habit_entries WHERE local_date BETWEEN ? AND ? GROUP BY completed').all('2026-11-01','2026-11-10');
    assert.equal(result.recorded,actual.reduce((n,row)=>n+row.n,0));
    assert.equal(result.daily.reduce((n,day)=>n+day.recorded,0),result.recorded);
    assert.equal(result.categoryComparisons.reduce((n,row)=>n+row.recorded,0),result.recorded);
    assert.deepEqual(result.categoryComparisons.map(row=>[row.name,row.done,row.pending]),[['Antes',1,0],['Después',0,1]]);
    assert.equal(result.weekdays.reduce((n,day)=>n+day.recorded,0),result.recorded);
    assert.ok(result.daily.filter(day=>day.date>'2026-11-06').every(day=>Object.keys(emptyCounts()).every(key=>day[key]===0)));
    const category = await readVisualAnalytics(db,'2026-11-01','2026-11-10',{categoryId:1},'2026-11-10');
    assert.equal(category.recorded,1); assert.equal(category.coverage,null); assert.ok(category.counts.unknown>0);
    assert.equal((await listHistory(db,'2026-11-01','2026-11-10',{habitId:1,categoryId:1}))[0].title,'Original');
    assert.equal((await listHistory(db,'2026-11-01','2026-11-10',{categoryId:2})).length,0);
    assert.equal((await statisticsChoices(db)).habits[0].archived,1);
  });
});

test('visual analytics: medians retain zero, half-thousandths, input order and numeric precision', () => {
  assert.equal(median([]),null); assert.equal(median([0]),0); assert.equal(median([2,0,1]),1);
  const values=[3,0,2,1]; assert.equal(median(values),1.5); assert.deepEqual(values,[3,0,2,1]);
  assert.equal(median([999999999999,999999999998]),999999999998.5);
  assert.throws(()=>median([NaN])); assert.throws(()=>median([0.1]));
});

test('visual analytics: extended numeric periods include NULL/zero/status independently and keep units isolated', async () => {
  await withMemory(async (db,sqlite) => {
    await saveCategory(db,'Mediciones');
    await saveHabit(db,'Cantidad',1,undefined,127,'2026-09-01',{kind:'quantity',unit:'ml'});
    await saveHabit(db,'Tiempo',1,undefined,127,'2026-09-01',{kind:'duration',unit:'s'});
    for (const [date,value,status] of [['2026-09-01',0,true],['2026-09-15',1,false],['2026-09-08',null,true],['2026-11-27',2,true]]) await setEntry(db,1,date,status,value);
    await setEntry(db,2,'2026-09-01',true,60);
    const result=await readQuantitativeStatistics(db,'2026-09-01','2026-11-29',1,undefined,'2026-11-29',90);
    assert.equal(result.series.length,90); assert.equal(result.summary.count,3); assert.equal(result.summary.total,3);
    assert.equal(median(result.series.filter(day=>day.state==='value'||day.state==='zero').map(day=>day.value)),1);
    const weeks=numericWeekdays(result.series); assert.equal(weeks.reduce((n,day)=>n+day.count,0),3);
    assert.equal(weeks[2].average,0.5); // Two Tuesdays: zero + 1; NULL Tuesday excluded.
    const independent=sqlite.prepare('SELECT value FROM habit_entries WHERE habit_id=? AND value IS NOT NULL ORDER BY value').all(1).map(row=>row.value);
    assert.equal(result.summary.average,independent.reduce((a,b)=>a+b,0)/independent.length);
    // Unsupported external tampering is simulated only in this disposable in-memory database.
    await db.execAsync('DROP TRIGGER entries_measurement_insert');
    await db.runAsync('INSERT INTO habit_entries(habit_id,local_date,completed,habit_title,category_id,category_name,kind,unit,value) VALUES (?,?,?,?,?,?,?,?,?)',1,'2026-09-03',1,'Ficticio',1,'Mediciones','quantity','km',1000);
    await assert.rejects(readQuantitativeStatistics(db,'2026-09-01','2026-11-29',1,undefined,'2026-11-29',90),/incompatible/);
  });
});

test('visual analytics: unknown schedule gaps remain unknown in day history, never rest', async () => {
  await withMemory(async db => {
    await saveCategory(db,'Ficticia'); await saveHabit(db,'Con hueco',1,undefined,127,'2026-11-01');
    await db.runAsync('UPDATE habit_schedules SET valid_from = ? WHERE habit_id = ?','2026-11-03',1);
    const history=await listHistory(db,'2026-11-02','2026-11-03');
    assert.equal(history[0].scheduled,null); assert.equal(historyState(history[0]),'Información desconocida');
    assert.equal((await readVisualAnalytics(db,'2026-11-02','2026-11-02',{},'2026-11-03')).counts.unknown,1);
  });
});

test('visual analytics: 240-habit reproducible fixture agrees with independent lifecycle oracle and uses indexed constant-query reads', async t => {
  const directory=mkdtempSync(join(tmpdir(),'paa-visual-test-'));
  const config={...DEFAULT_DEMO,habits:240}, sqlite=new DatabaseSync(join(directory,demoDatabaseName(config))), db=adapt(sqlite);
  try {
    await migrateDatabase(db); await seedDemo(db,config);
    const dates=demoDates(config), expected=emptyCounts();
    const habits=sqlite.prepare('SELECT * FROM habits').all(), schedules=sqlite.prepare('SELECT * FROM habit_schedules').all();
    const entries=new Map(sqlite.prepare('SELECT * FROM habit_entries').all().map(row=>[`${row.habit_id}:${row.local_date}`,row]));
    for(const date of dates) for(const habit of habits) {
      const entry=entries.get(`${habit.id}:${date}`);
      if(entry){expected[entry.completed?'done':'pending']++;continue;}
      if(habit.created_local_date && habit.created_local_date>date || habit.archived_local_date && habit.archived_local_date<date)continue;
      const schedule=schedules.find(row=>row.habit_id===habit.id&&row.valid_from<=date&&(!row.valid_until||row.valid_until>date));
      const unknown=!habit.created_local_date || habit.archived_at&&!habit.archived_local_date || !schedule;
      expected[unknown?'unknown':schedule.weekdays&(1<<weekday(date))?'missing':'rest']++;
    }
    let calls=0,plan;
    const counted={getAllAsync:async(sql,...params)=>{calls++;plan=sqlite.prepare('EXPLAIN QUERY PLAN '+sql).all(...params);return db.getAllAsync(sql,...params);}};
    const started=performance.now(), result=await readVisualAnalytics(counted,dates[0],dates.at(-1),{},dates.at(-1)), elapsed=performance.now()-started;
    assert.deepEqual(result.counts,expected); assert.equal(calls,1); assert.equal(result.daily.length,90);
    assert.equal(result.recorded,entries.size); assert.ok(elapsed<5000,'bounded fixture query must finish under 5s');
    assert.ok(plan.some(row=>/SEARCH e USING INDEX/.test(row.detail)),JSON.stringify(plan));
    assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.equal(sqlite.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    t.diagnostic(`240 habits, ${entries.size} entries, one analytical query: ${elapsed.toFixed(1)}ms; entry index confirmed`);
  } finally {
    sqlite.close(); assert.equal(dirname(resolve(directory)),resolve(tmpdir())); assert.match(basename(directory),/^paa-visual-test-/);
    rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:20});
  }
});


test('visual analytics: plotted series never bridges NULL, rest or missing observations and retains zero', () => {
  assert.deepEqual(seriesSegments([{value:null},{value:0},{value:2},{value:null},{value:4},{value:null}]), [[{index:1,value:0},{index:2,value:2}],[{index:4,value:4}]]);
  assert.deepEqual(seriesSegments([{value:null},{value:null}]),[]);
});
