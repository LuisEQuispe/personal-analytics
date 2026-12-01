import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';
const { migrateDatabase, DATABASE_VERSION }=await loadDataModule('migrations');
const { stampBackup, validateBackup, upgradeBackupCopy, BACKUP_APP_ID }=await loadDataModule('backup-validation');
const { initializeControl, readPointer, commitPointer }=await loadDataModule('backup-control');
const { restoreGeneration }=await loadDataModule('restore-generation');
const { connectionSlot }=await loadDataModule('connection-slot');
const { withDataAccess, listCategories, saveCategory, saveHabit, setEntry }=await loadDataModule('habits');
const { DEFAULT_DEMO, demoDatabaseName, seedDemo }=await loadDataModule('demo');
const identity={mode:'normal',target:'personal-analytics.db'};
const timestamp='2026-11-28T12:00:00.000Z';
const gen=(kind,n=0)=>`paa-normal-${kind}-v5-2026-11-28T12-00-00.000Z-${n}.db`;

test('maintenance: control pointers reject opposite modes and unsafe paths before any generation opens',async()=>{
 const {validGeneration}=await loadDataModule('backup-control');const demo=demoDatabaseName(DEFAULT_DEMO);
 assert.equal(validGeneration(gen('candidate'),identity.target),true);
 assert.equal(validGeneration(gen('candidate').replace('paa-normal-','paa-demo-'),demo),true);
 for(const [name,target] of [[gen('candidate'),demo],[gen('preventive').replace('paa-normal-','paa-demo-'),identity.target],['../'+gen('backup'),identity.target],[gen('backup'),'unrecognized.db']])assert.equal(validGeneration(name,target),false);
 const sql=new DatabaseSync(':memory:');try{await initializeControl(adapt(sql),identity.target);sql.prepare('UPDATE active_generation SET preventive=?').run(gen('preventive').replace('paa-normal-','paa-demo-'));await assert.rejects(readPointer(adapt(sql),identity.target),/inválido/);}finally{sql.close();}
});

test('maintenance: preventive ENOSPC and pointer read errors cannot close or replace the active database',async()=>{
 for(const failure of ['read','space']){const events=[];await assert.rejects(restoreGeneration({
  readPointer:async()=>{events.push('read');if(failure==='read')throw new Error('read failed');return{active:'original',preventive:null};},
  createPreventive:async()=>{events.push('snapshot');throw new Error('ENOSPC');},
  closeCurrent:async()=>assert.fail('Active must remain open'),open:async()=>assert.fail('Must not open another generation'),validate:async()=>assert.fail(),close:async()=>assert.fail(),commitPointer:async()=>assert.fail(),publish:()=>assert.fail(),
 },gen('candidate')));assert.deepEqual(events,failure==='read'?['read']:['read','snapshot']);}
});
async function directory(task){const dir=mkdtempSync(join(tmpdir(),'paa-backup-test-'));try{await task(dir);}finally{assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.match(basename(dir),/^paa-backup-test-/);rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:20});}}
async function verify(db,id=identity){const ref=new DatabaseSync(':memory:');try{return await validateBackup(db,adapt(ref),id);}finally{ref.close();}}
async function fixture(sql,version=6){const db=adapt(sql);await migrateDatabase(db,version);await db.runAsync('INSERT INTO activities(title) VALUES (?)','Ficticia conservada');if(version>=2){await saveCategory(db,'Ficticia');if(version===6){await saveHabit(db,'Medición',1,undefined,127,'2026-11-01',{kind:'quantity',unit:'ml'});await setEntry(db,1,'2026-11-01',false,0);await setEntry(db,1,'2026-11-02',true,12345);}}return db;}

