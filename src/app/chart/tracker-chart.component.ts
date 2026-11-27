import { AfterViewInit, Component, ElementRef, OnDestroy, effect, inject, signal, untracked, viewChild } from '@angular/core';
import {
  BarSeries,
  BaselineSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  LineSeries,
  LineStyle,
  MouseEventParams,
  PriceFormatCustom,
  Time,
  createChart,
  createSeriesMarkers,
  createTextWatermark
} from 'lightweight-charts';
import { ELECTION_DAY, EVENTS, MAJORITY, PARTIES, PartyId } from '../data/election';
import { RangePreset, TrackerStore } from '../tracker.store';
import { alpha, timeToIso, formatDayLong, formatTick } from './chart-format';

/** Paneles de la gráfica (todos comparten el eje de tiempo y la cruz del cursor). */
const PANE = { vote: 0, lead: 1, seats: 2, polls: 3 } as const;

const percent: PriceFormatCustom = {
  type: 'custom',
  minMove: 0.01,
  formatter: (v: number) => `${v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
};
const points: PriceFormatCustom = {
  type: 'custom',
  minMove: 0.01,
  formatter: (v: number) => `${v > 0 ? '+' : ''}${v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`
};
const seats: PriceFormatCustom = { type: 'custom', minMove: 1, formatter: (v: number) => `${Math.round(v)}` };
const integer: PriceFormatCustom = { type: 'custom', minMove: 1, formatter: (v: number) => `${Math.round(v)}` };

/**
 * Envoltorio de Angular para lightweight-charts.
 * La gráfica se crea una vez (ngAfterViewInit) y luego unos `effect` le van pasando
 * los datos y las opciones que cambian en el store.
 */
@Component({
  selector: 'app-tracker-chart',
  standalone: true,
  template: `<div #host class="host" role="img" aria-label="Gráfica de la media de encuestas del 29N"></div>`,
  styles: [`.host { width: 100%; height: 100%; }`]
})
export class TrackerChartComponent implements AfterViewInit, OnDestroy {
  private store = inject(TrackerStore);
  private host = viewChild.required<ElementRef<HTMLDivElement>>('host');

  private chart?: IChartApi;
  /** Se pone a true cuando la gráfica existe: los effects esperan a esto. */
  private ready = signal(false);

  private avg = new Map<PartyId, ISeriesApi<'Line'>>();
  private range = new Map<PartyId, ISeriesApi<'Bar'>>();
  private highlight = new Map<PartyId, ISeriesApi<'Line'>>();
  private result2023 = new Map<PartyId, IPriceLine>();
  private eventsAnchor?: ISeriesApi<'Line'>;
  private markers?: ISeriesMarkersPluginApi<Time>;
  private lead?: ISeriesApi<'Baseline'>;
  private leadDaily?: ISeriesApi<'Histogram'>;
  private right?: ISeriesApi<'Baseline'>;
  private left?: ISeriesApi<'Line'>;
  private pollCount?: ISeriesApi<'Histogram'>;

  constructor() {
    // datos: se repinta cuando cambia la ventana de la media, el filtro de partidos, etc.
    effect(() => this.ready() && this.applyData());
    // visibilidad de cada partido / capas
    effect(() => this.ready() && this.applyVisibility());
    // encuestadora destacada
    effect(() => this.ready() && this.applyHighlight());
    // rango de fechas (botones Todo / Campaña...)
    effect(() => {
      const preset = this.store.rangePreset();
      if (this.ready() && this.framed) this.applyRange(preset);
    });
  }

  ngAfterViewInit(): void {
    const chart = createChart(this.host().nativeElement, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#c3cfdd',
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: 12,
        panes: { separatorColor: '#ffffff26', separatorHoverColor: '#ffffff14', enableResize: true }
      },
      grid: { vertLines: { color: '#ffffff0a' }, horzLines: { color: '#ffffff12' } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#ffffff26' },
      timeScale: {
        borderColor: '#ffffff26',
        rightOffset: 1,
        tickMarkFormatter: (time: Time) => formatTick(time)
      },
      localization: { locale: 'es-ES', timeFormatter: (time: Time) => formatDayLong(time) }
    });
    this.chart = chart;

