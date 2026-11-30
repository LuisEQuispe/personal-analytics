import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';
import { loadDataModule } from '../scripts/lib/sqlite-tools.mjs';

const require = createRequire(import.meta.url);
const { resolver } = require('../metro.config.js');
test('normal Metro bundles replace the synthetic generator; explicit DEMO tools retain it', () => {
  const original = process.env.EXPO_PUBLIC_DEMO;
  const source = { type: 'sourceFile', filePath: resolve('src/data/demo.ts') };
  const other = { type: 'sourceFile', filePath: resolve('src/data/habits.ts') };
  try {
    for (const mode of ['0', undefined, '1']) {
      if (mode === undefined) delete process.env.EXPO_PUBLIC_DEMO;
      else process.env.EXPO_PUBLIC_DEMO = mode;
      const context = { resolveRequest: () => source };
      const actual = resolver.resolveRequest(context, './demo', 'android');
      assert.equal(actual.filePath, mode === '1' ? source.filePath : resolve('src/data/demo-disabled.ts'));
      assert.deepEqual(resolver.resolveRequest({ resolveRequest: () => other }, './habits', 'android'), other);
    }
  } finally {
    if (original === undefined) delete process.env.EXPO_PUBLIC_DEMO;
    else process.env.EXPO_PUBLIC_DEMO = original;
  }
});

test('production generator replacement fails closed without reading or writing a database', async () => {
  const disabled = await loadDataModule('demo-disabled');
  assert.equal(disabled.DEFAULT_DEMO, undefined);
  assert.throws(() => disabled.demoDatabaseName({}), /incompatible/);
  await assert.rejects(disabled.seedDemo(new Proxy({}, { get() { assert.fail('Must not touch storage'); } }), {}), /incompatible/);
});