test('SQLite Backup API produces a consistent standalone copy of live WAL data without changing source',async()=>directory(async dir=>{
 const source=new DatabaseSync(join(dir,'source.db')); const file=join(dir,gen('backup'));
 try{const db=await fixture(source);source.exec('PRAGMA wal_autocheckpoint=0');await saveCategory(db,'Solo en WAL');
 const before=source.prepare('SELECT * FROM habit_entries ORDER BY id').all();
 await backup(source,file);const copied=new DatabaseSync(file);
 try{await stampBackup(adapt(copied),identity,timestamp);await verify(adapt(copied));copied.exec('PRAGMA journal_mode=DELETE');assert.deepEqual(copied.prepare('SELECT * FROM habit_entries ORDER BY id').all(),before);assert.equal(copied.prepare('SELECT count(*) n FROM categories').get().n,2);}finally{copied.close();}
 const reopened=new DatabaseSync(file);try{assert.equal(reopened.prepare('SELECT value FROM habit_entries WHERE completed=0').get().value,0);assert.equal(reopened.prepare('SELECT title FROM activities').get().title,'Ficticia conservada');}finally{reopened.close();}
 assert.deepEqual(source.prepare('SELECT * FROM habit_entries ORDER BY id').all(),before);assert.equal(source.prepare('PRAGMA application_id').get().application_id,0);
 }finally{source.close();}
}));

test('backup validates exact application identity, schema and future versions before migrating',async()=>{
 const sql=new DatabaseSync(':memory:');try{const db=await fixture(sql);
 await assert.rejects(verify(db),/identificado/);await stampBackup(db,identity,timestamp);await verify(db);
 await assert.rejects(verify(db,{mode:'demo',target:demoDatabaseName(DEFAULT_DEMO)}),/ajeno/);
 sql.exec(`PRAGMA user_version=${DATABASE_VERSION+1}`);await assert.rejects(verify(db),/futura/);sql.exec('PRAGMA user_version=6');
 sql.exec('PRAGMA application_id=12');await assert.rejects(verify(db),/identificado/);sql.exec(`PRAGMA application_id=${BACKUP_APP_ID}`);
 sql.exec('CREATE VIEW untrusted AS SELECT 1');await assert.rejects(verify(db),/estructura/);sql.exec('DROP VIEW untrusted');
 sql.exec('DROP INDEX entries_date');await assert.rejects(verify(db),/estructura/);
 }finally{sql.close();}
});

test('corrupt and truncated files are rejected in isolation; active data remains untouched',async()=>directory(async dir=>{
 const active=new DatabaseSync(join(dir,'active.db'));try{await fixture(active);const before=active.prepare('SELECT * FROM habit_entries').all();
 for(const [name,bytes]of [['not-sqlite.db',Buffer.from('not SQLite')],['truncated.db',Buffer.from('SQLite format 3\0')]]){const path=join(dir,name);writeFileSync(path,bytes);await assert.rejects(async()=>{let invalid;try{invalid=new DatabaseSync(path);await verify(adapt(invalid));}finally{invalid?.close();}});}
 assert.deepEqual(active.prepare('SELECT * FROM habit_entries').all(),before);
 }finally{active.close();}
}));

test('business verification rejects FK orphans, disabled checks, overlaps, mismatched units and normalized keys',async()=>{
 for(const mutation of ['foreign','check','overlap','measurement','key']){const sql=new DatabaseSync(':memory:');try{const db=await fixture(sql);await stampBackup(db,identity,timestamp);
 if(mutation==='foreign')sql.exec('PRAGMA foreign_keys=OFF; UPDATE habits SET category_id=99');
 if(mutation==='check')sql.exec('PRAGMA ignore_check_constraints=ON; UPDATE habit_entries SET value=-1; PRAGMA ignore_check_constraints=OFF');
 if(mutation==='key')sql.exec("UPDATE categories SET name_key='wrong'");
 if(mutation==='overlap'){const trigger=sql.prepare("SELECT sql FROM sqlite_master WHERE name='schedules_no_overlap_insert'").get().sql;sql.exec('DROP TRIGGER schedules_no_overlap_insert');sql.exec("INSERT INTO habit_schedules(habit_id,valid_from,weekdays) VALUES(1,'2026-11-02',127)");sql.exec(trigger);}
 if(mutation==='measurement'){const trigger=sql.prepare("SELECT sql FROM sqlite_master WHERE name='entries_measurement_update'").get().sql;sql.exec('DROP TRIGGER entries_measurement_update');sql.exec("UPDATE habit_entries SET unit='km'");sql.exec(trigger);}
 await assert.rejects(verify(db));
 }finally{sql.close();}}
});

