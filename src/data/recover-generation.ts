/** Recovery copies the immutable preventive file; it never turns that only copy into writable active data. */
export async function recoverGeneration<T>(store: {
  openPreventive(): Promise<T>;
  verify(db: T): Promise<void>;
  snapshot(db: T): Promise<string>;
  close(db: T): Promise<void>;
  open(name: string): Promise<T>;
  commit(name: string): Promise<void>;
}): Promise<T> {
  const preventive = await store.openPreventive();
  let name: string;
  try { await store.verify(preventive); name = await store.snapshot(preventive); }
  finally { await store.close(preventive); }
  const restored = await store.open(name);
  try { await store.verify(restored); await store.commit(name); return restored; }
  catch (cause) { await store.close(restored); throw cause; }
}
