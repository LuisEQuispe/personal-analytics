import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, basename } from 'node:path';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';
const { migrateDatabase, DATABASE_VERSION } = await loadDataModule('migrations');
const { configureConnection } = await loadDataModule('connection');
const habits = await loadDataModule('habits');
const { readExportRows } = await loadDataModule('record-export');
const { recordsCsv, CSV_HEADERS } = await loadDataModule('csv');
const { BusinessError } = await loadDataModule('errors');
const { DEFAULT_DEMO, demoDatabaseName, seedDemo } = await loadDataModule('demo');

// Independent RFC4180 reader: supports quoted commas, doubled quotes and embedded CR/LF.
function parse(csv) {
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 1; i < csv.length; i++) {
    const c = csv[i];
    if (c === '"') {
      if (quoted && csv[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\r')) {
      row.push(field); field = '';
      if (c === '\r') { assert.equal(csv[++i], '\n'); rows.push(row); row = []; }
    } else field += c;
  }
  assert.equal(quoted, false); assert.equal(field, ''); assert.deepEqual(row, []);
  return rows;
}
const objects = csv => { const [header, ...rows] = parse(csv); return rows.map(r => Object.fromEntries(header.map((key, i) => [key, r[i]]))); };
async function database(task) {
  const sqlite = new DatabaseSync(':memory:'); const db = adapt(sqlite);
  try { await configureConnection(db); await migrateDatabase(db); await task(db, sqlite); } finally { sqlite.close(); }
}
async function fixture(db) {
  await habits.saveCategory(db, 'Ficticia');
  await habits.saveCategory(db, 'Otra');
  for (const [title, kind, unit] of [['Booleano','boolean',null], ['Cantidad','quantity','ml'], ['Duración','duration','s']])
    await habits.saveHabit(db, title, 1, undefined, 127, '2026-10-01', {kind,unit});
  for (const [id, day, state, value] of [[1,'01',true,null],[1,'02',false,null],[2,'01',false,0],[2,'02',true,null],[2,'03',true,999999999999],[2,'04',false,1],[3,'01',false,123],[3,'02',true,0],[3,'03',true,null]])
    await habits.setEntry(db,id,`2026-11-${day}`,state,value);
}
test('CSV empty database has stable headers and no synthesized entries', async () => database(async db => {
  const csv = recordsCsv(await readExportRows(db), 'normal');
  assert.deepEqual(parse(csv), [[...CSV_HEADERS]]);
  assert.equal(CSV_HEADERS.join(','), 'csv_version,source,entry_id,habit_id,local_date,habit_title,category_id,category_name,type,state,value,value_is_null,unit,entry_created_at_utc,entry_updated_at_utc,habit_created_at_utc,habit_updated_at_utc,habit_archived_at_utc,habit_created_local_date,habit_archived_local_date');
}));
test('CSV exact decimals, canonical seconds, zero, NULL, boolean and independent states', async () => database(async db => {
  await fixture(db);
  const result = objects(recordsCsv(await readExportRows(db), 'normal'));
  assert.equal(result.length,9);
  assert.deepEqual(result.filter(r=>r.type==='quantity').map(r=>[r.value,r.value_is_null,r.unit,r.state]), [['0','0','ml','pending'],['','1','ml','done'],['999999999.999','0','ml','done'],['0.001','0','ml','pending']]);
  assert.deepEqual(result.filter(r=>r.type==='duration').map(r=>[r.value,r.value_is_null,r.unit]), [['123','0','s'],['0','0','s'],['','1','s']]);
  assert.deepEqual(result.filter(r=>r.type==='boolean').map(r=>[r.value,r.value_is_null,r.unit,r.state]), [['','1','','done'],['','1','','pending']]);
  for (const row of result) { assert.equal(row.source,'normal'); assert.match(row.local_date,/^\d{4}-\d{2}-\d{2}$/); assert.match(row.entry_created_at_utc,/Z$/); }
}));
test('CSV filters inclusive dates, IDs and historical category; archive and rename preserve snapshots', async () => database(async (db, sqlite) => {
  await fixture(db);
  await habits.saveHabit(db,'Nuevo',2,2,127,'2026-11-05',{kind:'quantity',unit:'ml'});
  await habits.archiveHabit(db,2,'2026-11-06');
  const before = JSON.stringify(sqlite.prepare('SELECT * FROM habit_entries ORDER BY id').all());
  const rows = await readExportRows(db,{first:'2026-11-01',last:'2026-11-03',habitId:2,categoryId:1});
  assert.equal(rows.length,3); assert.equal(rows[0].habit_title,'Cantidad'); assert.equal(rows[0].category_name,'Ficticia'); assert.ok(rows[0].habit_archived_at_utc);
  assert.equal((await readExportRows(db,{habitId:2,categoryId:2})).length,0);
  assert.equal((await readExportRows(db,{habitId:999})).length,0);
  assert.equal((await readExportRows(db,{first:'0001-01-01',last:'9999-12-31'})).length,9);
  assert.equal((await readExportRows(db,{first:'2026-11-03',last:'2026-11-03'})).length,2);
  const expected = sqlite.prepare('SELECT id FROM habit_entries WHERE local_date >= ? AND local_date <= ? AND habit_id = ? AND category_id = ? ORDER BY local_date,habit_id,id').all('2026-11-01','2026-11-03',2,1).map(r=>r.id);
  assert.deepEqual(rows.map(r=>r.entry_id),expected);
  assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM habit_entries ORDER BY id').all()),before);
  assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(sqlite.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
}));
test('CSV rejects invalid filters and preserves original database errors', async () => database(async db => {
  for (const filter of [{first:'2026-01-01'},{last:'2026-01-01'},{first:'2026-02-30',last:'2026-03-01'},{first:'2026-02-01',last:'2026-01-01'},{habitId:0},{categoryId:NaN},{habitId:1.5},{categoryId:'1 OR 1=1'}])
    await assert.rejects(async()=>readExportRows(db,filter), BusinessError);
  const original=new Error('SQLite original');
  await assert.rejects(readExportRows({getAllAsync:async()=>{throw original;}}), error=>error===original);
}));
test('CSV UTF8 quotes commas/newlines/quotes and protects spreadsheet formula text', async () => database(async db => {
  await fixture(db); const [base]=await readExportRows(db);
  const safe=['Árbol, "ficticio"\r\nsegunda línea 🍀', 'Texto =SUM(1,2)', "O'Brien"];
  const dangerous=['=1+1','+1','-1','@SUM(1)', '\ttexto','\rtexto','\ntexto','  =1','\u200b=1','＝1','＋1','－1','＠SUM(1)'];
  for (const text of [...safe,...dangerous]) {
    const csv=recordsCsv([{...base,habit_title:text,category_name:text}], 'demo');
    assert.equal(Buffer.from(csv,'utf8').toString('utf8'),csv);
    const [row]=objects(csv); const expected=dangerous.includes(text)?`'${text}`:text;
    assert.equal(row.habit_title,expected); assert.equal(row.category_name,expected); assert.equal(row.source,'demo');
    assert.equal(parse(csv)[1].length,CSV_HEADERS.length);
  }
}));
test('CSV reproducible DEMO rows match independent SQL for combined filters and do not mutate data', async () => {
  const directory=mkdtempSync(join(tmpdir(),'analytics-csv-test-'));
  const sqlite=new DatabaseSync(join(directory,demoDatabaseName(DEFAULT_DEMO))); const db=adapt(sqlite);
  try {
    await configureConnection(db); await migrateDatabase(db); await seedDemo(db,DEFAULT_DEMO);
    const before=JSON.stringify(sqlite.prepare('SELECT * FROM habit_entries ORDER BY id').all());
    for(const filter of [{},{first:'2026-10-01',last:'2026-10-31'},{habitId:5},{categoryId:1},{first:'2026-11-01',last:'2026-11-27',habitId:8,categoryId:2}]) {
      const exported=objects(recordsCsv(await readExportRows(db,filter),'demo'));
      const independent=sqlite.prepare(`SELECT * FROM habit_entries WHERE (? IS NULL OR local_date>=?) AND (? IS NULL OR local_date<=?) AND (? IS NULL OR habit_id=?) AND (? IS NULL OR category_id=?) ORDER BY local_date,habit_id,id`).all(filter.first??null,filter.first??null,filter.last??null,filter.last??null,filter.habitId??null,filter.habitId??null,filter.categoryId??null,filter.categoryId??null);
      assert.equal(exported.length,independent.length);
      assert.deepEqual(exported.map(r=>Number(r.entry_id)),independent.map(r=>r.id));
      for(let i=0;i<exported.length;i++) {
        const actual=exported[i], expected=independent[i];
        assert.equal(actual.habit_title,expected.habit_title); assert.equal(actual.category_name,expected.category_name);
        const decimal=expected.value===null?'':expected.kind==='quantity' ? `${Math.trunc(expected.value/1000)}${expected.value%1000?'.'+String(expected.value%1000).padStart(3,'0').replace(/0+$/,''):''}`:String(expected.value);
        assert.equal(actual.value,decimal); assert.equal(actual.type,expected.kind); assert.equal(actual.unit,expected.unit??'');
      }
    }
    assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM habit_entries ORDER BY id').all()),before);
    await migrateDatabase(db); assert.equal(sqlite.prepare('PRAGMA user_version').get().user_version,DATABASE_VERSION);
    assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { sqlite.close(); assert.equal(dirname(resolve(directory)),resolve(tmpdir())); assert.match(basename(directory),/^analytics-csv-test-/); rmSync(directory,{recursive:true,force:true}); }
});