test('supported old backups migrate only the isolated copy and preserve legacy activities and records',async()=>directory(async dir=>{
 for(const version of [1,2,3,4,5]){const original=new DatabaseSync(join(dir,`source-${version}.db`));const filename=join(dir,`copy-${version}.db`);
 try{const db=await fixture(original,version);await stampBackup(db,identity,timestamp);await backup(original,filename);const copy=new DatabaseSync(filename);
 try{const summary=await upgradeBackupCopy(adapt(copy),identity,()=>verify(adapt(copy)));assert.equal(summary.sourceVersion,version);assert.equal(copy.prepare('PRAGMA user_version').get().user_version,DATABASE_VERSION);assert.equal(copy.prepare('SELECT title FROM activities').get().title,'Ficticia conservada');assert.equal(original.prepare('PRAGMA user_version').get().user_version,version);}finally{copy.close();}
 }finally{original.close();}}
}));

test('DEMO backup identity and marker prevent normal/demo and fixture crossings',async()=>directory(async dir=>{
 const target=demoDatabaseName(DEFAULT_DEMO);const sql=new DatabaseSync(join(dir,target));try{const db=adapt(sql);await migrateDatabase(db);await seedDemo(db,DEFAULT_DEMO);const demo={mode:'demo',target};await stampBackup(db,demo,timestamp);await verify(db,demo);
 await assert.rejects(verify(db),/ajeno/);await assert.rejects(verify(db,{mode:'demo',target:'another-demo.db'}),/ajeno/);
 await stampBackup(db,identity,timestamp);await assert.rejects(verify(db),/otra base de datos/);
 }finally{sql.close();}
}));

