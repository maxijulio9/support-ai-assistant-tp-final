import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, map, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { NgxEchartsDirective } from 'ngx-echarts';
import type { EChartsCoreOption } from 'echarts/core';
import { resolveThemeColor } from '../../shared/decision-colors';
import { MetricsService } from '../metrics/metrics.service';
import { DayRange, METRICS_TIMEZONE } from './period';
import {
  EvolutionPoint,
  axisLabelInterval,
  buildEvolutionSeries,
  evolutionGranularity,
  evolutionHeadline,
  evolutionPeriod,
  evolutionSubtitle,
  evolutionSummary,
  hasEvolutionData,
  isSingleDay,
  pointTooltip,
} from './auto-publish-evolution';
import { InfoHintComponent } from '../../shared/info-hint/info-hint.component';
import { DASHBOARD_CHART_HELP } from '../../shared/help-texts';

export type EvolutionState = 'loading' | 'error' | 'empty' | 'loaded';

const AXIS_FONT_SIZE = 14;

@Component({
  selector: 'app-auto-publish-evolution',
  standalone: true,
  imports: [InfoHintComponent, MatButtonModule, NgxEchartsDirective],
  templateUrl: './auto-publish-evolution.component.html',
  styleUrl: './auto-publish-evolution.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutoPublishEvolutionComponent {
  readonly help = DASHBOARD_CHART_HELP;
  private readonly metricsService = inject(MetricsService);
  private readonly destroyRef = inject(DestroyRef);

  // Dias del periodo de Inicio: la evolucion no tiene selector propio
  readonly range = input.required<DayRange>();
  readonly state = signal<EvolutionState>('loading');
  readonly points = signal<EvolutionPoint[]>([]);

  readonly singleDay = computed(() => isSingleDay(this.range()));
  // Con mas de 90 dias las barras serian demasiadas: se agrupa por semana
  readonly granularity = computed(() => evolutionGranularity(this.range()));
  readonly subtitle = computed(() => evolutionSubtitle(this.granularity()));
  readonly summary = computed(() => evolutionSummary(this.points(), this.granularity()));
  readonly headline = computed(() => evolutionHeadline(evolutionPeriod(this.points())));

  // El tema esta fijo en claro hoy; este contador deja listo el recalculo de
  // colores para cuando cambie el esquema del sistema (igual que el donut).
  private readonly colorSchemeTick = signal(0);
  private readonly request$ = new Subject<void>();

  readonly options = computed<EChartsCoreOption>(() => {
    this.colorSchemeTick();
    const points = this.points();
    const line = resolveThemeColor('--app-chart-line');
    const neutral = resolveThemeColor('--app-chart-neutral');
    const edge = resolveThemeColor('--app-color-text-secondary');
    const grid = resolveThemeColor('--mat-sys-outline-variant');
    const surface = resolveThemeColor('--mat-sys-surface-container-lowest');

    // Un dia sin solicitudes es un hueco: null, no un 0 dibujado
    const column = (pick: (point: EvolutionPoint) => number) =>
      points.map((point) => (point.total === 0 ? null : pick(point)));

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        textStyle: { fontSize: AXIS_FONT_SIZE },
        formatter: (params: unknown) => {
          const first = Array.isArray(params) ? (params[0] as { dataIndex?: number } | undefined) : undefined;
          const point = first?.dataIndex === undefined ? undefined : points[first.dataIndex];
          return point ? pointTooltip(point) : '';
        },
      },
      grid: { left: 40, right: 8, top: 16, bottom: 32, containLabel: false },
      xAxis: {
        type: 'category',
        data: points.map((point) => point.label),
        axisTick: { show: false },
        axisLabel: { color: edge, fontSize: AXIS_FONT_SIZE, hideOverlap: true, interval: axisLabelInterval(points.length) },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: edge, fontSize: AXIS_FONT_SIZE, formatter: '{value}' },
        splitLine: { lineStyle: { color: grid } },
      },
      series: [
        {
          name: 'Resueltas automáticamente',
          type: 'bar',
          stack: 'total',
          barMaxWidth: 32,
          itemStyle: { color: line },
          data: column((point) => point.autoPublish),
        },
        {
          name: 'Resto',
          type: 'bar',
          stack: 'total',
          barMaxWidth: 32,
          // Borde y trama ademas del gris: no depende solo del color
          itemStyle: {
            color: neutral,
            borderColor: edge,
            borderWidth: 1,
            decal: { symbol: 'rect', color: surface, dashArrayX: [1, 0], dashArrayY: [2, 4], rotation: Math.PI / 4 },
          },
          data: column((point) => point.rest),
        },
      ],
    };
  });

  constructor() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => this.colorSchemeTick.update((tick) => tick + 1);
      media.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => media.removeEventListener('change', onChange));
    }

    // Cada cambio del periodo de Inicio pide la serie de nuevo
    effect(() => {
      this.range();
      this.request$.next();
    });

    this.request$
      .pipe(
        switchMap(() => {
          const range = this.range();
          // Un dia solo no tiene evolucion: no se pide nada
          if (isSingleDay(range)) return EMPTY;
          this.state.set('loading');
          return this.metricsService.getDaily(range.from, range.to, METRICS_TIMEZONE).pipe(
            map((days) => buildEvolutionSeries(range, days)),
            catchError(() => {
              this.points.set([]);
              this.state.set('error');
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((points) => {
        this.points.set(points);
        this.state.set(hasEvolutionData(points) ? 'loaded' : 'empty');
      });
  }

  retry(): void {
    this.request$.next();
  }
}
