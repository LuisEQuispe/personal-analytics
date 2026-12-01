import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';
const h=await loadDataModule('habits');
const {migrateDatabase,DATABASE_VERSION}=await loadDataModule('migrations');
const {configureConnection}=await loadDataModule('connection');
const {listHistory,historyState}=await loadDataModule('history');
const {readStatistics}=await loadDataModule('statistics');
const {readExportRows}=await loadDataModule('record-export');
const {stampBackup,validateBackup,upgradeBackupCopy}=await loadDataModule('backup-validation');
const identity={mode:'normal',target:'personal-analytics.db'};
async function fixture(task){const sql=new DatabaseSync(':memory:'),db=adapt(sql);try{
 await configureConnection(db);await migrateDatabase(db);
 await h.saveCategory(db,'Ficticia');await h.saveCategory(db,'Otra');
 await h.saveHabit(db,'Ficticio A',1,undefined,127,'2026-11-01');
 await h.saveHabit(db,'Ficticio B',1,undefined,127,'2026-11-01');
 await task(db,sql);
 assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
}finally{sql.close();}}

test('daily read loads categories and habits once, derives Today consistently and recovers after read failure',()=>fixture(async(db)=>{
 let reads=0;const measured={...db,getAllAsync:async(...args)=>{reads++;return db.getAllAsync(...args);}};
 const view=await h.loadDailyView(measured,'2026-11-01');assert.equal(reads,2);
 assert.deepEqual(view.day,await h.listDay(db,'2026-11-01'));
 await assert.rejects(h.loadDailyView({...db,getAllAsync:async()=>{throw Error('read failure');}},'2026-11-01'),/read failure/);
 assert.equal((await h.loadDailyView(db,'2026-11-01')).habits.length,2);
}));
test('daily read holds one access slot so a queued mutation cannot mix category and habit snapshots',()=>fixture(async(db)=>{
 let release,entered;const gate=new Promise(r=>{release=r;});const started=new Promise(r=>{entered=r;});
 const pending=h.loadDailyView({...db,getAllAsync:async(sql,...args)=>{
   const rows=await db.getAllAsync(sql,...args);if(sql.startsWith('SELECT id, name')){entered();await gate;}return rows;
 }},'2026-11-01');
 await started;
 const write=h.saveCategory(db,'Renombrada',1);release();
 const view=await pending;await write;
 assert.equal(view.categories[0].name,'Ficticia');assert.equal(view.habits[0].categoryName,'Ficticia');
 assert.equal((await h.loadDailyView(db,'2026-11-01')).habits[0].categoryName,'Renombrada');
}));

