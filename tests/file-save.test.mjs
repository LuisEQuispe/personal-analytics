import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { loadDataModule } from '../scripts/lib/sqlite-tools.mjs';
const { saveVerifiedFile, pickerCancelled, saveFailureMessage, copyFileChunks } = await loadDataModule('file-save');
function fixture(content = Buffer.from('\ufeffvalue,name\r\n0,"á,ñ"\r\n,,\r\n')) {
  const files = new Map();
  const probe = (name, bytes) => ({ name, uri: 'content://local/' + name, bytes, exists: true,
    get size() { return this.bytes.length; }, async digest() { return createHash('sha256').update(this.bytes).digest('hex'); } });
  const source = probe('records.csv', content);
  const folder = { list: () => [...files.values()], createFile(name) {
    assert.equal(files.has(name), false, 'must never create/write an existing document');
    const file = probe(name, Buffer.alloc(0)); files.set(name, file); return file;
  } };
  const copy = async target => { target.bytes = Buffer.from(source.bytes); };
  return { source, folder, files, copy };
}
test('external save reads back exact UTF-8/BOM bytes and retains zero, empty fields and CSV escaping', async () => {
  const f = fixture(); const r = await saveVerifiedFile(f.source, 'text/csv', async () => f.folder, f.copy);
  assert.equal(r.status, 'saved'); assert.equal(r.size, f.source.bytes.length);
  assert.equal(r.sha256, await f.source.digest()); assert.deepEqual(f.files.get(r.name).bytes, f.source.bytes);
});
test('existing filenames are preserved and a new distinct document is verified', async () => {
  const f = fixture(); f.files.set('records.csv', { name: 'records.csv', bytes: Buffer.from('keep') });
  f.files.set('records (1).csv', { name: 'records (1).csv', bytes: Buffer.from('also keep') });
  const r = await saveVerifiedFile(f.source, 'text/csv', async () => f.folder, f.copy);
  assert.equal(r.name, 'records (2).csv'); assert.equal(f.files.get('records.csv').bytes.toString(), 'keep');
});
test('cancelled folder selection creates no external document and does not copy', async () => {
  const f = fixture(); let copies = 0;
  assert.deepEqual(await saveVerifiedFile(f.source, 'text/csv', async () => null, async () => copies++), { status: 'cancelled' });
  assert.equal(copies, 0); assert.equal(f.files.size, 0);
});
test('same-size corruption and truncated copies fail verification without deleting originals or partial files', async () => {
  for (const size of [1, 20]) {
    const f = fixture(Buffer.alloc(20, 1));
    await assert.rejects(saveVerifiedFile(f.source, 'application/octet-stream', async () => f.folder, async target => { target.bytes = Buffer.alloc(size, 2); }), /verificar/);
    assert.deepEqual(f.source.bytes, Buffer.alloc(20, 1)); assert.equal(f.files.size, 1);
  }
});
test('write failures including ENOSPC remain failures, preserve partial files and report space accurately', async () => {
  const f = fixture(); const error = Object.assign(new Error('No space left on device'), { code: 'ENOSPC' });
  await assert.rejects(saveVerifiedFile(f.source, 'text/csv', async () => f.folder, async () => { throw error; }), e => e === error);
  assert.match(saveFailureMessage(new Error('write failed', { cause: error })), /espacio suficiente/);
  assert.equal(f.files.size, 1);
});
test('SDK cancellation survives R8 obfuscation; permissions and generic cancellation messages remain errors', () => {
  assert.equal(pickerCancelled({ code: 'ERR_PICKER_CANCELLED' }), true);
  assert.equal(pickerCancelled({ code: 'ERR_WG0', message: "Call to function 'FileSystem.pickDirectoryAsync' has been rejected.\n→ Caused by: The file picker was cancelled by the user" }), true);
  assert.equal(pickerCancelled({ code: 'ERR_WG0', message: 'write failed' }), false);
  assert.equal(pickerCancelled(new Error('cancelled for another reason')), false);
  assert.equal(pickerCancelled({ code: 'EACCES' }), false);
  assert.match(saveFailureMessage({ code: 'EACCES' }), /acceso/);
});

test('SAF copy writes sequential 64KiB chunks without replacing documents and closes both handles', async () => {
  const bytes = Buffer.alloc(200000, 7); let offset = 0; let closed = 0; const chunks = [];
  await copyFileChunks(() => ({ async readBytes(size) { assert.equal(size, 65536); const data = bytes.subarray(offset, offset + size); offset += data.length; return data; }, close() { closed++; } }),
    () => ({ async writeBytes(data) { chunks.push(Buffer.from(data)); }, close() { closed++; } }));
  assert.deepEqual(Buffer.concat(chunks), bytes); assert.equal(closed, 2);
});
test('SAF descriptor failures close opened resources and preserve original and cleanup exceptions', async () => {
  const original = new Error('ENOSPC'); let closed = 0;
  const reader = () => ({ async readBytes() { return Uint8Array.of(1); }, close() { closed++; } });
  await assert.rejects(copyFileChunks(reader, () => { throw original; }), e => e === original);
  assert.equal(closed, 1);
  await assert.rejects(copyFileChunks(reader, () => ({ async writeBytes() { throw original; }, close() { throw new Error('close failed'); } })), e => e instanceof AggregateError && e.errors[0] === original && e.errors[1].message === 'close failed');
  assert.equal(closed, 2);
});
