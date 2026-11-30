import { validateLocalDate } from './dates';

const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function formatDate(date: string): string {
  validateLocalDate(date);
  return `${Number(date.slice(8))} de ${months[Number(date.slice(5, 7)) - 1]} de ${date.slice(0, 4)}`;
}
export function formatMonth(date: string): string {
  validateLocalDate(date);
  return `${months[Number(date.slice(5, 7)) - 1]} de ${date.slice(0, 4)}`;
}
export function inputDate(date: string): string {
  validateLocalDate(date);
  return `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}
export function parseInputDate(value: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) throw new Error('Escribe la fecha como día/mes/año.');
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  validateLocalDate(date);
  return date;
}

export function calendarColumns(width: number, fontScale: number): number {
  if (width >= 336 && fontScale <= 1.25) return 7;
  return Math.max(1, Math.min(fontScale > 1.8 ? 2 : 3, Math.floor(width / 48)));
}
