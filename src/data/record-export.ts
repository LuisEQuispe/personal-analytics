import type { SQLiteDatabase } from 'expo-sqlite';
import { validateLocalDate } from './dates';
import { BusinessError } from './errors';
import { withDataAccess } from './habits';
import type { HabitKind } from './measurements';

export type ExportFilter = { first?: string; last?: string; habitId?: number; categoryId?: number };
export type ExportRow = {
  entry_id: number; habit_id: number; local_date: string; habit_title: string;
  category_id: number; category_name: string; kind: HabitKind; completed: 0 | 1;
  value: number | null; unit: string | null; entry_created_at_utc: string; entry_updated_at_utc: string;
  habit_created_at_utc: string; habit_updated_at_utc: string; habit_archived_at_utc: string | null;
  habit_created_local_date: string | null; habit_archived_local_date: string | null;
};

export function readExportRows(db: Pick<SQLiteDatabase, 'getAllAsync'>, filter: ExportFilter = {}): Promise<ExportRow[]> {
  const where: string[] = []; const params: (string | number)[] = [];
  if (filter.first !== undefined || filter.last !== undefined) {
    if (!filter.first || !filter.last) throw new BusinessError('Indica ambas fechas en formato AAAA-MM-DD.');
    try { validateLocalDate(filter.first); validateLocalDate(filter.last); }
    catch (cause) { throw new BusinessError('Escribe fechas válidas en formato AAAA-MM-DD.', { cause }); }
    if (filter.first > filter.last) throw new BusinessError('La fecha inicial debe ser anterior o igual a la final.');
    where.push('e.local_date BETWEEN ? AND ?'); params.push(filter.first, filter.last);
  }
  for (const [column, value] of [['habit_id', filter.habitId], ['category_id', filter.categoryId]] as const) {
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value < 1) throw new BusinessError('Filtro inválido.');
    where.push(`e.${column} = ?`); params.push(value);
  }
  // One read observes one SQLite snapshot; snapshots in entries are never replaced by current names.
  return withDataAccess(() => db.getAllAsync<ExportRow>(`
    SELECT e.id AS entry_id, e.habit_id, e.local_date, e.habit_title, e.category_id,
      e.category_name, e.kind, e.completed, e.value, e.unit,
      e.created_at AS entry_created_at_utc, e.updated_at AS entry_updated_at_utc,
      h.created_at AS habit_created_at_utc, h.updated_at AS habit_updated_at_utc,
      h.archived_at AS habit_archived_at_utc, h.created_local_date AS habit_created_local_date,
      h.archived_local_date AS habit_archived_local_date
    FROM habit_entries e JOIN habits h ON h.id = e.habit_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY e.local_date, e.habit_id, e.id`, ...params));
}
