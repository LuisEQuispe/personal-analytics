export function localDate(date = new Date()): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function validateLocalDate(value: string): void {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error('Fecha local inválida.');
  const [, y, m, d] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]) {
    throw new Error('Fecha local inválida.');
  }
}

/** Calendar arithmetic, independent of elapsed hours and DST. */
export function nextLocalDate(value: string): string {
  validateLocalDate(value);
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  const result = date.toISOString().slice(0, 10);
  validateLocalDate(result);
  return result;
}

export function weekday(value: string): number {
  validateLocalDate(value);
  return new Date(`${value}T12:00:00Z`).getUTCDay();
}

export function shiftDay(value: string, direction: -1 | 1): string | null {
  validateLocalDate(value);
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + direction);
  const result = date.toISOString().slice(0, 10);
  return /^\d{4}-/.test(result) && !result.startsWith('0000') ? result : null;
}

export function monthDays(value: string): string[] {
  validateLocalDate(value);
  const prefix = value.slice(0, 7);
  const date = new Date(`${prefix}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return Array.from({ length: date.getUTCDate() }, (_, day) => `${prefix}-${String(day + 1).padStart(2, '0')}`);
}

/** Month navigation preserves the selected day where possible, clamping at month end. */
export function shiftMonth(value: string, direction: -1 | 1): string | null {
  validateLocalDate(value);
  const index = Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1 + direction;
  if (index < 12 || index > 119999) return null;
  const first = `${String(Math.floor(index / 12)).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}-01`;
  const days = monthDays(first);
  return days[Math.min(Number(value.slice(8)), days.length) - 1];
}