test('management: delete empty, recorded and archived habits without affecting shared categories or unrelated rows',()=>fixture(async(db,sql)=>{
 await h.setEntry(db,1,'2026-11-01',true);await h.setEntry(db,2,'2026-11-01',false);
 await h.archiveHabit(db,1,'2026-11-02');await h.reactivateHabit(db,1,'2026-11-05');await h.archiveHabit(db,1,'2026-11-06');
 const other=sql.prepare('SELECT * FROM habit_entries WHERE habit_id=2').all();
 await h.deleteHabit(db,1,1);
 assert.deepEqual(sql.prepare('SELECT * FROM habit_entries').all(),other);
 for(const table of ['habit_schedules','habit_inactive_periods'])assert.equal(sql.prepare(`SELECT count(*) n FROM ${table} WHERE habit_id=1`).get().n,0);
 assert.equal((await h.listCategories(db)).length,2);
 await h.saveHabit(db,'Vacío',1,undefined,127,'2026-11-01');await h.deleteHabit(db,3,0);
 await assert.rejects(h.deleteHabit(db,1,0));
}));
test('management: rollback after child deletion and stale confirmation preserve the complete habit',()=>fixture(async(db,sql)=>{
 await h.setEntry(db,1,'2026-11-01',true);
 await assert.rejects(h.deleteHabit(db,1,0),/cambiaron/);
 sql.exec("CREATE TRIGGER fail_delete BEFORE DELETE ON habits BEGIN SELECT RAISE(ABORT,'injected failure'); END;");
 await assert.rejects(h.deleteHabit(db,1,1),/injected failure/);
 assert.equal(await h.habitEntryCount(db,1),1);assert.equal(sql.prepare('SELECT count(*) n FROM habit_schedules WHERE habit_id=1').get().n,1);
 sql.exec('DROP TRIGGER fail_delete');await h.deleteHabit(db,1,1);
}));
test('management: delete empty categories, reassign habits, retain historical category references and snapshots',()=>fixture(async(db,sql)=>{
 await assert.rejects(h.deleteCategory(db,1),/contiene hábitos/);
 await h.setEntry(db,1,'2026-11-01',true);
 await h.saveHabit(db,'Nuevo nombre',2,1,127,'2026-11-02');await h.saveHabit(db,'Ficticio B',2,2,127,'2026-11-02');
 await assert.rejects(h.deleteCategory(db,1),/históricos/);
 assert.equal((await listHistory(db,'2026-11-01','2026-11-05'))[0].categoryName,'Ficticia');
 await h.saveCategory(db,'Vacía');await h.deleteCategory(db,3);
 assert.equal(sql.prepare('SELECT count(*) n FROM categories').get().n,2);
}));
test('management: reactivation preserves historical frequencies, snapshots and explicit inactive periods across cycles',()=>fixture(async(db,sql)=>{
 await h.setEntry(db,1,'2026-11-02',true);await h.archiveHabit(db,1,'2026-11-02');
 await h.reactivateHabit(db,1,'2026-11-06');
 assert.equal(historyState((await listHistory(db,'2026-11-03','2026-11-10'))[0]),'No programado');
 assert.equal((await listHistory(db,'2026-11-02','2026-11-10'))[0].completed,1);
 assert.equal((await h.listDay(db,'2026-11-03')).some(x=>x.id===1),false);
 await assert.rejects(h.setEntry(db,1,'2026-11-04',true));
 const stats=await readStatistics(db,'2026-11-01','2026-11-06',{habitId:1},'2026-11-10');
 assert.deepEqual(stats.counts,{done:1,pending:0,missing:2,rest:3,unknown:0});
 await assert.rejects(h.reactivateHabit(db,1,'2026-11-06'),/activo/);
 await h.archiveHabit(db,1,'2026-11-07');await h.reactivateHabit(db,1,'2026-11-10');
 assert.equal(sql.prepare('SELECT count(*) n FROM habit_inactive_periods').get().n,2);
 assert.throws(()=>sql.prepare('INSERT INTO habit_inactive_periods(habit_id,valid_from,valid_until) VALUES(?,?,?)').run(1,'2026-11-04','2026-11-09'),/Overlapping/);
}));
test('management: same-day reactivation, clock reversal and unknown legacy dates remain safe',()=>fixture(async(db,sql)=>{
 await h.archiveHabit(db,1,'2026-11-02');await assert.rejects(h.reactivateHabit(db,1,'2026-11-01'),/fecha/);
 await h.reactivateHabit(db,1,'2026-11-02');assert.equal(sql.prepare('SELECT count(*) n FROM habit_inactive_periods').get().n,0);
 await h.archiveHabit(db,1,'2026-11-03');sql.exec('UPDATE habits SET archived_local_date=NULL WHERE id=1');
 await assert.rejects(h.reactivateHabit(db,1,'2026-11-04'),/No se conoce/);
 assert.notEqual(sql.prepare('SELECT archived_at FROM habits WHERE id=1').get().archived_at,null);
}));
test('management: correct zero, NULL and state, remove today only, update aggregates and export without duplicate entries',()=>fixture(async(db)=>{
 await h.saveHabit(db,'Medición',2,undefined,127,'2026-11-01',{kind:'quantity',unit:'ml'});
 await Promise.all([h.setEntry(db,3,'2026-11-01',true,0),h.setEntry(db,3,'2026-11-01',false,null)]);
 assert.equal(await h.habitEntryCount(db,3),1);
 let rows=await readExportRows(db,{habitId:3});assert.equal(rows[0].completed,0);assert.equal(rows[0].value,null);
 await h.setEntry(db,3,'2026-11-01',true,12345);
 await assert.rejects(h.removeEntry(db,3,'2026-11-01','2026-11-02'),/actual/);
 await Promise.all([h.removeEntry(db,3,'2026-11-01','2026-11-01'),h.removeEntry(db,3,'2026-11-01','2026-11-01')]);
 assert.equal((await readExportRows(db,{habitId:3})).length,0);
 const stats=await readStatistics(db,'2026-11-01','2026-11-01',{habitId:3},'2026-11-01');assert.equal(stats.counts.missing,1);assert.equal(stats.recorded,0);
}));
test('management: migration 5→6 is atomic, idempotent and preserves every old business row',async()=>{
 const sql=new DatabaseSync(':memory:'),db=adapt(sql);try{
 await migrateDatabase(db,5);await h.saveCategory(db,'Ficticia');await h.saveHabit(db,'Ficticio',1,undefined,127,'2026-11-01');
 const before=sql.prepare('SELECT * FROM habits').all();
 await assert.rejects(migrateDatabase({...db,execAsync:async query=>{await db.execAsync(query);if(query.includes('CREATE TABLE habit_inactive_periods'))throw Error('migration failure');}}),/migration failure/);
 assert.equal(sql.prepare('PRAGMA user_version').get().user_version,5);
 await migrateDatabase(db);await migrateDatabase(db);assert.deepEqual(sql.prepare('SELECT * FROM habits').all(),before);
 assert.equal(sql.prepare('SELECT count(*) n FROM habit_inactive_periods').get().n,0);
 }finally{sql.close();}
});
test('management: failed reactivation rolls back the inactive interval and repeated queued deletes affect one habit only',()=>fixture(async(db,sql)=>{
 await h.archiveHabit(db,1,'2026-11-02');
 sql.exec("CREATE TRIGGER fail_reactivate BEFORE UPDATE ON habits WHEN NEW.archived_at IS NULL BEGIN SELECT RAISE(ABORT,'injected reactivation failure'); END;");
 await assert.rejects(h.reactivateHabit(db,1,'2026-11-05'),/injected reactivation/);
 assert.equal(sql.prepare('SELECT count(*) n FROM habit_inactive_periods').get().n,0);
 assert.notEqual(sql.prepare('SELECT archived_at FROM habits WHERE id=1').get().archived_at,null);
 sql.exec('DROP TRIGGER fail_reactivate');
 const results=await Promise.allSettled([h.deleteHabit(db,1,0),h.deleteHabit(db,1,0)]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(sql.prepare('SELECT count(*) n FROM habits WHERE id=2').get().n,1);
}));
test('management: existing restored generation upgrades its manifest atomically and validates on subsequent cold starts',async()=>{
 const sql=new DatabaseSync(':memory:'),db=adapt(sql);try{
 await migrateDatabase(db,5);await stampBackup(db,identity,'2026-11-29T19:00:00.000Z');
 await migrateDatabase(db);
 for(let i=0;i<2;i++){const ref=new DatabaseSync(':memory:');try{await validateBackup(db,adapt(ref),identity);}finally{ref.close();}}
 assert.equal(sql.prepare('SELECT schema_version FROM app_backup').get().schema_version,DATABASE_VERSION);
 }finally{sql.close();}
});
test('management: post-operation backup, isolated restore validation and reopening preserve the new lifecycle',()=>fixture(async(db,sql)=>{
 await h.setEntry(db,1,'2026-11-01',true);await h.archiveHabit(db,1,'2026-11-02');await h.reactivateHabit(db,1,'2026-11-05');await h.deleteHabit(db,2,0);
 const dir=mkdtempSync(join(tmpdir(),'personal-analytics-management-'));const file=join(dir,'backup.db');await backup(sql,file);
 let copy=new DatabaseSync(file);const ref=new DatabaseSync(':memory:');try{
 await stampBackup(adapt(copy),identity,'2026-11-29T19:00:00.000Z');
 const verify=()=>validateBackup(adapt(copy),adapt(ref),identity);await upgradeBackupCopy(adapt(copy),identity,verify);
 copy.close();copy=new DatabaseSync(file);assert.equal(copy.prepare('SELECT count(*) n FROM habits').get().n,1);
 assert.equal(historyState((await listHistory(adapt(copy),'2026-11-03','2026-11-06'))[0]),'No programado');
 assert.equal((await readExportRows(adapt(copy))).length,1);
 }finally{copy.close();ref.close();unlinkSync(file);rmdirSync(dir);}
}));
