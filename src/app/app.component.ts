import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TrackerChartComponent } from './chart/tracker-chart.component';
import { formatLegendDay } from './chart/chart-format';
import { RangePreset, TrackerStore } from './tracker.store';
import { MAJORITY } from './data/election';
import { POLLS_RETRIEVED, POLLS_SOURCE_URL } from './data/polls.data';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TrackerChartComponent, DecimalPipe],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
  protected store = inject(TrackerStore);
  protected readonly majority = MAJORITY;
  protected readonly sourceUrl = POLLS_SOURCE_URL;
  protected readonly retrieved = POLLS_RETRIEVED;
  protected readonly formatDay = formatLegendDay;
  protected readonly Math = Math;

  protected readonly ranges: { id: RangePreset; label: string }[] = [
    { id: 'all', label: 'Todo' },
    { id: 'call', label: 'Desde el adelanto' },
    { id: 'month', label: 'Último mes' },
    { id: 'campaign', label: 'Campaña' }
  ];

  /** Valor del slider mientras se arrastra (la media se recalcula al soltar). */
  protected windowDraft = signal(this.store.windowDays());

  protected countdown = computed(() => {
    const d = this.store.daysToElection;
    if (d > 1) return `Faltan ${d} días`;
    if (d === 1) return 'Mañana se vota';
    if (d === 0) return 'Hoy se vota';
    return 'Elecciones celebradas';
  });

  /** Barra de la tabla de sesgos: anchura proporcional a la desviación máxima. */
  protected maxDeviation = computed(() => Math.max(1, ...this.store.houseEffects().map((h) => Math.abs(h.deviation))));

  protected value(e: Event): number {
    return Number((e.target as HTMLInputElement).value);
  }

  protected checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }

  protected setHighlight(e: Event): void {
    const v = (e.target as HTMLSelectElement).value;
    this.store.highlightPollster.set(v || null);
  }
}
