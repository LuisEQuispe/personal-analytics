import type { SQLiteDatabase } from 'expo-sqlite';
import { localDate } from './dates';
import { BusinessError } from './errors';
import { withDataAccess } from './habits';
import { validateMeasurement, type Measurement } from './measurements';
import { validateStatisticsQuery } from './statistics';

type Database = Pick<SQLiteDatabase, 'getFirstAsync' | 'getAllAsync'>;
export type NumericSummary = { count: number; total: number | null; average: number | null; min: number | null; max: number | null };
export type NumericDay = {
  date: string; value: number | null; completed: 0 | 1 | null; title: string; categoryName: string | null;
  state: 'value' | 'zero' | 'noValue' | 'missing' | 'rest' | 'unknown' | 'outside' | 'excluded';
};

/** One habit, one immutable measurement; all stored values regardless of status.
 * Aggregates retain storage units (thousandths or seconds) until presentation.
 */
export async function readQuantitativeStatistics(db: Database, first: string, last: string, habitId: number,
  categoryId?: number, today = localDate(), maxDays = 31) {
  validateStatisticsQuery(first, last, { habitId, categoryId }, today, maxDays);
  if (habitId === undefined) throw new BusinessError('Selecciona un hábito de cantidad o duración.');
  return withDataAccess(async () => {
    const habit = await db.getFirstAsync<Measurement & { id: number; title: string }>(
      'SELECT id, title, kind, unit FROM habits WHERE id = ?', habitId);
    if (!habit || habit.kind === 'boolean') throw new BusinessError('Selecciona un hábito de cantidad o duración.');
    validateMeasurement(habit);
    const summary = await db.getFirstAsync<NumericSummary & { incompatible: number }>(`SELECT
      COUNT(value) AS count, SUM(value) AS total, AVG(value) AS average, MIN(value) AS min, MAX(value) AS max,
      COUNT(CASE WHEN kind <> ? OR unit IS NOT ? THEN 1 END) AS incompatible
      FROM habit_entries WHERE habit_id = ? AND local_date BETWEEN ? AND ? AND (? IS NULL OR category_id = ?)`,
    habit.kind, habit.unit, habitId, first, last, categoryId ?? null, categoryId ?? null);
    if (!summary) throw new Error('No se pudo calcular el resumen numérico.');
    if (summary.incompatible) throw new Error('Hay registros con tipo o unidad incompatible. Se detiene el análisis para no mezclar mediciones.');
    const series = await db.getAllAsync<NumericDay>(`
      WITH RECURSIVE days(day) AS (SELECT ? UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < ?)
      SELECT days.day AS date, COALESCE(e.habit_title, h.title) AS title, e.category_name AS categoryName,
        CASE WHEN ? IS NULL OR e.category_id = ? THEN e.value END AS value,
        CASE WHEN ? IS NULL OR e.category_id = ? THEN e.completed END AS completed,
        CASE WHEN e.id IS NOT NULL AND ? IS NOT NULL AND e.category_id <> ? THEN 'excluded'
          WHEN e.id IS NOT NULL THEN CASE WHEN e.value IS NULL THEN 'noValue' WHEN e.value = 0 THEN 'zero' ELSE 'value' END
          WHEN h.created_local_date > days.day OR (h.archived_at IS NOT NULL AND h.archived_local_date < days.day) THEN 'outside'
          WHEN ? IS NOT NULL OR h.created_local_date IS NULL
            OR (h.archived_at IS NOT NULL AND h.archived_local_date IS NULL) OR s.id IS NULL THEN 'unknown'
          WHEN EXISTS(SELECT 1 FROM habit_inactive_periods p WHERE p.habit_id=h.id
            AND p.valid_from <= days.day AND p.valid_until > days.day) THEN 'rest'
          WHEN s.weekdays & (1 << CAST(strftime('%w', days.day) AS INTEGER)) THEN 'missing' ELSE 'rest' END AS state
      FROM days JOIN habits h ON h.id = ?
      LEFT JOIN habit_entries e ON e.habit_id = h.id AND e.local_date = days.day
      LEFT JOIN habit_schedules s ON s.habit_id = h.id AND s.valid_from <= days.day
        AND (s.valid_until IS NULL OR s.valid_until > days.day)
      ORDER BY days.day`, first, last, categoryId ?? null, categoryId ?? null, categoryId ?? null, categoryId ?? null,
    categoryId ?? null, categoryId ?? null, categoryId ?? null, habitId);
    return { habit, first, last, summary, series };
  });
}
