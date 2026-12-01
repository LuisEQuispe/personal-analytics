import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename, resolve } from 'node:path';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';
const { migrateDatabase, DATABASE_VERSION } = await loadDataModule('migrations');
const h = await loadDataModule('habits');
const { normalizeQuantityUnit, validateMeasurement, QUANTITY_UNITS, formatValue, formatNumericIndicator } = await loadDataModule('measurements');
const { listHistory } = await loadDataModule('history');
const { readQuantitativeStatistics } = await loadDataModule('quantitative-statistics');
const { readExportRows } = await loadDataModule('record-export');
const { recordsCsv } = await loadDataModule('csv');
const { stampBackup, validateBackup, upgradeBackupCopy } = await loadDataModule('backup-validation');
const identity = { mode: 'normal', target: 'personal-analytics.db' };
const time = '2026-11-30T12:00:00.000Z';
const create = (db, name, unit) => h.saveHabit(db, name, 1, undefined, 127, '2026-11-01', {kind:'quantity',unit});
async function fixture(fn, version = DATABASE_VERSION) {
 const sql=new DatabaseSync(':memory:'),db=adapt(sql);try{await migrateDatabase(db,version);await h.saveCategory(db,'Ficticia');await fn(db,sql);}finally{sql.close();}
}
async function verify(db) {const ref=new DatabaseSync(':memory:');try{return await validateBackup(db,adapt(ref),identity);}finally{ref.close();}}

test('units: catalog and custom input reuse names, retain case-sensitive symbols and reject unsafe text',()=>{
 for(const unit of ['count','ml','km','pages','steps','kg','g','L','m','cm','times','chapters','exercises','lessons']){assert(Object.hasOwn(QUANTITY_UNITS,unit));validateMeasurement({kind:'quantity',unit});}
 assert.equal(normalizeQuantityUnit('  repeticiones   lentas  '),'repeticiones lentas');
 assert.equal(normalizeQuantityUnit('CAPÍTULOS'),'chapters');assert.equal(normalizeQuantityUnit('Kilogramos'),'kg');
 assert.equal(normalizeQuantityUnit('l'),'L');assert.equal(normalizeQuantityUnit('mL'),'ml');assert.equal(normalizeQuantityUnit('ML'),'ML');
 for(const unit of ['mPa','MPa','kg/m²','%','sesiones','cafe\u0301'])assert.equal(normalizeQuantityUnit(unit),unit.normalize('NFC'));
 for(const unit of ['', '  ', 'a'.repeat(33),'a\n','a\t','a\0','a\u200b','a\u202e','a\u00a0b','=SUM(A1)','+kg','@unit','-kg',"kg'; DROP TABLE habits",'<kg>','🧪','s'])assert.throws(()=>normalizeQuantityUnit(unit));
 for(const [kind,unit] of [['boolean',null],['duration','s']])validateMeasurement({kind,unit});
 assert.equal(formatValue('quantity','sesiones',0),'0 sesiones');assert.equal(formatNumericIndicator({kind:'quantity',unit:'kg/m²'},1234),'1,234 kg/m²');
});

test('units: schema6 migration preserves every business row, ID, dependency, snapshot and measurement lock',async()=>fixture(async(db,sql)=>{
 await create(db,'Original','ml');await h.setEntry(db,1,'2026-11-01',true,12345);await h.archiveHabit(db,1,'2026-11-03');await h.reactivateHabit(db,1,'2026-11-07');
 await db.runAsync('INSERT INTO activities(title) VALUES (?)','Legado');await stampBackup(db,identity,time);
 const tables=['activities','categories','habits','habit_entries','habit_schedules','habit_inactive_periods'];const rows=new Map(tables.map(t=>[t,sql.prepare(`SELECT * FROM ${t}`).all()]));
 const objects=sql.prepare("SELECT name,sql FROM sqlite_master WHERE type IN('index','trigger') AND sql IS NOT NULL ORDER BY name").all();
 await migrateDatabase(db);await migrateDatabase(db);
 for(const t of tables)assert.deepEqual(sql.prepare(`SELECT * FROM ${t}`).all(),rows.get(t));
 assert.deepEqual(sql.prepare("SELECT name,sql FROM sqlite_master WHERE type IN('index','trigger') AND sql IS NOT NULL ORDER BY name").all(),objects);
 assert.equal(sql.prepare('PRAGMA foreign_keys').get().foreign_keys,1);assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);await verify(db);
 await assert.rejects(db.runAsync("UPDATE habits SET unit='kg' WHERE id=1"),/locked/);
 assert.equal(sql.prepare('SELECT schema_version FROM app_backup').get().schema_version,7);
},6));

