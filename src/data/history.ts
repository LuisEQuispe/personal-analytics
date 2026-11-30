import type { SQLiteDatabase } from 'expo-sqlite';
import { localDate, validateLocalDate, weekday } from './dates';
import { withDataAccess } from './habits';
import type { StatisticsFilter } from './statistics';
import type { Measurement } from './measurements';

type Database = Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync'>;
export type HistoryItem = Measurement & {
  id: number; title: string; categoryId: number; categoryName: string;
  completed: 0 | 1 | null; scheduled: 0 | 1 | null; hasSnapshot: 0 | 1;
  value: number | null;
};

export async function listHistory(db: Database, date: string, today = localDate(), filter: StatisticsFilter = {}): Promise<HistoryItem[]> {
  validateLocalDate(date); validateLocalDate(today);
  if (date > today) throw new Error('El historial solo permite consultar fechas hasta hoy.');
  for (const id of [filter.habitId, filter.categoryId]) if (id !== undefined && (!Number.isSafeInteger(id) || id <= 0)) throw new Error('Filtro no válido.');
  return withDataAccess(() => db.getAllAsync<HistoryItem>(`
    SELECT h.id, COALESCE(e.habit_title, h.title) AS title,
      COALESCE(e.category_id, h.category_id) AS categoryId,
      COALESCE(e.category_name, c.name) AS categoryName, e.completed, e.value,
      COALESCE(e.kind, h.kind) AS kind, CASE WHEN e.id IS NULL THEN h.unit ELSE e.unit END AS unit,
      CASE WHEN EXISTS(SELECT 1 FROM habit_inactive_periods p WHERE p.habit_id=h.id
        AND p.valid_from <= ? AND p.valid_until > ?) THEN 0
        WHEN s.id IS NULL THEN NULL WHEN s.weekdays & ? THEN 1 ELSE 0 END AS scheduled,
      CASE WHEN e.id IS NULL THEN 0 ELSE 1 END AS hasSnapshot
    FROM habits h JOIN categories c ON c.id = h.category_id
    LEFT JOIN habit_entries e ON e.habit_id = h.id AND e.local_date = ?
    LEFT JOIN habit_schedules s ON s.habit_id = h.id AND s.valid_from <= ?
      AND (s.valid_until IS NULL OR s.valid_until > ?)
    WHERE (? IS NULL OR h.id = ?) AND (? IS NULL OR e.category_id = ?)
      AND (e.id IS NOT NULL OR (h.created_local_date <= ?
      AND (h.archived_at IS NULL OR h.archived_local_date >= ?)))
    ORDER BY categoryName COLLATE NOCASE, title COLLATE NOCASE, h.id`,
  date, date, 1 << weekday(date), date, date, date, filter.habitId ?? null, filter.habitId ?? null, filter.categoryId ?? null, filter.categoryId ?? null, date, date));
}

/** Existing entries are evidence even if legacy lifecycle metadata is incomplete. */
export function historyState(item: HistoryItem): string {
  return item.completed === 1 ? 'Realizado' : item.completed === 0 ? 'Pendiente'
    : item.scheduled === null ? 'Información desconocida' : item.scheduled ? 'Sin registro' : 'No programado';
}

export async function hasIncompleteHistory(db: Database): Promise<boolean> {
  return withDataAccess(async () => !!(await db.getFirstAsync(`SELECT id FROM habits WHERE created_local_date IS NULL
    OR (archived_at IS NOT NULL AND archived_local_date IS NULL) LIMIT 1`)));
}

/** One indexed range query for the visible month, never one query per calendar cell. */
export async function listRecordedDates(db: Database, first: string, last: string, today = localDate()): Promise<string[]> {
  validateLocalDate(first); validateLocalDate(last); validateLocalDate(today);
  if (first > last || first.slice(0, 7) !== last.slice(0, 7)) throw new Error('Intervalo mensual inválido.');
  return withDataAccess(async () => {
    const rows = await db.getAllAsync<{ date: string }>(`SELECT DISTINCT local_date AS date
      FROM habit_entries WHERE local_date >= ? AND local_date <= ? ORDER BY local_date`, first, last < today ? last : today);
    return rows.map((row) => row.date);
  });
}
