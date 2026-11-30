let notice: string | null = null;
const listeners = new Set<() => void>();
export const getRecoveryNotice = () => notice;
export function subscribeRecovery(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function reportRecovery(message: string) { notice = message; for (const listener of listeners) listener(); }
