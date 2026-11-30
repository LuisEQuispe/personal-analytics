import { BusinessError } from './errors';

export type HabitKind = 'boolean' | 'quantity' | 'duration';
export type QuantityUnit = 'count' | 'ml' | 'km' | 'pages' | 'steps';
export type Measurement = { kind: HabitKind; unit: QuantityUnit | 's' | null };
export const MAX_VALUE = 999999999999;
export const QUANTITY_UNITS: Record<QuantityUnit, string> = {
  count: 'unidades', ml: 'ml', km: 'km', pages: 'páginas', steps: 'pasos',
};
export const KIND_LABELS: Record<HabitKind, string> = { boolean: 'Sí / no', quantity: 'Cantidad', duration: 'Duración' };

export function validateMeasurement({ kind, unit }: Measurement): void {
  if (!(kind === 'boolean' && unit === null) && !(kind === 'duration' && unit === 's')
    && !(kind === 'quantity' && unit !== null && Object.hasOwn(QUANTITY_UNITS, unit))) {
    throw new BusinessError('Selecciona un tipo y una unidad compatibles.');
  }
}
export function validateValue(kind: HabitKind, value: number | null): void {
  if (value === null) return;
  if (kind === 'boolean' || !Number.isSafeInteger(value) || value < 0 || value > MAX_VALUE) {
    throw new BusinessError('Valor no válido. Usa una cantidad positiva o cero dentro del límite permitido.');
  }
}
export function parseQuantity(text: string): number | null {
  const input = text.trim().replace(',', '.');
  if (!input) return null;
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(input)) throw new BusinessError('Escribe cero o una cantidad positiva, con hasta 9 enteros y 3 decimales.');
  const [whole, fraction = ''] = input.split('.');
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
}
export function quantityInput(value: number | null): string {
  if (value === null) return '';
  return `${Math.floor(value / 1000)}${value % 1000 ? `,${String(value % 1000).padStart(3, '0').replace(/0+$/, '')}` : ''}`;
}
export function parseDuration(minutes: string, seconds: string): number | null {
  const m = minutes.trim(), s = seconds.trim();
  if (!m && !s) return null;
  if ((m && !/^\d{1,11}$/.test(m)) || (s && !/^\d{1,2}$/.test(s)) || Number(s) > 59) {
    throw new BusinessError('Usa minutos enteros y segundos entre 0 y 59.');
  }
  const value = Number(m) * 60 + Number(s);
  validateValue('duration', value);
  return value;
}
export function formatValue(kind: HabitKind, unit: Measurement['unit'], value: number | null): string {
  if (kind === 'boolean') return '';
  if (value === null) return 'Sin valor';
  if (kind === 'duration') return `${Math.floor(value / 60)} min ${value % 60} s`;
  return `${quantityInput(value)} ${QUANTITY_UNITS[unit as QuantityUnit]}`;
}

/** Means can contain fractional storage units; approximation is always explicit. */
export function formatNumericIndicator(measurement: Measurement, value: number | null, average = false): string {
  if (value === null) return 'Sin valores';
  if (!average) return formatValue(measurement.kind, measurement.unit, value);
  const decimal = (n: number, places: number) => n.toFixed(places).replace(/\.?0+$/, '').replace('.', ',');
  if (measurement.kind === 'duration') {
    const rounded = Math.round(value * 1000) / 1000;
    return `≈ ${Math.floor(rounded / 60)} min ${decimal(rounded % 60, 3)} s`;
  }
  return `≈ ${decimal(value / 1000, 6)} ${QUANTITY_UNITS[measurement.unit as QuantityUnit]}`;
}