    // ---------------------------------------------------- panel 0: intención de voto
    for (const p of PARTIES) {
      // barras de rango: mínimo-máximo de las encuestas publicadas ese día (la rayita = su media)
      this.range.set(
        p.id,
        chart.addSeries(
          BarSeries,
          {
            upColor: alpha(p.color, 0.55),
            downColor: alpha(p.color, 0.55),
            openVisible: false,
            thinBars: true,
            priceFormat: percent,
            lastValueVisible: false,
            priceLineVisible: false
          },
          PANE.vote
        )
      );

      // encuestadora destacada: línea discontinua con sus encuestas
      this.highlight.set(
        p.id,
        chart.addSeries(
          LineSeries,
          {
            color: p.color,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            pointMarkersVisible: true,
            pointMarkersRadius: 3,
            priceFormat: percent,
            lastValueVisible: false,
            priceLineVisible: false,
            crosshairMarkerVisible: false,
            visible: false
          },
          PANE.vote
        )
      );

      // media de encuestas
      const series = chart.addSeries(
        LineSeries,
        {
          color: p.color,
          lineWidth: 3,
          priceFormat: percent,
          title: p.name,
          priceLineVisible: false,
          crosshairMarkerRadius: 5
        },
        PANE.vote
      );
      this.avg.set(p.id, series);

      // resultado de 2023 como línea horizontal de referencia
      this.result2023.set(
        p.id,
        series.createPriceLine({
          price: p.vote2023,
          color: alpha(p.color, 0.7),
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `${p.name} 2023`
        })
      );
    }

    // serie invisible que solo sirve de "ancla" para los marcadores de los momentos clave
    this.eventsAnchor = chart.addSeries(
      LineSeries,
      {
        color: 'transparent',
        lineVisible: false,
        lastValueVisible: false,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
        priceFormat: percent,
        // que no cuente para la escala vertical (si no, la estira de 0 a 45 %)
        autoscaleInfoProvider: () => null
      },
      PANE.vote
    );
    this.markers = createSeriesMarkers(this.eventsAnchor, [], { autoScale: false });
    // margen arriba para que quepan los marcadores encima de la línea más alta
    chart.panes()[PANE.vote].priceScale('right').applyOptions({ scaleMargins: { top: 0.14, bottom: 0.05 } });

    // ---------------------------------------------------- panel 1: ventaja PP − PSOE
    this.leadDaily = chart.addSeries(
      HistogramSeries,
      { priceFormat: points, lastValueVisible: false, priceLineVisible: false },
      PANE.lead
    );
    this.lead = chart.addSeries(
      BaselineSeries,
      {
        baseValue: { type: 'price', price: 0 },
        topLineColor: PARTIES[0].color,
        topFillColor1: alpha(PARTIES[0].color, 0.35),
        topFillColor2: alpha(PARTIES[0].color, 0.05),
        bottomLineColor: PARTIES[1].color,
        bottomFillColor1: alpha(PARTIES[1].color, 0.05),
        bottomFillColor2: alpha(PARTIES[1].color, 0.35),
        lineWidth: 2,
        priceFormat: points,
        title: 'PP − PSOE',
        priceLineVisible: false
      },
      PANE.lead
    );
    this.lead.createPriceLine({ price: 0, color: '#ffffff40', lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: false, title: '' });

    // ---------------------------------------------------- panel 2: escaños de los bloques
    this.left = chart.addSeries(
      LineSeries,
      { color: alpha('#ef3340', 0.8), lineWidth: 2, lineStyle: LineStyle.Dashed, priceFormat: seats, title: 'PSOE+Sumar', priceLineVisible: false },
      PANE.seats
    );
    this.right = chart.addSeries(
      BaselineSeries,
      {
        baseValue: { type: 'price', price: MAJORITY },
        topLineColor: '#3ddc97',
        topFillColor1: alpha('#3ddc97', 0.35),
        topFillColor2: alpha('#3ddc97', 0.05),
        bottomLineColor: '#ff9f43',
        bottomFillColor1: alpha('#ff9f43', 0.05),
        bottomFillColor2: alpha('#ff9f43', 0.35),
        lineWidth: 2,
        priceFormat: seats,
        title: 'PP+Vox',
        priceLineVisible: false
      },
      PANE.seats
    );
    this.right.createPriceLine({
      price: MAJORITY,
      color: '#ffffffaa',
      lineWidth: 1,
      lineStyle: LineStyle.LargeDashed,
      axisLabelVisible: true,
      title: 'Mayoría 176'
    });

    // ---------------------------------------------------- panel 3: nº de encuestas al día
    this.pollCount = chart.addSeries(
      HistogramSeries,
      { color: alpha('#8fb3e0', 0.6), priceFormat: integer, lastValueVisible: false, priceLineVisible: false },
      PANE.polls
    );

    // tamaño relativo de cada panel y su título (marca de agua de texto)
    const titles = ['Intención de voto · media de encuestas', 'Ventaja PP − PSOE (puntos)', 'Escaños: bloques vs mayoría absoluta', 'Encuestas publicadas al día'];
    const stretch = [5, 1.6, 1.8, 0.8];
    chart.panes().forEach((pane, i) => {
      pane.setStretchFactor(stretch[i]);
      createTextWatermark(pane, {
        horzAlign: 'left',
        vertAlign: 'top',
        lines: [{ text: titles[i], color: '#ffffff59', fontSize: 12, fontStyle: '600' }]
      });
    });

