import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import ts from 'typescript';
import { adapt, loadDataModule } from '../scripts/lib/sqlite-tools.mjs';
const { migrateDatabase } = await loadDataModule('migrations');
const { saveCategory, saveHabit, archiveHabit } = await loadDataModule('habits');
const { BusinessError } = await loadDataModule('errors');
const { atStage, failureDetails, businessFailure } = await loadDataModule('diagnostics');
const { outputText } = ts.transpileModule(readFileSync(new URL('../src/features/habits/design-tokens.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { palettes } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
const luminance = hex => {
  const linear = hex.match(/[0-9a-f]{2}/gi).map(c => parseInt(c, 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
};
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

test('UI audit: semantic text, selected labels and essential control/chart colors meet AA ratios in both themes', () => {
  for (const [mode, c] of Object.entries(palettes)) {
    for (const surface of [c.surface, c.background]) {
      for (const foreground of [c.text, c.muted, c.primary, c.error, c.warning]) assert.ok(contrast(foreground, surface) >= 4.5, `${mode} ${foreground} on ${surface}`);
      assert.ok(contrast(c.inputBorder, surface) >= 3, `${mode} essential border/chart contrast`);
    }
    assert.ok(contrast(c.onPrimary, c.primary) >= 4.5, `${mode} selected text`);
    assert.ok(contrast(c.primary, c.tint) >= 4.5, `${mode} tinted text`);
  }
});
test('UI audit: real SQLite duplicate causes survive SDK-style finalize failures, including archived habits', async () => {
  const sql = new DatabaseSync(':memory:');
  const cleanup = new Error('Error finalizing statement');
  let finalized = 0;
  const prepared = { ...adapt(sql), prepareAsync: async query => {
    const statement = sql.prepare(query); let failed = false;
    return { executeAsync: async (...values) => { try { const r = statement.run(...values); return { changes: r.changes, lastInsertRowId: r.lastInsertRowid }; } catch (error) { failed = true; throw error; } },
      finalizeAsync: async () => { finalized++; if (failed) throw cleanup; } };
  } };
  try {
    await migrateDatabase(prepared); await saveCategory(prepared, 'Ficticia'); await saveCategory(prepared, 'Otra');
    for (const args of [[' FICTICIA '], ['Ficticia', 2]]) await assert.rejects(saveCategory(prepared, ...args), e =>
      e instanceof BusinessError && /Ya existe/.test(e.message) && /UNIQUE/.test(e.cause.cause.message) && e.cause.errors.includes(cleanup));
    await saveHabit(prepared, 'Lectura', 1, undefined, 127, '2026-11-01'); await archiveHabit(prepared, 1, '2026-11-02');
    await assert.rejects(saveHabit(prepared, ' LECTURA ', 1, undefined, 127, '2026-11-03'), e => e instanceof BusinessError && /archivados/.test(e.message) && /UNIQUE/.test(e.cause.cause.message));
    assert.equal(sql.prepare('SELECT count(*) n FROM categories').get().n, 2);
    assert.equal(sql.prepare('SELECT count(*) n FROM habits').get().n, 1);
    assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
    assert.ok(finalized > 5);
  } finally { sql.close(); }
});
test('UI audit: statement failures retain execution and cleanup causes, without converting unexpected errors into duplicates', async () => {
  const { runStatement } = await loadDataModule('run-statement');
  const execution = new Error('disk I/O error'); const cleanup = new Error('cleanup also failed');
  const driver = (execute, finalize) => ({ prepareAsync: async () => ({ executeAsync: execute, finalizeAsync: finalize }) });
  await assert.rejects(runStatement(driver(async () => { throw execution; }, async () => {}), 'bound statement', 1), e => e === execution);
  await assert.rejects(runStatement(driver(async () => { throw execution; }, async () => { throw cleanup; }), 'bound statement', 1), e => e.cause === execution && e.errors[1] === cleanup && businessFailure(e) === null);
  await assert.rejects(runStatement(driver(async () => ({ changes: 1 }), async () => { throw cleanup; }), 'bound statement'), e => e === cleanup);
});
test('UI audit: initialization diagnostics retain complete stages, native causes, retryability and expected business errors', async () => {
  const native = new Error('Exception in NativeDatabase.prepareAsync: native failure with full message');
  native.cause = new Error('Native inner cause');
  let calls = 0;
  const attempt = () => atStage('connection', () => atStage('native.open-active-generation', async () => { calls++; if (calls === 1) throw native; return 'same-existing-generation'; }));
  await assert.rejects(attempt(), error => {
    assert.equal(error.cause.cause, native);
    assert.match(failureDetails(error), /native.open-active-generation/);
    assert.match(failureDetails(error), /native failure with full message/);
    assert.match(failureDetails(error), /Native inner cause/);
    return true;
  });
  assert.equal(await attempt(), 'same-existing-generation');
  const expected = new BusinessError('Versión futura: se conservan los datos');
  await assert.rejects(atStage('schema', async () => { throw expected; }), error => businessFailure(error) === expected);
  const cycle = new Error('Circular cause'); cycle.cause = cycle;
  assert.match(failureDetails(cycle), /Circular cause/);
  const aggregate = new AggregateError([], 'Circular aggregate'); aggregate.errors.push(aggregate, cycle);
  assert.match(failureDetails(aggregate), /Circular aggregate/);
  assert.equal(failureDetails({ message: 'bridge failure', code: 5, records: 'private values not for logging' }), 'bridge failure: 5');
});
