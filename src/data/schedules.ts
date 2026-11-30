import type { SQLiteDatabase } from 'expo-sqlite';
import { nextLocalDate, validateLocalDate } from './dates';
import { BusinessError } from './errors';

export const DAILY = 127;
export const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export type Schedule = { weekdays: number; validFrom: string; validUntil: string | null };
type Database = Pick<SQLiteDatabase, 'getFirstAsync' | 'runAsync'>;

export function validateFrequency(mask: number): void {
  if (!Number.isInteger(mask) || mask < 1 || mask > DAILY) {
    throw new BusinessError('Selecciona al menos un día de la semana.');
  }
}
export function frequencyLabel(mask: number): string {
  return mask === DAILY ? 'Diario' : WEEKDAYS.filter((_, day) => mask & (1 << day)).join(', ');
}
export function scheduleAt(db: Database, habitId: number, date: string): Promise<Schedule | null> {
  validateLocalDate(date);
  return db.getFirstAsync<Schedule>(`SELECT weekdays, valid_from AS validFrom, valid_until AS validUntil
    FROM habit_schedules WHERE habit_id = ? AND valid_from <= ? AND (valid_until IS NULL OR valid_until > ?)`,
  habitId, date, date);
}

/** Caller owns the transaction with the habit edit. Never rewrites an elapsed period. */
export async function changeFrequency(db: Database, habitId: number, mask: number, today: string): Promise<void> {
  validateFrequency(mask);
  const tomorrow = nextLocalDate(today);
  const later = await db.getFirstAsync(`SELECT id FROM habit_schedules WHERE habit_id = ? AND
    (valid_from > ? OR (valid_from = ? AND valid_until IS NOT NULL)) LIMIT 1`, habitId, tomorrow, tomorrow);
  if (later) throw new BusinessError('La fecha del dispositivo precede a cambios ya vigentes. Revisa la fecha antes de editar la frecuencia.');
  const current = await scheduleAt(db, habitId, today);
  if (!current) throw new BusinessError('No hay una frecuencia vigente para este hábito. Actualiza la lista.');
  const pending = await scheduleAt(db, habitId, tomorrow);
  if (pending?.weekdays === mask) return;
  if (pending?.validFrom === tomorrow) {
    await db.runAsync('UPDATE habit_schedules SET weekdays = ? WHERE habit_id = ? AND valid_from = ?', mask, habitId, tomorrow);
    return;
  }
  await db.runAsync('UPDATE habit_schedules SET valid_until = ? WHERE habit_id = ? AND valid_from = ?',
    tomorrow, habitId, current.validFrom);
  await db.runAsync('INSERT INTO habit_schedules(habit_id, valid_from, weekdays) VALUES (?, ?, ?)', habitId, tomorrow, mask);
}