    // la cruz del cursor actualiza la leyenda (fuera de la gráfica, en Angular)
    chart.subscribeCrosshairMove((param: MouseEventParams<Time>) => {
      this.store.hoverDay.set(param.time ? timeToIso(param.time) : null);
    });

    this.ready.set(true);
  }

  ngOnDestroy(): void {
    this.chart?.remove();
  }

  // ---------------------------------------------------------------- aplicar datos

  private applyData(): void {
    const s = this.store;
    const days = s.days;
    const vote = s.voteAvg();
    const ranges = s.ranges();

    for (const p of PARTIES) {
      this.avg.get(p.id)!.setData(days.map((time, i) => (vote[p.id][i] === null ? { time } : { time, value: vote[p.id][i]! })));
      this.range.get(p.id)!.setData(
        days.map((time, i) => {
          const r = ranges[p.id][i];
          return r ? { time, open: r.mean, high: r.high, low: r.low, close: r.mean } : { time };
        })
      );
    }

    // ancla de los marcadores: siempre por encima de la línea más alta (y hasta el 29N)
    let lastTop = 0;
    this.eventsAnchor!.setData(
      days.map((time, i) => {
        const values = PARTIES.map((p) => vote[p.id][i]).filter((v): v is number => v !== null);
        if (values.length) lastTop = Math.max(...values);
        return { time, value: lastTop };
      })
    );
    this.markers!.setMarkers(
      EVENTS.map((e) => ({
        time: e.date as Time,
        position: 'aboveBar' as const,
        shape: e.date === ELECTION_DAY ? ('circle' as const) : ('arrowDown' as const),
        color: e.date === ELECTION_DAY ? '#f5c518' : '#c3cfdd',
        text: e.short,
        size: e.date === ELECTION_DAY ? 1.4 : 1
      }))
    );

    const lead = s.leadAvg();
    const daily = s.dailyLeads();
    this.lead!.setData(days.map((time, i) => (lead[i] === null ? { time } : { time, value: lead[i]! })));
    this.leadDaily!.setData(
      days.map((time, i) =>
        daily[i] === null
          ? { time }
          : { time, value: daily[i]!, color: alpha(daily[i]! >= 0 ? PARTIES[0].color : PARTIES[1].color, 0.45) }
      )
    );

    const blocs = s.blocs();
    this.right!.setData(days.map((time, i) => (blocs.right[i] === null ? { time } : { time, value: blocs.right[i]! })));
    this.left!.setData(days.map((time, i) => (blocs.left[i] === null ? { time } : { time, value: blocs.left[i]! })));

    const counts = s.pollsPerDay();
    this.pollCount!.setData(days.map((time, i) => (counts[i] ? { time, value: counts[i] } : { time })));

    // la primera vez que hay datos se encuadra el periodo elegido (antes no hay nada que encuadrar)
    if (!this.framed) {
      this.framed = true;
      untracked(() => this.applyRange(this.store.rangePreset()));
    }
  }

  private framed = false;

  private applyVisibility(): void {
    const visible = this.store.visible();
    const showRanges = this.store.showRanges();
    const show2023 = this.store.show2023();
    for (const p of PARTIES) {
      this.avg.get(p.id)!.applyOptions({ visible: visible[p.id] });
      this.range.get(p.id)!.applyOptions({ visible: visible[p.id] && showRanges });
      this.result2023.get(p.id)!.applyOptions({ lineVisible: show2023, axisLabelVisible: show2023 });
    }
  }

  private applyHighlight(): void {
    const polls = this.store.highlighted();
    const visible = this.store.visible();
    for (const p of PARTIES) {
      const data = polls.filter((x) => x.vote[p.id] !== undefined).map((x) => ({ time: x.date as Time, value: x.vote[p.id]! }));
      const series = this.highlight.get(p.id)!;
      series.setData(data);
      series.applyOptions({ visible: data.length > 0 && visible[p.id] });
    }
  }

  private applyRange(preset: RangePreset): void {
    const ts = this.chart!.timeScale();
    const from: Record<RangePreset, string | null> = {
      all: null,
      call: this.store.callDay,
      month: this.store.monthStart,
      campaign: this.store.campaignStart
    };
    const start = from[preset];
    if (!start) ts.fitContent();
    else ts.setVisibleRange({ from: start as Time, to: ELECTION_DAY as Time });
  }
}
