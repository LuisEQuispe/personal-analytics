export type GenerationStore<T> = {
  readPointer(): Promise<{ active: string; preventive: string | null }>;
  createPreventive(): Promise<string>;
  closeCurrent(): Promise<void>;
  open(name: string): Promise<T>;
  validate(db: T): Promise<void>;
  close(db: T): Promise<void>;
  commitPointer(active: string, preventive: string): Promise<void>;
  publish(db: T): void;
};

/** Caller holds the global data queue. Old and preventive files are never overwritten/deleted. */
export async function restoreGeneration<T>(store: GenerationStore<T>, candidate: string): Promise<string> {
  const previous = await store.readPointer();
  const preventive = await store.createPreventive(); // verified and closed before the active handle is touched
  let next: T | undefined;
  let commitAttempted = false;
  try {
    await store.closeCurrent();
    next = await store.open(candidate);
    await store.validate(next);
    commitAttempted = true;
    await store.commitPointer(candidate, preventive); // one durable SQLite transaction is the commit point
  } catch (cause) {
    // A failed commit acknowledgement can still mean it committed. Resolve from durable state.
    let pointer;
    try { pointer = await store.readPointer(); }
    catch (readError) {
      if (next) await store.close(next).catch(error => console.error('[restore:close]', error));
      throw new AggregateError([cause, readError], 'No se pudo verificar la recuperación. Los archivos se conservan; reinicia la aplicación.');
    }
    if (commitAttempted && pointer.active === candidate && next) { store.publish(next); return preventive; }
    if (next) await store.close(next).catch(error => console.error('[restore:close]', error));
    try { store.publish(await store.open(previous.active)); }
    catch (reopenError) { throw new AggregateError([cause, reopenError], 'No se pudo reabrir la base anterior. Los archivos se conservan; reinicia la aplicación.'); }
    throw cause;
  }
  store.publish(next!);
  return preventive;
}
