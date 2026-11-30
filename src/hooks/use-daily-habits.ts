import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { subscribeToChanges, dataRevision, assertDataRevision } from '@/data/changes';
import { getDatabase } from '@/data/database';
import { atStage, failureDetails, businessFailure } from '@/data/diagnostics';
import { BusinessError } from '@/data/errors';
import { localDate } from '@/data/dates';
import * as repository from '@/data/habits';
import type { Measurement } from '@/data/measurements';

type Data = { categories: repository.Category[]; habits: repository.Habit[]; day: repository.Habit[]; date: string; revision: number };
type Write = (db: Awaited<ReturnType<typeof getDatabase>>) => Promise<void>;

export function useDailyHabits() {
  const [data, setData] = useState<Data>({ categories: [], habits: [], day: [], date: localDate(), revision: dataRevision() });
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const locked = useRef(false);
  const mounted = useRef(false);
  const focused = useRef(false);
  const dirty = useRef(false);
  const refreshAgain = useRef<() => void>(() => {});
  const loadedDate = useRef(localDate());
  const loadedRevision = useRef(dataRevision());

  const run = useCallback(async (write?: Write): Promise<boolean> => {
    if (locked.current) { if (!write) dirty.current = true; return false; }
    locked.current = true;
    if (mounted.current) { setBusy(true); setError(null); setDiagnostic(null); if (write) setNotice(null); }
    let saved = false;
    try {
      const db = await atStage('daily.connection', getDatabase);
      if (write) assertDataRevision(loadedRevision.current);
      const revision = dataRevision();
      if (write) { await write(db); saved = true; }
      // Notifications already committed before these reads are included below.
      // Notifications arriving during the reads still request a fresh pass.
      dirty.current = false;
      const date = localDate();
      const { categories, habits, day } = await atStage('daily.read', () => repository.loadDailyView(db, date));
      if (revision !== dataRevision()) { dirty.current = true; return saved; }
      if (mounted.current) {
        loadedDate.current = date;
        loadedRevision.current = revision;
        setData({ categories, habits, day, date, revision }); setReady(true);
        if (write) setNotice('Guardado en este dispositivo.');
      }
      return true;
    } catch (cause) {
      const expected = businessFailure(cause);
      if (!expected) console.error('[SQLite:daily-habits]', failureDetails(cause), cause);
      if (mounted.current) {
        setDiagnostic(expected ? null : failureDetails(cause));
        const message = expected?.message;
        setError(saved ? 'Se guardó el cambio, pero falló la lectura. Pulsa Reintentar.'
          : expected ? message!
          : 'No se pudo acceder a los datos locales. Pulsa Reintentar.');
      }
      return saved;
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
      if (dirty.current && mounted.current && focused.current) { dirty.current = false; setTimeout(() => { if (mounted.current && focused.current) refreshAgain.current(); }, 0); }
    }
  }, []);

  useEffect(() => { refreshAgain.current = () => { void run(); }; }, [run]);
  useEffect(() => {
    mounted.current = true;
    const unsubscribe = subscribeToChanges(() => { if (focused.current) void run(); });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && focused.current) void run();
    });
    // Refresh at day boundaries even if the app stays open; dates use device local time.
    const timer = setInterval(() => { if (focused.current && localDate() !== loadedDate.current) void run(); }, 60_000);
    return () => { mounted.current = false; unsubscribe(); subscription.remove(); clearInterval(timer); };
  }, [run]);
  useFocusEffect(useCallback(() => { focused.current = true; void run(); return () => { focused.current = false; }; }, [run]));

  return {
    ...data, busy, ready: ready && data.revision === dataRevision(), error, diagnostic, notice, refresh: () => run(),
    saveCategory: (name: string, id?: number) => run((db) => repository.saveCategory(db, name, id)),
    saveHabit: (title: string, categoryId: number, id?: number, frequency?: number, measurement?: Measurement) =>
      run((db) => repository.saveHabit(db, title, categoryId, id, frequency, localDate(), measurement)),
    archive: (id: number) => run((db) => repository.archiveHabit(db, id)),
    reactivate: (id: number) => run((db) => repository.reactivateHabit(db, id)),
    deleteHabit: (id: number, count: number) => run((db) => repository.deleteHabit(db, id, count)),
    deleteCategory: (id: number) => run((db) => repository.deleteCategory(db, id)),
    entryCount: async (id: number) => {
      const db = await getDatabase();
      const revision = loadedRevision.current;
      assertDataRevision(revision);
      const count = await repository.habitEntryCount(db, id);
      assertDataRevision(revision);
      return count;
    },
    removeRecord: (id: number) => run((db) => {
      const date = localDate();
      if (date !== loadedDate.current) throw new BusinessError('Cambió el día. Actualiza la lista antes de retirar el registro.');
      return repository.removeEntry(db, id, date);
    }),
    record: (id: number, completed: boolean, value: number | null = null) => run((db) => {
      const date = localDate();
      if (date !== loadedDate.current) throw new BusinessError('Cambió el día local. Reintenta la carga antes de guardar para no reutilizar el valor de otro día.');
      return repository.setEntry(db, id, date, completed, value);
    }),
  };
}
