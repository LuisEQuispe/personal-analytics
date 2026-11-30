import type { SQLiteDatabase } from 'expo-sqlite';
import { localDate, shiftDay, validateLocalDate } from './dates';
import { withDataAccess } from './habits';
import type { Measurement } from './measurements';

type Database = Pick<SQLiteDatabase, 'getAllAsync'>;
export type Period = '7' | '30' | '90' | 'month';
export type Counts = { done: number; pending: number; missing: number; rest: number; unknown: number };
export type StatisticsFilter = { habitId?: number; categoryId?: number };
export type StatisticsRow = {
  habitId: number; title: string; categoryId: number | null; categoryName: string | null;
  snapshot: number; state: keyof Counts; count: number;
};
export const emptyCounts = (): Counts => ({ done: 0, pending: 0, missing: 0, rest: 0, unknown: 0 });

/** Inclusive civil dates, capped at today; never infer future outcomes. */
export function statisticsPeriod(period: Period, today = localDate()): { first: string; last: string } {
  validateLocalDate(today);
  if (!['7', '30', '90', 'month'].includes(period)) throw new Error('Período no válido.');
  let first = today;
  if (period === 'month') first = `${today.slice(0, 7)}-01`;
  else for (let i = 1; i < Number(period); i++) first = shiftDay(first, -1) ?? first;
  return { first, last: today };
}

export function statisticsIndicators(counts: Counts, categoryFiltered = false) {
  const recorded = counts.done + counts.pending;
  const observable = recorded + counts.missing;
  return {
    recorded, observable,
    doneAmongRecorded: recorded ? counts.done / recorded : null,
    coverage: !categoryFiltered && observable ? recorded / observable : null,
  };
}

/** Bounded calendar × habits; SQL does the grouping, not one query per day/habit.
 * Entries are authoritative. Without a snapshot we cannot assign a past category.
 * A category filter retains unattributable candidates as unknown context, never
 * assigns them to that category or includes them in a percentage denominator.
 */
export async function readStatistics(db: Database, first: string, last: string,
  filter: StatisticsFilter = {}, today = localDate()) {
  validateStatisticsQuery(first, last, filter, today);
  const rows = await withDataAccess(() => db.getAllAsync<StatisticsRow>(`
    ${CLASSIFIED_DAYS}
    SELECT habitId, title, categoryId, categoryName, snapshot, state, COUNT(*) AS count
    FROM classified GROUP BY habitId, title, categoryId, categoryName, snapshot, state
    ORDER BY habitId, snapshot DESC, categoryName, title, state`,
  first, last, filter.categoryId ?? null, filter.habitId ?? null, filter.habitId ?? null,
  filter.categoryId ?? null, filter.categoryId ?? null));
  const counts = emptyCounts();
  for (const row of rows) counts[row.state] += row.count;
  return { first, last, rows, counts, ...statisticsIndicators(counts, filter.categoryId !== undefined) };
}

/** Shared bound keeps numerical sums inside JavaScript's exact integer range. */
export function validateStatisticsQuery(first: string, last: string, filter: StatisticsFilter, today: string, maxDays = 31): void {
  validateLocalDate(first); validateLocalDate(last); validateLocalDate(today);
  const span = (Date.parse(`${last}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / 86_400_000;
  if (span < 0 || span >= maxDays || last > today) throw new Error(`Consulta entre 1 y ${maxDays} días, hasta hoy.`);
  for (const id of [filter.habitId, filter.categoryId]) {
    if (id !== undefined && (!Number.isSafeInteger(id) || id <= 0)) throw new Error('Filtro no válido.');
  }
}

/** Choice labels are explicitly current; historical snapshot labels stay in results. */
export async function statisticsChoices(db: Database) {
  return withDataAccess(async () => ({
    habits: await db.getAllAsync<Measurement & { id: number; name: string; archived: number }>('SELECT id, title AS name, kind, unit, CASE WHEN archived_at IS NULL THEN 0 ELSE 1 END AS archived FROM habits ORDER BY title COLLATE NOCASE, id'),
    categories: await db.getAllAsync<{ id: number; name: string }>('SELECT id, name FROM categories ORDER BY name COLLATE NOCASE, id'),
  }));
}

/** Shared classification: entry snapshots, historical schedules and lifecycle rules. */
export const CLASSIFIED_DAYS = `    WITH RECURSIVE days(day) AS (
      SELECT ? UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < ?
    ), classified AS (
      SELECT days.day AS date, h.id AS habitId, COALESCE(e.habit_title, h.title) AS title,
        e.category_id AS categoryId, e.category_name AS categoryName,
        CASE WHEN e.id IS NULL THEN 0 ELSE 1 END AS snapshot,
        CASE WHEN e.completed = 1 THEN 'done' WHEN e.completed = 0 THEN 'pending'
          WHEN ? IS NOT NULL OR h.created_local_date IS NULL
            OR (h.archived_at IS NOT NULL AND h.archived_local_date IS NULL)
            THEN 'unknown'
          WHEN EXISTS(SELECT 1 FROM habit_inactive_periods p WHERE p.habit_id=h.id
            AND p.valid_from <= days.day AND p.valid_until > days.day) THEN 'rest'
          WHEN s.id IS NULL THEN 'unknown'
          WHEN s.weekdays & (1 << CAST(strftime('%w', days.day) AS INTEGER)) THEN 'missing'
          ELSE 'rest' END AS state
      FROM days CROSS JOIN habits h
      LEFT JOIN habit_entries e ON e.habit_id = h.id AND e.local_date = days.day
      LEFT JOIN habit_schedules s ON s.habit_id = h.id AND s.valid_from <= days.day
        AND (s.valid_until IS NULL OR s.valid_until > days.day)
      WHERE (? IS NULL OR h.id = ?)
        AND (? IS NULL OR e.category_id = ? OR e.id IS NULL)
        AND (e.id IS NOT NULL OR (
          (h.created_local_date IS NULL OR h.created_local_date <= days.day)
          AND (h.archived_at IS NULL OR h.archived_local_date IS NULL OR h.archived_local_date >= days.day)))
    )`;
