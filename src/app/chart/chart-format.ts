import { Time, isBusinessDay } from 'lightweight-charts';

/** lightweight-charts puede devolver la fecha como texto, como objeto {year, month, day} o como timestamp. */
export function timeToIso(time: Time): string {
  if (typeof time === 'string') return time;
  if (isBusinessDay(time)) {
    return `${time.year}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`;
  }
  return new Date(time * 1000).toISOString().slice(0, 10);
}

const toDate = (time: Time | string) => new Date(`${typeof time === 'string' ? time : timeToIso(time)}T12:00:00Z`);

const tickFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const legendFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** "5 oct" en el eje de tiempo. */
export const formatTick = (time: Time) => tickFmt.format(toDate(time)).replace('.', '');
/** "vie, 20 nov 2026" en la etiqueta de la cruz. */
export const formatDayLong = (time: Time) => longFmt.format(toDate(time));
/** "viernes, 20 de noviembre" en la leyenda. */
export const formatLegendDay = (iso: string) => legendFmt.format(toDate(iso));

/** Color con transparencia a partir de un hex (#rrggbb). */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
