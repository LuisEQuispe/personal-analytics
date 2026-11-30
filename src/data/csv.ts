import { quantityInput } from './measurements';
import type { ExportRow } from './record-export';

export const CSV_HEADERS = [
  'csv_version', 'source', 'entry_id', 'habit_id', 'local_date', 'habit_title',
  'category_id', 'category_name', 'type', 'state', 'value', 'value_is_null', 'unit',
  'entry_created_at_utc', 'entry_updated_at_utc', 'habit_created_at_utc', 'habit_updated_at_utc',
  'habit_archived_at_utc', 'habit_created_local_date', 'habit_archived_local_date',
] as const;

// Prefix potentially executable spreadsheet text, including leading whitespace/control characters.
// Quoting alone does not prevent formula execution. See ARCHITECTURE for limits of this mitigation.
const formula = /^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]*([=+\-@＝＋－＠]|[\t\r\n])/u;
function cell(value: string | number | null) {
  let text = value === null ? '' : String(value);
  if (typeof value === 'string' && formula.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function recordsCsv(rows: readonly ExportRow[], source: 'normal' | 'demo'): string {
  const lines = [CSV_HEADERS.map(cell).join(',')];
  for (const row of rows) {
    // Quantities are stored as integer thousandths; never convert through floating point division.
    const value = row.value === null ? null : row.kind === 'quantity'
      ? quantityInput(row.value).replace(',', '.') : row.value;
    lines.push([
      1, source, row.entry_id, row.habit_id, row.local_date, row.habit_title,
      row.category_id, row.category_name, row.kind, row.completed ? 'done' : 'pending',
      value, row.value === null ? 1 : 0, row.unit,
      row.entry_created_at_utc, row.entry_updated_at_utc, row.habit_created_at_utc,
      row.habit_updated_at_utc, row.habit_archived_at_utc,
      row.habit_created_local_date, row.habit_archived_local_date,
    ].map(cell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
