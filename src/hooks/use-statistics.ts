import { readVisualAnalytics } from '@/data/visual-analytics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { dataRevision, subscribeToChanges } from '@/data/changes';
import { getDatabase } from '@/data/database';
import { localDate } from '@/data/dates';
import { statisticsChoices, statisticsPeriod, type Period, type StatisticsFilter } from '@/data/statistics';
import { readQuantitativeStatistics } from '@/data/quantitative-statistics';

type Data = Awaited<ReturnType<typeof readVisualAnalytics>> & Awaited<ReturnType<typeof statisticsChoices>>
  & { quantitative: Awaited<ReturnType<typeof readQuantitativeStatistics>> | null };
export function useStatistics(period: Period, { habitId, categoryId }: StatisticsFilter, custom?: { first: string; last: string }) {
  const key = `${custom?.first ?? period}:${custom?.last ?? ''}:${habitId ?? ''}:${categoryId ?? ''}`;
  const [result, setResult] = useState<{ key: string; data: Data } | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const focused = useRef(false);
  const cancel = useCallback(() => { request.current++; }, []);
  const refresh = useCallback(async () => {
    const token = ++request.current;
    setBusy(true); setError(null);
    try {
      const db = await getDatabase();
      const revision = dataRevision();
      const { first, last } = custom ?? statisticsPeriod(period);
      const values = await readVisualAnalytics(db, first, last, { habitId, categoryId });
      const choices = await statisticsChoices(db);
      const selected = choices.habits.find((habit) => habit.id === habitId);
      const quantitative = selected && selected.kind !== 'boolean'
        ? await readQuantitativeStatistics(db, first, last, selected.id, categoryId, localDate(), 90) : null;
      if (request.current === token && revision === dataRevision()) setResult({ key, data: { ...values, ...choices, quantitative } });
    } catch (cause) {
      console.error('[SQLite:statistics]', cause);
      if (request.current === token) {
        setResult(null);
        setError('No se pudieron consultar las estadísticas locales. Pulsa Reintentar.');
      }
    } finally { if (request.current === token) setBusy(false); }
  }, [period, habitId, categoryId, key, custom]);
  useFocusEffect(useCallback(() => { focused.current = true; void refresh(); return () => { focused.current = false; cancel(); }; }, [refresh, cancel]));
  useEffect(() => {
    let day = localDate();
    const unsubscribe = subscribeToChanges(() => { if (focused.current) void refresh(); });
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active' && focused.current) void refresh(); });
    const timer = setInterval(() => {
      if (localDate() !== day) { day = localDate(); if (focused.current) void refresh(); }
    }, 60_000);
    return () => { cancel(); unsubscribe(); subscription.remove(); clearInterval(timer); };
  }, [refresh, cancel]);
  return { data: result?.key === key ? result.data : null, choices: result?.data ? { habits: result.data.habits, categories: result.data.categories } : null, busy, error, refresh };
}
