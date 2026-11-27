import { Injectable, computed, signal } from '@angular/core';
import { ELECTION_DAY, EVENTS, MAJORITY, PARTIES, PartyId } from './data/election';
import { POLLS_CSV } from './data/polls.data';
import {
  AverageOptions,
  addDays,
  averageSeries,
  calendar,
  dailyLead,
  dailyRange,
  daysBetween,
  houseEffects,
  parsePolls,
  usable
} from './data/poll-math';

export type RangePreset = 'all' | 'call' | 'month' | 'campaign';

/** Estado de la app: opciones del usuario y todos los datos derivados (signals + computed). */
@Injectable({ providedIn: 'root' })
export class TrackerStore {
  readonly polls = parsePolls(POLLS_CSV);
  readonly firstDay = this.polls[0].date;
  readonly lastPollDay = this.polls[this.polls.length - 1].date;
  /** Del primer sondeo al día de las elecciones: los días sin datos quedan en blanco en la gráfica. */
  readonly days = calendar(this.firstDay, ELECTION_DAY);

  // ------------------------------------------------------------ opciones
  readonly windowDays = signal(10);
  readonly onePerPollster = signal(true);
  readonly includePartisan = signal(false);
  readonly showRanges = signal(true);
  readonly show2023 = signal(true);
  readonly visible = signal<Record<PartyId, boolean>>({ PP: true, PSOE: true, Vox: true, Sumar: true });
  readonly highlightPollster = signal<string | null>(null);
  readonly rangePreset = signal<RangePreset>('all');
  /** Día bajo el cursor (null = ninguno → se muestra el último con datos). */
  readonly hoverDay = signal<string | null>(null);

  readonly options = computed<AverageOptions>(() => ({
    windowDays: this.windowDays(),
    onePerPollster: this.onePerPollster(),
    includePartisan: this.includePartisan()
  }));

  /** Encuestas que cuentan según la opción de incluir o no las de los partidos. */
  readonly activePolls = computed(() => usable(this.polls, this.includePartisan()));

  readonly pollsters = computed(() =>
    [...new Set(this.polls.map((p) => p.pollster))].sort((a, b) => a.localeCompare(b, 'es'))
  );

  // ------------------------------------------------------------ medias diarias
  /** Media de cada partido para cada día, hasta el último sondeo (después: null). */
  private seriesFor(field: 'vote' | 'seats') {
    const days = this.days.filter((d) => d <= this.lastPollDay);
    return Object.fromEntries(
      PARTIES.map((p) => {
        const values = new Map(averageSeries(this.activePolls(), days, p.id, field, this.options()).map((x) => [x.day, x.value]));
        return [p.id, this.days.map((d) => values.get(d) ?? null)];
      })
    ) as Record<PartyId, (number | null)[]>;
  }

  readonly voteAvg = computed(() => this.seriesFor('vote'));
  readonly seatsAvg = computed(() => this.seriesFor('seats'));

  readonly leadAvg = computed(() => {
    const { PP, PSOE } = this.voteAvg();
    return this.days.map((_, i) => (PP[i] !== null && PSOE[i] !== null ? PP[i]! - PSOE[i]! : null));
  });

  /** Escaños del bloque PP + Vox y del bloque PSOE + Sumar. */
  readonly blocs = computed(() => {
    const s = this.seatsAvg();
    const sum = (a: (number | null)[], b: (number | null)[], i: number) =>
      a[i] !== null && b[i] !== null ? a[i]! + b[i]! : null;
    return {
      right: this.days.map((_, i) => sum(s.PP, s.Vox, i)),
      left: this.days.map((_, i) => sum(s.PSOE, s.Sumar, i))
    };
  });

  // ------------------------------------------------------------ datos por día
  readonly ranges = computed(() =>
    Object.fromEntries(PARTIES.map((p) => [p.id, this.days.map((d) => dailyRange(this.activePolls(), d, p.id))])) as Record<
      PartyId,
      ReturnType<typeof dailyRange>[]
    >
  );

  readonly dailyLeads = computed(() => this.days.map((d) => dailyLead(this.activePolls(), d)));

  readonly pollsPerDay = computed(() => {
    const counts = new Map<string, number>();
    for (const p of this.activePolls()) counts.set(p.date, (counts.get(p.date) ?? 0) + 1);
    return this.days.map((d) => counts.get(d) ?? 0);
  });

  /** Encuestas de la encuestadora destacada (una por día: la de más muestra). */
  readonly highlighted = computed(() => {
    const name = this.highlightPollster();
    if (!name) return [];
    const byDay = new Map<string, (typeof this.polls)[number]>();
    for (const p of this.polls.filter((x) => x.pollster === name)) {
      const prev = byDay.get(p.date);
      if (!prev || (p.sample ?? 0) > (prev.sample ?? 0)) byDay.set(p.date, p);
    }
    return [...byDay.values()];
  });

  readonly houseEffects = computed(() => houseEffects(this.polls, { ...this.options(), includePartisan: true }));

  // ------------------------------------------------------------ resumen del día (leyenda)
  readonly lastDataIndex = this.days.indexOf(this.lastPollDay);

  /** Día que enseña la leyenda: el del cursor o, si no hay, el último con encuestas. */
  readonly focusIndex = computed(() => {
    const hover = this.hoverDay();
    const i = hover ? this.days.indexOf(hover) : -1;
    return i >= 0 ? i : this.lastDataIndex;
  });

  readonly focus = computed(() => {
    const i = this.focusIndex();
    const day = this.days[i];
    const vote = this.voteAvg();
    const seats = this.seatsAvg();
    const prev = i - 30;
    return {
      day,
      isFuture: day > this.lastPollDay,
      parties: PARTIES.map((p) => ({
        ...p,
        vote: vote[p.id][i],
        seats: seats[p.id][i],
        change30: vote[p.id][i] !== null && prev >= 0 && vote[p.id][prev] !== null ? vote[p.id][i]! - vote[p.id][prev]! : null,
        range: this.ranges()[p.id][i]
      })),
      lead: this.leadAvg()[i],
      right: this.blocs().right[i],
      left: this.blocs().left[i],
      polls: this.pollsPerDay()[i],
      event: EVENTS.find((e) => e.date === day) ?? null
    };
  });

  readonly majority = MAJORITY;

  /** Días que faltan para votar (desde hoy, en la hora local del usuario). */
  readonly daysToElection = (() => {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return daysBetween(today, ELECTION_DAY);
  })();

  readonly campaignStart = EVENTS[1].date;
  readonly callDay = EVENTS[0].date;
  readonly monthStart = addDays(ELECTION_DAY, -30);

  toggleParty(id: PartyId): void {
    this.visible.update((v) => ({ ...v, [id]: !v[id] }));
  }
}
