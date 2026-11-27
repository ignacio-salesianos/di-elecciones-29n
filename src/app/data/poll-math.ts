/**
 * Cálculos sobre las encuestas (funciones puras, sin Angular ni lightweight-charts).
 *
 * Media de encuestas: para cada día se toman las encuestas de los últimos N días y se hace
 * una media ponderada:
 *   - una sola encuesta por encuestadora (la más reciente), para que los "tracking" diarios
 *     (40dB, SW Demoscopia...) no pesen 10 veces más que una encuesta normal;
 *   - peso por tamaño de muestra (raíz cuadrada, con tope de 5.000 para que un CIS de 45.000
 *     entrevistas no se lo coma todo);
 *   - peso por antigüedad (una encuesta de hoy cuenta más que una de hace N días).
 */
import { PARTISAN_POLLSTERS, PARTIES, PartyId } from './election';

export interface Poll {
  date: string; // YYYY-MM-DD (fin del trabajo de campo)
  pollster: string;
  sample: number | null;
  vote: Partial<Record<PartyId, number>>;
  seats: Partial<Record<PartyId, number>>;
  partisan: boolean;
}

export type Field = 'vote' | 'seats';

export interface AverageOptions {
  windowDays: number;
  onePerPollster: boolean;
  includePartisan: boolean;
}

// ---------------------------------------------------------------- fechas (en UTC para no liarla con el horario de verano)

const DAY_MS = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso: string, days: number) => toIso(toMs(iso) + days * DAY_MS);
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY_MS);

/** Todos los días entre dos fechas (incluidas). */
export function calendar(from: string, to: string): string[] {
  const days: string[] = [];
  for (let ms = toMs(from); ms <= toMs(to); ms += DAY_MS) days.push(toIso(ms));
  return days;
}

// ---------------------------------------------------------------- lectura del CSV

export function parsePolls(csv: string): Poll[] {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const cols = header.split(',');
  const num = (v: string | undefined) => (v === undefined || v.trim() === '' ? undefined : Number(v));

  return rows
    .map((row) => {
      const cells = row.split(',');
      const get = (name: string) => cells[cols.indexOf(name)];
      const vote: Poll['vote'] = {};
      const seats: Poll['seats'] = {};
      for (const p of PARTIES) {
        const v = num(get(p.id));
        const s = num(get(`${p.id}_seats`));
        if (v !== undefined) vote[p.id] = v;
        if (s !== undefined) seats[p.id] = s;
      }
      const pollster = get('pollster');
      return {
        date: get('date'),
        pollster,
        sample: num(get('sample')) ?? null,
        vote,
        seats,
        partisan: PARTISAN_POLLSTERS.includes(pollster)
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------- media de encuestas

function weightedMean(items: { value: number; weight: number }[]): number | null {
  const total = items.reduce((acc, i) => acc + i.weight, 0);
  return total ? items.reduce((acc, i) => acc + i.value * i.weight, 0) / total : null;
}

/** Encuestas que entran en la media del día `day` para un partido y un campo. */
function pollsInWindow(polls: Poll[], day: string, party: PartyId, field: Field, opts: AverageOptions): Poll[] {
  const from = addDays(day, -opts.windowDays + 1);
  let list = polls.filter(
    (p) => p.date >= from && p.date <= day && p[field][party] !== undefined && (opts.includePartisan || !p.partisan)
  );
  if (opts.onePerPollster) {
    const latest = new Map<string, Poll>();
    for (const p of list) {
      const prev = latest.get(p.pollster);
      if (!prev || p.date > prev.date || (p.date === prev.date && (p.sample ?? 0) > (prev.sample ?? 0))) {
        latest.set(p.pollster, p);
      }
    }
    list = [...latest.values()];
  }
  return list;
}

export function averageOn(polls: Poll[], day: string, party: PartyId, field: Field, opts: AverageOptions): number | null {
  const list = pollsInWindow(polls, day, party, field, opts);
  return weightedMean(
    list.map((p) => {
      const sampleWeight = Math.sqrt(Math.min(p.sample ?? 1000, 5000) / 1000);
      const age = daysBetween(p.date, day);
      const recencyWeight = (opts.windowDays - age) / opts.windowDays; // 1 hoy → casi 0 al final de la ventana
      return { value: p[field][party]!, weight: sampleWeight * recencyWeight };
    })
  );
}

/** Serie diaria de la media (null los días sin encuestas en la ventana). */
export function averageSeries(polls: Poll[], days: string[], party: PartyId, field: Field, opts: AverageOptions) {
  return days.map((day) => ({ day, value: averageOn(polls, day, party, field, opts) }));
}

// ---------------------------------------------------------------- datos por día

export const usable = (polls: Poll[], includePartisan: boolean) => polls.filter((p) => includePartisan || !p.partisan);

/** Mínimo, máximo y media de las encuestas publicadas un día concreto (para las barras de rango). */
export function dailyRange(polls: Poll[], day: string, party: PartyId) {
  const values = polls.filter((p) => p.date === day && p.vote[party] !== undefined).map((p) => p.vote[party]!);
  if (!values.length) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return { low: Math.min(...values), high: Math.max(...values), mean, count: values.length };
}

/** Ventaja media PP − PSOE de las encuestas de un día (para el histograma). */
export function dailyLead(polls: Poll[], day: string): number | null {
  const leads = polls
    .filter((p) => p.date === day && p.vote.PP !== undefined && p.vote.PSOE !== undefined)
    .map((p) => p.vote.PP! - p.vote.PSOE!);
  return leads.length ? leads.reduce((a, b) => a + b, 0) / leads.length : null;
}

// ---------------------------------------------------------------- sesgo de cada encuestadora

export interface HouseEffect {
  pollster: string;
  polls: number;
  lead: number; // ventaja PP − PSOE media que da esta encuestadora
  deviation: number; // cuánto se separa de la media de encuestas de esos mismos días
  partisan: boolean;
}

/**
 * "House effect": si una encuestadora da sistemáticamente más (o menos) ventaja al PP
 * que la media del resto en las mismas fechas.
 */
export function houseEffects(polls: Poll[], opts: AverageOptions): HouseEffect[] {
  const byPollster = new Map<string, { leads: number[]; devs: number[]; partisan: boolean }>();
  for (const p of polls) {
    if (p.vote.PP === undefined || p.vote.PSOE === undefined) continue;
    const pp = averageOn(polls, p.date, 'PP', 'vote', opts);
    const psoe = averageOn(polls, p.date, 'PSOE', 'vote', opts);
    if (pp === null || psoe === null) continue;
    const lead = p.vote.PP - p.vote.PSOE;
    const entry = byPollster.get(p.pollster) ?? { leads: [], devs: [], partisan: p.partisan };
    entry.leads.push(lead);
    entry.devs.push(lead - (pp - psoe));
    byPollster.set(p.pollster, entry);
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return [...byPollster.entries()]
    .map(([pollster, e]) => ({ pollster, polls: e.leads.length, lead: mean(e.leads), deviation: mean(e.devs), partisan: e.partisan }))
    .sort((a, b) => b.deviation - a.deviation);
}
