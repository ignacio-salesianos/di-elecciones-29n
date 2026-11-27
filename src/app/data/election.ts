/** Datos fijos de las elecciones: partidos, resultado de 2023 y calendario del 29N. */

export type PartyId = 'PP' | 'PSOE' | 'Vox' | 'Sumar';

export interface Party {
  id: PartyId;
  name: string;
  color: string;
  /** Resultado de las generales del 23 de julio de 2023 (Ministerio del Interior). */
  vote2023: number;
  seats2023: number;
}

export const PARTIES: Party[] = [
  { id: 'PP', name: 'PP', color: '#1d8fe1', vote2023: 33.05, seats2023: 137 },
  { id: 'PSOE', name: 'PSOE', color: '#ef3340', vote2023: 31.7, seats2023: 121 },
  { id: 'Vox', name: 'Vox', color: '#63be21', vote2023: 12.39, seats2023: 33 },
  { id: 'Sumar', name: 'Sumar', color: '#e5397a', vote2023: 12.31, seats2023: 31 }
];

export const PARTY_BY_ID = Object.fromEntries(PARTIES.map((p) => [p.id, p])) as Record<PartyId, Party>;

export const TOTAL_SEATS = 350;
export const MAJORITY = 176;

export const ELECTION_DAY = '2026-11-29';

/** Momentos clave de la convocatoria (se marcan sobre la gráfica). */
export const EVENTS: { date: string; label: string; short: string }[] = [
  { date: '2026-10-05', label: 'Sánchez anuncia el adelanto electoral', short: 'Adelanto' },
  { date: '2026-11-13', label: 'Arranca la campaña electoral', short: 'Campaña' },
  { date: '2026-11-24', label: 'Prohibido publicar encuestas (5 días antes, art. 69.7 LOREG)', short: 'Veto' },
  // sin texto en la gráfica (quedaría encima del 29N), pero sí sale en la tarjeta del día
  { date: '2026-11-28', label: 'Jornada de reflexión', short: '' },
  { date: ELECTION_DAY, label: 'Elecciones generales', short: '29N' }
];

/** Sondeos encargados por los propios partidos: se pueden excluir de la media. */
export const PARTISAN_POLLSTERS = ['PSOE', 'PP', 'Vox'];
