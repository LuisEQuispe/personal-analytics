import { readVisualAnalytics } from '@/data/visual-analytics';
import { statisticsChoices, type StatisticsFilter } from '@/data/statistics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { dataRevision, subscribeToChanges } from '@/data/changes';
import { getDatabase } from '@/data/database';
import { localDate, monthDays } from '@/data/dates';
import { hasIncompleteHistory, listHistory, type HistoryItem } from '@/data/history';

export function useHistory(date: string, filter: StatisticsFilter = {}) {
  const { habitId, categoryId } = filter;
  const key = `${date}:${habitId ?? ''}:${categoryId ?? ''}`;
  const [data, setData] = useState<{ key: string; items: HistoryItem[]; recorded: string[]; incomplete: boolean; month: Awaited<ReturnType<typeof readVisualAnalytics>>; choices: Awaited<ReturnType<typeof statisticsChoices>> } | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const focused = useRef(false);
  const monthCache = useRef<{key:string; month: Awaited<ReturnType<typeof readVisualAnalytics>>; choices: Awaited<ReturnType<typeof statisticsChoices>>; incomplete:boolean} | null>(null);
  const cancel = useCallback(() => { request.current++; }, []);
  const refresh = useCallback(async () => {
    const token = ++request.current;
    setBusy(true); setError(null);
    try {
      const db = await getDatabase();
      const revision = dataRevision();
      const days = monthDays(date);
      const items = await listHistory(db, date, localDate(), { habitId, categoryId });
      const monthKey = [days[0],localDate(),habitId,categoryId,revision].join(':');
      let bundle = monthCache.current?.key === monthKey ? monthCache.current : null;
      if (!bundle) {
        const month = await readVisualAnalytics(db, days[0], days[days.length - 1] < localDate() ? days[days.length - 1] : localDate(), { habitId, categoryId });
        const choices = await statisticsChoices(db);
        const incomplete = await hasIncompleteHistory(db);
        bundle = { key: monthKey, month, choices, incomplete };
      }
      if (request.current === token && revision === dataRevision()) {
        monthCache.current = bundle;
        setData({ key, items, recorded: bundle.month.daily.filter(day => day.recorded > 0).map(day => day.date), incomplete: bundle.incomplete, month: bundle.month, choices: bundle.choices });
      }
    } catch (cause) {
      console.error('[SQLite:history]', cause);
      if (request.current === token) setError('No se pudo consultar el historial local. Pulsa Reintentar.');
    } finally { if (request.current === token) setBusy(false); }
  }, [date, habitId, categoryId, key]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    void refresh();
    return () => { focused.current = false; cancel(); };
  }, [refresh, cancel]));
  useEffect(() => {
    let loadedDay = localDate();
    const unsubscribe = subscribeToChanges(() => { monthCache.current = null; if (focused.current) void refresh(); });
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') { monthCache.current = null; if (focused.current) void refresh(); } });
    const timer = setInterval(() => {
      const today = localDate();
      if (today !== loadedDay) { loadedDay = today; monthCache.current = null; if (focused.current) void refresh(); }
    }, 60_000);
    return () => { unsubscribe(); subscription.remove(); clearInterval(timer); cancel(); };
  }, [refresh, cancel]);
  // Never display a slow response belonging to a previously selected date.
  return { data: data?.key === key ? data : null, choices: data?.choices ?? null, busy, error, refresh: () => { monthCache.current = null; return refresh(); } };
}
