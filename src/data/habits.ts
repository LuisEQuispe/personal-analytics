import type { SQLiteDatabase } from 'expo-sqlite';
import { localDate, shiftDay, validateLocalDate, weekday } from './dates';
import { BusinessError, rethrowDuplicate } from './errors';
import { changeFrequency, DAILY, validateFrequency } from './schedules';
import { notifyChanges, dataRevision, assertDataRevision } from './changes';
import { runStatement } from './run-statement';
import { validateMeasurement, validateValue, type Measurement } from './measurements';

export type Category = { id: number; name: string };
export type Habit = Measurement & {
  id: number; title: string; categoryId: number; categoryName: string;
  archivedAt: string | null; completed: 0 | 1 | null;
  weekdays: number; nextWeekdays: number | null; nextFrom: string | null; scheduled: 0 | 1;
  value: number | null; measurementLocked: 0 | 1;
};
type Database = Pick<SQLiteDatabase, 'runAsync' | 'getAllAsync' | 'getFirstAsync' | 'withTransactionAsync'> & Partial<Pick<SQLiteDatabase, 'prepareAsync'>>;

// Screens share one connection. Queue reads as well as writes so no query can
// join another operation's asynchronous transaction and expose uncommitted data.
let operationTail: Promise<void> = Promise.resolve();
export function withDataAccess<T>(task: () => Promise<T>): Promise<T> {
  const result = operationTail.then(task);
  // Recover only the queue; callers still receive their original result/rejection.
  operationTail = result.then(() => {}, () => {});
  return result;
}
export async function mutate(task: () => Promise<void>): Promise<void> {
  const revision = dataRevision();
  await withDataAccess(async () => {
    assertDataRevision(revision);
    await task();
  });
  notifyChanges();
}
export const saveCategory = (...args: Parameters<typeof saveCategoryImpl>) => mutate(() => saveCategoryImpl(...args));
export const saveHabit = (...args: Parameters<typeof saveHabitImpl>) => mutate(() => saveHabitImpl(...args));
export const archiveHabit = (...args: Parameters<typeof archiveHabitImpl>) => mutate(() => archiveHabitImpl(...args));
export const setEntry = (...args: Parameters<typeof setEntryImpl>) => mutate(() => setEntryImpl(...args));
export const deleteHabit = (...args: Parameters<typeof deleteHabitImpl>) => mutate(() => deleteHabitImpl(...args));
export const deleteCategory = (...args: Parameters<typeof deleteCategoryImpl>) => mutate(() => deleteCategoryImpl(...args));
export const reactivateHabit = (...args: Parameters<typeof reactivateHabitImpl>) => mutate(() => reactivateHabitImpl(...args));
export const removeEntry = (...args: Parameters<typeof removeEntryImpl>) => mutate(() => removeEntryImpl(...args));

