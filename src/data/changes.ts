import { BusinessError } from './errors';

const listeners = new Set<() => void>();
let revision = 0;
export const dataRevision = () => revision;
export const advanceDataRevision = () => { revision++; };
export function assertDataRevision(expected: number) {
  if (expected !== revision) throw new BusinessError('Los datos se restauraron. Actualiza la pantalla antes de guardar de nuevo.');
}
export function subscribeToChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function notifyChanges(): void {
  for (const listener of listeners) {
    try { listener(); } catch (cause) { console.error('[data:refresh]', cause); }
  }
}
