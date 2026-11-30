import type { SQLiteDatabase } from 'expo-sqlite';
import { CLASSIFIED_DAYS, emptyCounts, statisticsIndicators, validateStatisticsQuery, type Counts, type StatisticsFilter } from './statistics';
import { localDate, shiftDay, weekday } from './dates';
import { withDataAccess } from './habits';
import type { NumericDay } from './quantitative-statistics';

export type DailyCounts = Counts & { date: string; recorded: number };
type Group = { date: string; state: keyof Counts; count: number; categoryId: number | null; categoryName: string | null };
export type CategoryComparison = { id: number; name: string; done: number; pending: number; recorded: number };

/** Consecutive observations only. Missing/NULL days always terminate a plotted line. */
export function seriesSegments(points: readonly { value: number | null }[]) {
  const segments: { index: number; value: number }[][] = [];
  let current: { index: number; value: number }[] = [];
  points.forEach((point, index) => {
    if (point.value === null) { if (current.length) segments.push(current); current = []; }
    else current.push({ index, value: point.value });
  });
  if (current.length) segments.push(current);
  return segments;
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  if (values.some(value => !Number.isSafeInteger(value))) throw new Error('Mediciones no enteras o fuera de precisión.');
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2;
}
export function numericWeekdays(series: readonly NumericDay[]) {
  return Array.from({ length: 7 }, (_, day) => {
    const values = series.filter(item => weekday(item.date) === day && (item.state === 'zero' || item.state === 'value')).map(item => item.value!);
    return { day, count: values.length, average: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null };
  });
}
export function summarizeVisualGroups(groups: readonly Group[], first: string, last: string, categoryFiltered: boolean) {
  const daily = new Map<string, DailyCounts>();
  for (let date: string | null = first; date && date <= last; date = date === last ? null : shiftDay(date, 1)) {
    daily.set(date, { ...emptyCounts(), date, recorded: 0 });
  }
  const categories = new Map<string, CategoryComparison>();
  const counts = emptyCounts();
  for (const row of groups) {
    const day = daily.get(row.date);
    if (!day) throw new Error('Resultado fuera del intervalo solicitado.');
    counts[row.state] += row.count; day[row.state] += row.count;
    if (row.state === 'done' || row.state === 'pending') {
      day.recorded += row.count;
      if (row.categoryId !== null && row.categoryName !== null) {
        const key = `${row.categoryId}:${row.categoryName}`;
        const category = categories.get(key) ?? { id: row.categoryId, name: row.categoryName, done: 0, pending: 0, recorded: 0 };
        category[row.state] += row.count; category.recorded += row.count; categories.set(key, category);
      }
    }
  }
  const days = [...daily.values()];
  const weekdays = Array.from({ length: 7 }, (_, day) => {
    const matching = days.filter(item => weekday(item.date) === day);
    const knownDays = matching.filter(item => item.recorded + item.missing + item.rest > 0).length;
    return { day, days: matching.length, knownDays, recorded: matching.reduce((sum, item) => sum + item.recorded, 0) };
  });
  return { first, last, counts, daily: days, categoryComparisons: [...categories.values()].sort((a, b) => a.name.localeCompare(b.name)), weekdays,
    ...statisticsIndicators(counts, categoryFiltered) };
}

/** One bounded SQL query; classification is shared with existing indicators, not N queries per date. */
export async function readVisualAnalytics(db: Pick<SQLiteDatabase, 'getAllAsync'>, first: string, last: string,
  filter: StatisticsFilter = {}, today = localDate()) {
  validateStatisticsQuery(first, last, filter, today, 90);
  const groups = await withDataAccess(() => db.getAllAsync<Group>(`${CLASSIFIED_DAYS}
    SELECT date, state, categoryId, categoryName, COUNT(*) AS count FROM classified
    GROUP BY date, state, categoryId, categoryName ORDER BY date, categoryId, categoryName, state`,
  first, last, filter.categoryId ?? null, filter.habitId ?? null, filter.habitId ?? null, filter.categoryId ?? null, filter.categoryId ?? null));
  return summarizeVisualGroups(groups, first, last, filter.categoryId !== undefined);
}