export async function habitEntryCount(db: Database, habitId: number): Promise<number> {
  id(habitId);
  return withDataAccess(async () => (await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM habit_entries WHERE habit_id = ?', habitId))!.count);
}
async function deleteHabitImpl(db: Database, habitId: number, expectedEntries: number): Promise<void> {
  id(habitId);
  if (!Number.isSafeInteger(expectedEntries) || expectedEntries < 0) throw new BusinessError('Revisa la cantidad de registros antes de eliminar.');
  await db.withTransactionAsync(async () => {
    const count = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM habit_entries WHERE habit_id = ?', habitId);
    if (count?.count !== expectedEntries) throw new BusinessError('Los registros cambiaron. Revisa de nuevo la confirmación.');
    await runStatement(db, 'DELETE FROM habit_entries WHERE habit_id = ?', habitId);
    await runStatement(db, 'DELETE FROM habit_schedules WHERE habit_id = ?', habitId);
    await runStatement(db, 'DELETE FROM habit_inactive_periods WHERE habit_id = ?', habitId);
    changed((await runStatement(db, 'DELETE FROM habits WHERE id = ?', habitId)).changes);
  });
}
async function deleteCategoryImpl(db: Database, categoryId: number): Promise<void> {
  id(categoryId);
  await db.withTransactionAsync(async () => {
    if (await db.getFirstAsync('SELECT id FROM habits WHERE category_id = ? LIMIT 1', categoryId)) {
      throw new BusinessError('Esta categoría contiene hábitos. Cámbialos de categoría desde Editar antes de eliminarla.');
    }
    if (await db.getFirstAsync('SELECT id FROM habit_entries WHERE category_id = ? LIMIT 1', categoryId)) {
      throw new BusinessError('La categoría se conserva porque tiene registros históricos asociados.');
    }
    changed((await runStatement(db, 'DELETE FROM categories WHERE id = ?', categoryId)).changes);
  });
}
async function removeEntryImpl(db: Database, habitId: number, date: string, today = localDate()): Promise<void> {
  id(habitId); validateLocalDate(date); validateLocalDate(today);
  if (date !== today) throw new BusinessError('Solo se pueden retirar registros del día actual.');
  await runStatement(db, 'DELETE FROM habit_entries WHERE habit_id = ? AND local_date = ?', habitId, date);
}
async function reactivateHabitImpl(db: Database, habitId: number, today = localDate()): Promise<void> {
  id(habitId); validateLocalDate(today);
  await db.withTransactionAsync(async () => {
    const habit = await db.getFirstAsync<{ archived_at: string | null; archived_local_date: string | null }>(
      'SELECT archived_at, archived_local_date FROM habits WHERE id = ?', habitId);
    if (!habit?.archived_at) throw new BusinessError('El hábito no existe o ya está activo.');
    if (!habit.archived_local_date) throw new BusinessError('No se conoce la fecha de archivado de este hábito antiguo. No se puede reactivar sin alterar su historial.');
    if (today < habit.archived_local_date) throw new BusinessError('Revisa la fecha del dispositivo: precede al archivado.');
    if (today > habit.archived_local_date) {
      const stop = shiftDay(habit.archived_local_date, 1)!;
      // Preserve archive day under the existing inclusive lifecycle contract.
      if (stop < today) await runStatement(db, 'INSERT INTO habit_inactive_periods(habit_id, valid_from, valid_until) VALUES (?, ?, ?)', habitId, stop, today);
    }
    await runStatement(db, "UPDATE habits SET archived_local_date = NULL, archived_at = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?", habitId);
  });
}

export function dayState(habit: Pick<Habit, 'scheduled' | 'completed'>): string {
  return !habit.scheduled ? 'No programado' : habit.completed === null ? 'Sin registro'
    : habit.completed === 1 ? 'Realizado' : 'Pendiente';
}

function nameAndKey(value: string, max: number): [string, string] {
  const name = value.trim().normalize('NFKC');
  if (!name || name.length > max) throw new BusinessError(`Escribe un nombre de entre 1 y ${max} caracteres.`);
  return [name, name.toLowerCase()];
}
function id(value: number) {
  if (!Number.isSafeInteger(value) || value < 1) throw new BusinessError('Identificador inválido.');
}
function changed(changes: number) {
  if (changes !== 1) throw new BusinessError('El elemento no existe o ya está archivado. Recarga la lista.');
}

export async function listCategories(db: Database): Promise<Category[]> {
  return withDataAccess(() => db.getAllAsync<Category>('SELECT id, name FROM categories ORDER BY name_key, id'));
}
async function saveCategoryImpl(db: Database, name: string, categoryId?: number): Promise<void> {
  const [value, key] = nameAndKey(name, 60);
  try {
    if (categoryId === undefined) {
      await runStatement(db, 'INSERT INTO categories (name, name_key) VALUES (?, ?)', value, key);
    } else {
      id(categoryId);
      const result = await runStatement(db,
        "UPDATE categories SET name = ?, name_key = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
        value, key, categoryId,
      );
      changed(result.changes);
    }
  } catch (cause) { rethrowDuplicate(cause); }
}
async function saveHabitImpl(db: Database, title: string, categoryId: number, habitId?: number,
  frequency?: number, today = localDate(), measurement?: Measurement): Promise<void> {
  id(categoryId);
  validateLocalDate(today);
  if (frequency !== undefined) validateFrequency(frequency);
  if (measurement !== undefined) validateMeasurement(measurement);
  const [value, key] = nameAndKey(title, 120);
  try {
    await db.withTransactionAsync(async () => {
      if (habitId === undefined) {
        const type = measurement ?? { kind: 'boolean', unit: null };
        const result = await runStatement(db, 'INSERT INTO habits (title, title_key, category_id, created_local_date, kind, unit) VALUES (?, ?, ?, ?, ?, ?)', value, key, categoryId, today, type.kind, type.unit);
        await runStatement(db, 'INSERT INTO habit_schedules(habit_id, valid_from, weekdays) VALUES (?, ?, ?)',
          result.lastInsertRowId, today, frequency ?? DAILY);
      } else {
        id(habitId);
        if (measurement !== undefined) {
          const previous = await db.getFirstAsync<Measurement & { locked: number }>(`SELECT kind, unit,
            EXISTS(SELECT 1 FROM habit_entries WHERE habit_id = habits.id) AS locked FROM habits WHERE id = ?`, habitId);
          if (previous?.locked && (previous.kind !== measurement.kind || previous.unit !== measurement.unit)) {
            throw new BusinessError('El tipo y la unidad no pueden cambiar porque el hábito ya tiene registros. Crea otro hábito para una medición diferente.');
          }
        }
        const result = await runStatement(db,
          `UPDATE habits SET title = ?, title_key = ?, category_id = ?,
           kind = COALESCE(?, kind), unit = CASE WHEN ? IS NULL THEN unit ELSE ? END,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND archived_at IS NULL`,
          value, key, categoryId, measurement?.kind ?? null, measurement?.kind ?? null, measurement?.unit ?? null, habitId,
        );
        changed(result.changes);
        if (frequency !== undefined) await changeFrequency(db, habitId, frequency, today);
      }
    });
  } catch (cause) { rethrowDuplicate(cause); }
}
async function archiveHabitImpl(db: Database, habitId: number, today = localDate()): Promise<void> {
  id(habitId);
  validateLocalDate(today);
  const result = await runStatement(db,
    `UPDATE habits SET archived_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), archived_local_date = ?,
     updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND archived_at IS NULL
     AND (created_local_date IS NULL OR created_local_date <= ?)`, today, habitId, today,
  );
  changed(result.changes);
}

export async function listHabits(db: Database, date = localDate()): Promise<Habit[]> {
  return withDataAccess(() => readHabits(db, date));
}

/** One queue slot and two reads; Today and management share the same snapshot. */
export async function loadDailyView(db: Database, date = localDate()) {
  return withDataAccess(async () => {
    const categories = await db.getAllAsync<Category>('SELECT id, name FROM categories ORDER BY name_key, id');
    const habits = await readHabits(db, date);
    return { categories, habits, day: habits.filter(habit => !habit.archivedAt && habit.scheduled) };
  });
}
async function readHabits(db: Database, date: string): Promise<Habit[]> {
  validateLocalDate(date);
  return db.getAllAsync<Habit>(
    `SELECT h.id, h.title, h.category_id AS categoryId, c.name AS categoryName,
     h.archived_at AS archivedAt, h.kind, h.unit, e.completed, e.value,
     EXISTS(SELECT 1 FROM habit_entries WHERE habit_id = h.id) AS measurementLocked,
     COALESCE(s.weekdays, 0) AS weekdays,
     n.weekdays AS nextWeekdays, n.valid_from AS nextFrom,
     CASE WHEN EXISTS(SELECT 1 FROM habit_inactive_periods p WHERE p.habit_id=h.id
       AND p.valid_from <= ? AND p.valid_until > ?) THEN 0 WHEN s.weekdays & ? THEN 1 ELSE 0 END AS scheduled FROM habits h
     JOIN categories c ON c.id = h.category_id
     LEFT JOIN habit_schedules s ON s.habit_id = h.id AND s.valid_from <= ? AND (s.valid_until IS NULL OR s.valid_until > ?)
     LEFT JOIN habit_schedules n ON n.habit_id = h.id AND n.valid_from = ?
     LEFT JOIN habit_entries e ON e.habit_id = h.id AND e.local_date = ?
     ORDER BY h.archived_at IS NOT NULL, c.name_key, h.title_key, h.id`,
    date, date, 1 << weekday(date), date, date, shiftDay(date, 1), date,
  );
}

export async function listDay(db: Database, date: string): Promise<Habit[]> {
  return (await listHabits(db, date)).filter((habit) => !habit.archivedAt && habit.scheduled);
}

async function setEntryImpl(db: Database, habitId: number, date: string, completed: boolean, value: number | null = null): Promise<void> {
  id(habitId);
  validateLocalDate(date);
  if (typeof completed !== 'boolean') throw new BusinessError('Estado de registro inválido.');
  const habit = await db.getFirstAsync<Measurement>('SELECT kind, unit FROM habits WHERE id = ?', habitId);
  if (!habit) throw new BusinessError('El hábito no existe. Actualiza la lista.');
  validateValue(habit.kind, value);
  const result = await runStatement(db,
    `INSERT INTO habit_entries (habit_id, local_date, completed, habit_title, category_id, category_name, kind, unit, value)
     SELECT h.id, ?, ?, h.title, c.id, c.name, h.kind, h.unit, ? FROM habits h JOIN categories c ON c.id = h.category_id
     WHERE h.id = ? AND h.archived_at IS NULL
     AND NOT EXISTS(SELECT 1 FROM habit_inactive_periods p WHERE p.habit_id=h.id AND p.valid_from <= ? AND p.valid_until > ?)
     AND EXISTS (SELECT 1 FROM habit_schedules s WHERE s.habit_id = h.id AND s.valid_from <= ?
       AND (s.valid_until IS NULL OR s.valid_until > ?) AND (s.weekdays & ?) <> 0)
     ON CONFLICT(habit_id, local_date) DO UPDATE SET completed = excluded.completed, value = excluded.value,
     updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`, date, completed ? 1 : 0, value, habitId, date, date, date, date, 1 << weekday(date),
  );
  if (result.changes !== 1) throw new BusinessError('El hábito no está programado para esta fecha, no existe o está archivado. Actualiza la lista.');
}
