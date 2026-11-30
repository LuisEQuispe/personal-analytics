import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDataModule } from '../scripts/lib/sqlite-tools.mjs';
const { createAppearanceStore, appearanceKey } = await loadDataModule('appearance');
const memory = () => { const values = new Map(); return { values, getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); } }; };
test('appearance defaults to system, persists after reopening and does not mix DEMO/normal keys', async () => {
  const storage = memory(); const demo = createAppearanceStore(storage, appearanceKey(true)); await demo.load();
  assert.equal(demo.getSnapshot().preference, 'system'); await demo.set('light');
  const reopened = createAppearanceStore(storage, appearanceKey(true)); await reopened.load();
  assert.equal(reopened.getSnapshot().preference, 'light');
  const normal = createAppearanceStore(storage, appearanceKey(false)); await normal.load();
  assert.equal(normal.getSnapshot().preference, 'system');
});
test('appearance changes notify immediately and reject overlapping writes until persistence completes', async () => {
  let release; const storage = memory(); storage.setItem = () => new Promise(resolve => { release = resolve; });
  const model = createAppearanceStore(storage, 'theme'); await model.load();
  let changes = 0; const unsub = model.subscribe(() => changes++);
  const pending = model.set('dark'); await Promise.resolve();
  assert.equal(model.getSnapshot().preference, 'dark'); assert.equal(model.getSnapshot().saving, true);
  await model.set('light'); assert.equal(model.getSnapshot().preference, 'dark');
  release(); await pending; assert.equal(model.getSnapshot().saving, false); assert.equal(changes, 2); unsub();
});
test('failed appearance persistence restores the previous choice and exposes an error', async () => {
  const storage = memory(); const model = createAppearanceStore(storage, 'theme'); await model.load();
  storage.setItem = async () => { throw new Error('disk full'); };
  await assert.rejects(model.set('dark'), /disk full/);
  assert.equal(model.getSnapshot().preference, 'system'); assert.match(model.getSnapshot().error, /No se pudo guardar/);
});