test('units: migration failure rolls back table replacement and manifest, restores FK enforcement, then retries safely',async()=>fixture(async(db,sql)=>{
 await create(db,'Conservar','steps');await h.setEntry(db,1,'2026-11-01',false,0);await stampBackup(db,identity,time);
 const before=sql.prepare("SELECT type,name,sql FROM sqlite_master ORDER BY type,name").all();
 await assert.rejects(migrateDatabase({...db,execAsync:async s=>{await db.execAsync(s);if(s.includes('ALTER TABLE habits_v7'))throw Error('Injected interruption');}}),/Injected/);
 assert.deepEqual(sql.prepare("SELECT type,name,sql FROM sqlite_master ORDER BY type,name").all(),before);assert.equal(sql.prepare('PRAGMA user_version').get().user_version,6);assert.equal(sql.prepare('PRAGMA foreign_keys').get().foreign_keys,1);assert.equal(sql.prepare('SELECT value FROM habit_entries').get().value,0);
 await migrateDatabase(db);await verify(db);
},6));

test('units: every new unit persists and supports history, numeric aggregates, zero/NULL and exact CSV snapshots',async()=>fixture(async(db,sql)=>{
 const units=['kg','g','L','m','cm','times','chapters','exercises','lessons','repeticiones lentas','MPa'];
 for(const [i,unit] of units.entries()){await create(db,'Medición '+i,unit);await h.setEntry(db,i+1,'2026-11-01',true,12345);await h.setEntry(db,i+1,'2026-11-02',false,0);await h.setEntry(db,i+1,'2026-11-03',true,null);
  const data=await readQuantitativeStatistics(db,'2026-11-01','2026-11-04',i+1,undefined,'2026-11-04');assert.equal(data.habit.unit,unit);assert.equal(data.summary.total,12345);assert.equal(data.summary.count,2);assert.equal(data.summary.average,6172.5);assert.deepEqual(data.series.map(d=>d.state),['value','zero','noValue','missing']);
  const rows=await readExportRows(db,{habitId:i+1});assert.deepEqual(rows.map(r=>r.unit),[unit,unit,unit]);const csv=recordsCsv(rows,'normal');assert(csv.includes('"12.345"'));assert(csv.includes('"'+unit+'"'));
 }
 const history=await listHistory(db,'2026-11-01','2026-11-01');assert.equal(history.length,units.length);assert.deepEqual(history.map(r=>r.unit).sort(),[...units].sort());
 assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 for(const unit of ['', ' a','a  b','a\t','a'.repeat(33),'x;y'])await assert.rejects(db.runAsync('INSERT INTO habits(category_id,title,title_key,kind,unit) VALUES(1,?,?,?,?)','Inválido','invalid','quantity',unit),/CHECK/);
}));

test('units: consistent WAL backup, isolated restore, reopening and old schema6 backup upgrade retain values and identities',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'paa-units-'));let active,copy;
 try{active=new DatabaseSync(join(dir,'source.db'));const db=adapt(active);await migrateDatabase(db);await h.saveCategory(db,'Ficticia');await create(db,'Nuevo','kg/m²');await h.setEntry(db,1,'2026-11-01',true,12345);
  const saved=join(dir,'backup.db');await backup(active,saved);copy=new DatabaseSync(saved);await stampBackup(adapt(copy),identity,time);await verify(adapt(copy));copy.close();copy=new DatabaseSync(saved);await verify(adapt(copy));assert.equal(copy.prepare('SELECT unit FROM habits').get().unit,'kg/m²');assert.equal(copy.prepare('SELECT value FROM habit_entries').get().value,12345);
  const old=new DatabaseSync(join(dir,'old.db'));try{await migrateDatabase(adapt(old),6);await h.saveCategory(adapt(old),'Legada');await create(adapt(old),'Legado','pages');await h.setEntry(adapt(old),1,'2026-11-01',false,0);await stampBackup(adapt(old),identity,time);await backup(old,join(dir,'old-candidate.db'));const candidate=new DatabaseSync(join(dir,'old-candidate.db'));try{await upgradeBackupCopy(adapt(candidate),identity,()=>verify(adapt(candidate)));await verify(adapt(candidate));assert.equal(candidate.prepare('PRAGMA user_version').get().user_version,7);assert.equal(candidate.prepare('SELECT value FROM habit_entries').get().value,0);assert.equal(old.prepare('PRAGMA user_version').get().user_version,6);}finally{candidate.close();}}finally{old.close();}
 }finally{copy?.close();active?.close();assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.match(basename(dir),/^paa-units-/);rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:20});}
});

test('units: restored candidates reject noncanonical, invisible or invalid custom identifiers without changing active data',async()=>fixture(async(db,sql)=>{
 await create(db,'Original','kg');await h.setEntry(db,1,'2026-11-01',true,0);await stampBackup(db,identity,time);const before=sql.prepare('SELECT * FROM habit_entries').all();
 for(const unit of ['1abc','a\u200b','mL']) {
  // These strings meet SQLite's structural bounds but fail the Unicode/name contract.
  await db.runAsync('INSERT INTO habits(category_id,title,title_key,kind,unit) VALUES(1,?,?,?,?)','Candidata','candidate','quantity',unit);
  await assert.rejects(verify(db));await db.runAsync("DELETE FROM habits WHERE title_key='candidate'");
 }
 assert.deepEqual(sql.prepare('SELECT * FROM habit_entries').all(),before);await verify(db);
}));
