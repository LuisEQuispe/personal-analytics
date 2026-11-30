import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadDataModule } from '../scripts/lib/sqlite-tools.mjs';
const { sqliteFileUri } = await loadDataModule('sqlite-file-uri');

test('native SQLite paths become absolute FileSystem URIs without changing the file', () => {
  for (const path of ['/data/user/0/com.personalanalytics.app/files/SQLite', '/private/data/A B/#demo%/SQLite']) {
    const uri = sqliteFileUri(path);
    assert.equal(new URL(uri).protocol, 'file:');
    assert.equal(fileURLToPath(uri, { windows: false }), path);
  }
  const ios = 'file:///private/data/A%20B/SQLite';
  assert.equal(sqliteFileUri(ios), ios);
  assert.equal(sqliteFileUri(sqliteFileUri('/data/user/0/SQLite')), 'file:///data/user/0/SQLite');
});

test('relative paths and external URI schemes cannot redirect SQLite filesystem checks', () => {
  for (const path of ['', 'SQLite', 'content://provider/file', 'https://example.com/db']) {
    assert.throws(() => sqliteFileUri(path), /ruta local absoluta/);
  }
});