async function harness(dir,failure){
 const original=identity.target,candidate=gen('candidate'),preventive=gen('preventive');
 let current={sql:new DatabaseSync(join(dir,original)),name:original};current.db=await fixture(current.sql);
 const selected=new DatabaseSync(join(dir,candidate));await fixture(selected);await saveCategory(adapt(selected),'Del respaldo');await stampBackup(adapt(selected),identity,timestamp);selected.close();
 const ctl=new DatabaseSync(join(dir,'control.db'));await initializeControl(adapt(ctl),original);
 const slot=connectionSlot();slot.set(current.db);const cold=[];
 const checkpoint=async point=>{const pointer=await readPointer(adapt(ctl),original);const chosen=new DatabaseSync(join(dir,pointer.active));try{assert.equal(chosen.prepare('PRAGMA integrity_check').get().integrity_check,'ok');cold.push([point,pointer.active]);}finally{chosen.close();}if(failure===point)throw new Error(`fail:${point}`);};
 const store={readPointer:()=>readPointer(adapt(ctl),original),
  async createPreventive(){await checkpoint('before-backup');await backup(current.sql,join(dir,preventive));const p=new DatabaseSync(join(dir,preventive));try{await stampBackup(adapt(p),identity,timestamp);await verify(adapt(p));p.exec('PRAGMA journal_mode=DELETE');}finally{p.close();}await checkpoint('after-backup');return preventive;},
  async closeCurrent(){current.sql.close();slot.set(undefined);await checkpoint('after-close');},
  async open(name){if(name===candidate)await checkpoint('before-open');const handle={sql:new DatabaseSync(join(dir,name)),name};handle.db=adapt(handle.sql);return handle;},
  async validate(handle){await verify(handle.db);await checkpoint('after-validation');},
  close:async handle=>handle.sql.close(),
  async commitPointer(a,p){await checkpoint('before-commit');await commitPointer(adapt(ctl),a,p);await checkpoint('after-commit');},
  publish(handle){current=handle;slot.set(handle.db);},
 };
 return {store,slot,cold,candidate,preventive,ctl,current:()=>current,close(){try{current.sql.close();}catch{}ctl.close();}};
}
test('restore atomically switches verified generations and queued reads use the reopened handle',async()=>directory(async dir=>{
 const temporary=connectionSlot();assert.equal(await Promise.resolve(temporary.facade),temporary.facade);assert.throws(()=>temporary.facade.getAllAsync,/mantenimiento/);
 const h=await harness(dir);try{const facade=h.slot.facade;const pending=withDataAccess(()=>restoreGeneration(h.store,h.candidate));const read=listCategories(facade);assert.equal(await pending,h.preventive);assert.equal((await read).length,2);assert.equal((await readPointer(adapt(h.ctl),identity.target)).active,h.candidate);
 const old=new DatabaseSync(join(dir,identity.target));try{assert.equal(old.prepare('SELECT count(*) n FROM categories').get().n,1);}finally{old.close();}
 assert.ok(h.cold.every(([point,active])=>active===(point==='after-commit'?h.candidate:identity.target)));
 }finally{h.close();}
}));
test('failures before commit preserve old data; ambiguous acknowledgement resolves the committed generation',async()=>{
 for(const point of ['before-backup','after-backup','after-close','before-open','after-validation','before-commit','after-commit'])await directory(async dir=>{
  const h=await harness(dir,point);try{if(point==='after-commit')await restoreGeneration(h.store,h.candidate);else await assert.rejects(restoreGeneration(h.store,h.candidate),new RegExp(`fail:${point}`));
  const pointer=await readPointer(adapt(h.ctl),identity.target);assert.equal(pointer.active,point==='after-commit'?h.candidate:identity.target);assert.equal((await listCategories(h.slot.facade)).length,point==='after-commit'?2:1);
  }finally{h.close();}
 });
});
test('process termination before/after COMMIT preserves an atomic old/new SQLite control pointer',async()=>directory(async dir=>{
 for(const committed of [false,true]){const path=join(dir,`control-${committed}.db`);let sql=new DatabaseSync(path);await initializeControl(adapt(sql),identity.target);sql.close();
 const code=`import {DatabaseSync} from 'node:sqlite';const db=new DatabaseSync(process.argv[1]);db.exec('PRAGMA synchronous=FULL; BEGIN IMMEDIATE');db.prepare('UPDATE active_generation SET active=?,preventive=? WHERE id=1').run(process.argv[2],process.argv[3]);if(process.argv[4]==='true')db.exec('COMMIT');process.exit(73);`;
 const result=spawnSync(process.execPath,['--input-type=module','-e',code,path,gen('candidate'),gen('preventive'),String(committed)],{encoding:'utf8'});assert.equal(result.status,73,result.stderr);
 sql=new DatabaseSync(path);try{assert.equal((await readPointer(adapt(sql),identity.target)).active,committed?gen('candidate'):identity.target);assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');}finally{sql.close();}}
}));
test('invalid recovery paths fail closed instead of opening a new empty database',async()=>{
 const sql=new DatabaseSync(':memory:');try{await initializeControl(adapt(sql),identity.target);sql.prepare('UPDATE active_generation SET active=?').run('../foreign.db');await assert.rejects(readPointer(adapt(sql),identity.target),/inválido/);}finally{sql.close();}
});
const { recoverGeneration }=await loadDataModule('recover-generation');
const { advanceDataRevision }=await loadDataModule('changes');
test('writes queued against old data are rejected after restore while fresh writes and reads remain available',async()=>directory(async dir=>{
 const h=await harness(dir);try{
 const restoring=withDataAccess(async()=>{const result=await restoreGeneration(h.store,h.candidate);advanceDataRevision();return result;});
 const stale=saveCategory(h.slot.facade,'No debe guardarse');
 const rejection=assert.rejects(stale,/restauraron/);await restoring;await rejection;
 assert.equal((await listCategories(h.slot.facade)).length,2);await saveCategory(h.slot.facade,'Nueva operación');assert.equal((await listCategories(h.slot.facade)).length,3);
 }finally{h.close();}
}));
test('cold recovery verifies preventive copy, creates a writable generation and preserves immutable backup',async()=>directory(async dir=>{
 const h=await harness(dir);let recovered;
 try{await restoreGeneration(h.store,h.candidate);h.current().sql.close();
 const newName=gen('candidate',99);const events=[];
 recovered=await recoverGeneration({
  openPreventive:async()=>({sql:new DatabaseSync(join(dir,h.preventive))}),
  verify:async handle=>{await verify(adapt(handle.sql));events.push('verify');},
  snapshot:async handle=>{await backup(handle.sql,join(dir,newName));return newName;},
  close:async handle=>handle.sql.close(),
  open:async name=>({sql:new DatabaseSync(join(dir,name))}),
  commit:async name=>commitPointer(adapt(h.ctl),name,h.preventive),
 });
 assert.deepEqual(events,['verify','verify']);assert.equal(recovered.sql.prepare('SELECT count(*) n FROM categories').get().n,1);
 recovered.sql.prepare('INSERT INTO categories(name,name_key) VALUES (?,?)').run('Después','después');
 const preventive=new DatabaseSync(join(dir,h.preventive));try{assert.equal(preventive.prepare('SELECT count(*) n FROM categories').get().n,1);}finally{preventive.close();}
 assert.equal((await readPointer(adapt(h.ctl),identity.target)).active,newName);
 }finally{recovered?.sql.close();h.close();}
}));
test('failed preventive validation or recovery commit closes resources without exposing a replacement',async()=>{
 for(const failure of ['verify','commit']){let closed=0,commits=0;
 await assert.rejects(recoverGeneration({openPreventive:async()=>({name:'preventive'}),
 verify:async()=>{if(failure==='verify')throw new Error('Invalid preventive');},snapshot:async()=> 'candidate',
 close:async()=>{closed++;},open:async name=>({name}),commit:async()=>{commits++;throw new Error('Disk full');}}));
 assert.equal(commits,failure==='verify'?0:1);assert.equal(closed,failure==='verify'?1:2);}
});
test('empty backup is valid and numeric NULL/zero/duration snapshots round trip without conversion',async()=>directory(async dir=>{
 const sql=new DatabaseSync(join(dir,'source.db'));try{const db=adapt(sql);await migrateDatabase(db);await stampBackup(db,identity,timestamp);await verify(db);assert.equal(sql.prepare('SELECT count(*) n FROM habit_entries').get().n,0);
 await saveCategory(db,'Ficticia');await saveHabit(db,'Duración',1,undefined,127,'2026-11-01',{kind:'duration',unit:'s'});
 await setEntry(db,1,'2026-11-01',true,null);await setEntry(db,1,'2026-11-02',false,0);await setEntry(db,1,'2026-11-03',true,999999999999);
 await backup(sql,join(dir,'copy.db'));const copy=new DatabaseSync(join(dir,'copy.db'));try{await verify(adapt(copy));assert.deepEqual(copy.prepare('SELECT value,unit,completed FROM habit_entries ORDER BY local_date').all().map(r=>[r.value,r.unit,r.completed]),[[null,'s',1],[0,'s',0],[999999999999,'s',1]]);}finally{copy.close();}
 }finally{sql.close();}
}));
test('failed isolated migration preserves original backup and does not touch an active connection',async()=>directory(async dir=>{
 const original=new DatabaseSync(join(dir,'source.db'));try{await fixture(original,4);await stampBackup(adapt(original),identity,timestamp);const originalBytes=readFileSync(join(dir,'source.db'));
 await backup(original,join(dir,'copy.db'));const copy=new DatabaseSync(join(dir,'copy.db'));try{const db=adapt(copy);const injected={...db,execAsync:async sql=>{if(sql.includes('ADD COLUMN kind'))throw new Error('Migration interrupted');return db.execAsync(sql);}};
 await assert.rejects(upgradeBackupCopy(injected,identity,()=>verify(db)),/Migration interrupted/);assert.equal(copy.prepare('PRAGMA user_version').get().user_version,4);
 assert.equal(original.prepare('PRAGMA user_version').get().user_version,4);assert.deepEqual(readFileSync(join(dir,'source.db')),originalBytes);
 }finally{copy.close();}
 }finally{original.close();}
}));
test('future app/format versions and invalid metadata dates are rejected even with a supported schema',async()=>{
 const sql=new DatabaseSync(':memory:');try{const db=await fixture(sql);await stampBackup(db,identity,timestamp);
 sql.exec("UPDATE app_backup SET app_version='99.0.0'");await assert.rejects(verify(db),/futura/);
 sql.exec("UPDATE app_backup SET app_version='0.3.5',created_at='2026-02-30T12:00:00.000Z'");await assert.rejects(verify(db),/Fecha/);
 sql.exec("PRAGMA ignore_check_constraints=ON; UPDATE app_backup SET created_at='2026-11-28T12:00:00.000Z',format=2; PRAGMA ignore_check_constraints=OFF");await assert.rejects(verify(db));
 }finally{sql.close();}
});
const {canRecoverGeneration,mayCreateOriginal,assertEstablishedSchema,MissingGenerationError,BackupIntegrityError}=await loadDataModule('recovery-policy');
test('audit: similarly named sqliteX triggers cannot bypass the backup schema allowlist',async()=>{
 const sql=new DatabaseSync(':memory:');try{const db=await fixture(sql);await stampBackup(db,identity,timestamp);
 sql.exec('CREATE TRIGGER sqliteXerase AFTER UPDATE ON habits BEGIN DELETE FROM habit_entries; END');
 await assert.rejects(verify(db),/estructura/);assert.equal(sql.prepare('SELECT count(*) n FROM habit_entries').get().n,2);
 }finally{sql.close();}
});
test('audit: recovery only accepts missing/corrupt files, never transient or future-version errors',()=>{
 for(const cause of [new MissingGenerationError(),new BackupIntegrityError(),new Error('file is not a database'),new Error('database disk image is malformed')])assert.equal(canRecoverGeneration(cause),true);
 for(const cause of [new Error('SQLITE_BUSY: database is locked'),new Error('disk full'),new Error('permission denied'),new Error('version futura'),null])assert.equal(canRecoverGeneration(cause),false);
});
test('audit: bootstrap cannot recreate a missing established database or silently reuse an older generation',()=>{
 assert.equal(mayCreateOriginal(false,false,false),true);
 assert.equal(mayCreateOriginal(false,true,false),false);
 assert.equal(mayCreateOriginal(true,false,false),false);
 for(const original of [true,false])assert.throws(()=>mayCreateOriginal(false,original,true),/Falta el control/);
 assert.throws(()=>assertEstablishedSchema(0),BackupIntegrityError);assert.throws(()=>assertEstablishedSchema(undefined),BackupIntegrityError);
 assert.doesNotThrow(()=>assertEstablishedSchema(5));
});
test('audit: forms loaded before restoration must refresh even when no write was queued',async()=>{
 const {dataRevision,assertDataRevision}=await loadDataModule('changes');
 const loaded=dataRevision();assert.doesNotThrow(()=>assertDataRevision(loaded));advanceDataRevision();
 assert.throws(()=>assertDataRevision(loaded),/restauraron/);assert.doesNotThrow(()=>assertDataRevision(dataRevision()));
});
