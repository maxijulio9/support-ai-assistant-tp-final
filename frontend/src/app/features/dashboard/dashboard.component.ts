import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/auth/auth.service';
import { DashboardService } from './dashboard.service';
import {
  buildCategoryRows,
  categorySubtitle,
  categoryToggleLabel,
  formatCount,
  isCategoryListFoldable,
  visibleCategoryRows,
} from './category-list';
import {
  DayRange,
  METRICS_TIMEZONE,
  PeriodOption,
  checkCustomRange,
  computePeriodRanges,
  dayRangeLabel,
  parseIsoDateLocal,
  periodRangeLabel,
  previousCalendarDayRange,
} from './period';
import { historyLinkParams, parsePeriodParams, periodDays, serializePeriodParams } from './period-url';
import { AutoPublishEvolutionComponent } from './auto-publish-evolution.component';
import { DecisionsDonutComponent, DonutSegment } from './decisions-donut.component';
import { OTHER_SEGMENT_KEY } from '../../shared/decision-colors';
import { DecisionChipComponent } from '../interactions/decision-chip.component';
import { STATUS_FILTER_OPTIONS } from '../interactions/interaction-status';
import { safeTicketUrl } from '../../shared/safe-ticket-url';
import { formatRelativeTime } from '../../shared/format-relative-time';
import { formatDelta, rate, ppDelta, rawDelta } from '../../shared/kpi-metrics';
import { MetricsSummaryResponse } from '../../api/models/metrics-summary-response';
import { CategoryMetric } from '../../api/models/category-metric';
import { InteractionListItem } from '../../api/models/interaction-list-item';
import { InfoHintComponent } from '../../shared/info-hint/info-hint.component';
import { DASHBOARD_CHART_HELP } from '../../shared/help-texts';

export type DashboardState = 'loading' | 'error' | 'empty' | 'loaded';

// Campo de MetricsSummaryResponse que corresponde a cada decision, en el
// mismo orden que STATUS_FILTER_OPTIONS (interaction-status.ts), para no
// inventar ni el orden ni las etiquetas.
const DECISION_COUNT_FIELD: Record<string, keyof MetricsSummaryResponse> = {
  AUTO_PUBLISH: 'auto_publish_count',
  NEEDS_REVIEW: 'needs_review_count',
  ESCALATE: 'escalate_count',
  REQUEST_INFO: 'request_info_count',
  DISCARDED: 'discarded_count',
  PUBLISH_FAILED: 'publish_failed_count',
};

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [InfoHintComponent, DecimalPipe, RouterLink, ReactiveFormsModule, MatButtonModule, MatDatepickerModule, MatIconModule, DecisionsDonutComponent, AutoPublishEvolutionComponent, DecisionChipComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  readonly help = DASHBOARD_CHART_HELP;
  private readonly authService = inject(AuthService);
  private readonly dashboardService = inject(DashboardService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  // El periodo vive en la URL: al volver del detalle o con atras se restaura; lo invalido cae a 30 dias
  private readonly initialPeriod = parsePeriodParams(this.route.snapshot.queryParamMap);

  readonly periodOptions: { value: PeriodOption; label: string }[] = [
    { value: 'today', label: 'Hoy' },
    { value: '7d', label: '7 días' },
    { value: '30d', label: '30 días' },
  ];
  readonly periodOption = signal<PeriodOption>(this.initialPeriod.option);
  // Rango elegido en el calendario: si hay, es el periodo activo y ningun boton queda marcado
  readonly customRange = signal<DayRange | null>(this.initialPeriod.custom);
  readonly customRangeError = signal<string | null>(null);
  // No se pueden elegir dias futuros
  readonly today = new Date();
  readonly rangeStart = new FormControl<Date | null>(null);
  readonly rangeEnd = new FormControl<Date | null>(null);
  readonly state = signal<DashboardState>('loading');
  readonly pendingReviewLimit = this.dashboardService.pendingReviewLimit;

  readonly summary = signal<MetricsSummaryResponse | null>(null);
  readonly previousSummary = signal<MetricsSummaryResponse | null>(null);
  readonly byCategory = signal<CategoryMetric[]>([]);
  readonly pendingReview = signal<InteractionListItem[]>([]);
  readonly recentActivity = signal<InteractionListItem[]>([]);
  readonly lastUpdatedAt = signal<string | null>(null);

  readonly firstName = computed(() => {
    const fullName = this.authService.profile()?.full_name;
    if (!fullName) return null;
    const first = fullName.trim().split(/\s+/)[0];
    return first || null;
  });

  // Rango real del periodo activo, no el mes en curso
  private readonly periodState = computed(() => ({ option: this.periodOption(), custom: this.customRange() }));
  // Dias del periodo activo: los usan la evolucion, las categorias y la actividad reciente
  readonly periodDays = computed(() => periodDays(this.periodState()));
  readonly historyParams = computed(() => historyLinkParams(this.periodState()));
  readonly periodLabel = computed(() => {
    const custom = this.customRange();
    return custom ? dayRangeLabel(custom) : periodRangeLabel(this.periodOption());
  });

  // --- Banner de revision ---
  readonly pendingReviewCount = computed(() => this.pendingReview().length);
  readonly pendingReviewTruncated = computed(
    () => this.pendingReviewCount() === this.dashboardService.pendingReviewLimit,
  );
  // El listado viene DESC por created_at: la ultima fila es la mas antigua.
  readonly oldestPendingCreatedAt = computed(() => {
    const items = this.pendingReview();
    return items.length > 0 ? items[items.length - 1].created_at : null;
  });

  // --- KPIs ---
  // Total de solicitudes se sigue calculando (lo usan el donut y el footer),
  // pero dejo de ser una tarjeta de KPI propia: ese lugar lo ocupa "En
  // revision ahora" (banner de abajo), igual que en el mock de Inicio. El
  // total y su tendencia quedan para la pantalla de Metricas.
  readonly totalInteractions = computed(() => this.summary()?.total_interactions ?? null);

  readonly autoPublishRate = computed(() => {
    const s = this.summary();
    return s ? rate(s.auto_publish_count, s.total_interactions) : null;
  });
  private readonly previousAutoPublishRate = computed(() => {
    const s = this.previousSummary();
    return s ? rate(s.auto_publish_count, s.total_interactions) : null;
  });
  readonly autoPublishDeltaPp = computed(() => ppDelta(this.autoPublishRate(), this.previousAutoPublishRate()));

  readonly escalateRate = computed(() => {
    const s = this.summary();
    return s ? rate(s.escalate_count, s.total_interactions) : null;
  });
  private readonly previousEscalateRate = computed(() => {
    const s = this.previousSummary();
    return s ? rate(s.escalate_count, s.total_interactions) : null;
  });
  readonly escalateDeltaPp = computed(() => ppDelta(this.escalateRate(), this.previousEscalateRate()));

  readonly avgConfidence = computed(() => this.summary()?.avg_confidence_score ?? null);
  private readonly previousAvgConfidence = computed(() => this.previousSummary()?.avg_confidence_score ?? null);
  readonly avgConfidenceDelta = computed(() => rawDelta(this.avgConfidence(), this.previousAvgConfidence()));

  // Lo que se muestra de cada delta: flecha, valor con coma y tono segun si
  // subir es bueno. Escaladas es la unica donde subir es malo.
  readonly autoPublishDelta = computed(() => formatDelta(this.autoPublishDeltaPp(), 'pp', 1, true));
  readonly escalateDelta = computed(() => formatDelta(this.escalateDeltaPp(), 'pp', 1, false));
  readonly avgConfidenceDeltaView = computed(() => formatDelta(this.avgConfidenceDelta(), 'raw', 2, true));

  // --- Donut de decisiones ---
  readonly donutSegments = computed<DonutSegment[]>(() => {
    const s = this.summary();
    if (!s) return [];

    const segments = STATUS_FILTER_OPTIONS.filter((option) => option.value in DECISION_COUNT_FIELD).map((option) => ({
      label: option.label,
      value: (s[DECISION_COUNT_FIELD[option.value]] as number) ?? 0,
      key: option.value,
    }));

    const known = segments.reduce((sum, segment) => sum + segment.value, 0);
    const other = s.total_interactions - known;
    if (other > 0) {
      segments.push({ label: 'Otras', value: other, key: OTHER_SEGMENT_KEY });
    }
    return segments;
  });

  // --- Solicitudes por categoria ---
  readonly formatCount = formatCount;
  readonly categoryRows = computed(() => buildCategoryRows(this.byCategory()));
  readonly categorySubtitle = computed(() => categorySubtitle(this.categoryRows().length));
  readonly categoriesExpanded = signal(false);
  readonly categoriesFoldable = computed(() => isCategoryListFoldable(this.categoryRows().length));
  readonly visibleCategories = computed(() => visibleCategoryRows(this.categoryRows(), this.categoriesExpanded()));
  readonly categoryToggleText = computed(() => categoryToggleLabel(this.categoryRows().length, this.categoriesExpanded()));

  toggleCategories(): void {
    this.categoriesExpanded.update((expanded) => !expanded);
  }

  readonly leaderCategory = computed(() => this.categoryRows()[0] ?? null);

  readonly safeTicketUrl = safeTicketUrl;
  readonly relativeTime = formatRelativeTime;

  constructor() {
    this.syncRangeControls();
    this.loadAll();

    // Cada cambio de periodo se escribe en la URL sin sumar entradas al historial del navegador
    effect(() => {
      const queryParams = serializePeriodParams(this.periodState());
      void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
    });
  }

  setPeriod(option: PeriodOption): void {
    this.customRangeError.set(null);
    if (this.customRange() === null && this.periodOption() === option) return;
    this.customRange.set(null);
    this.clearRangeControls();
    this.periodOption.set(option);
    this.loadAll();
  }

  // Se dispara al cerrar el calendario (con el rango completo o sin completar):
  // sin los dos extremos no se hace nada, y un rango que no vale se descarta con su motivo
  onCustomRangeClosed(): void {
    const { range, error } = checkCustomRange(this.rangeStart.value, this.rangeEnd.value, this.today);
    this.customRangeError.set(error);
    if (range === null) {
      if (error !== null) this.syncRangeControls();
      return;
    }
    const current = this.customRange();
    if (current?.from === range.from && current?.to === range.to) return;
    this.customRange.set(range);
    this.loadAll();
  }

  private syncRangeControls(): void {
    const range = this.customRange();
    this.rangeStart.setValue(range ? parseIsoDateLocal(range.from) : null, { emitEvent: false });
    this.rangeEnd.setValue(range ? parseIsoDateLocal(range.to) : null, { emitEvent: false });
  }

  private clearRangeControls(): void {
    this.rangeStart.setValue(null, { emitEvent: false });
    this.rangeEnd.setValue(null, { emitEvent: false });
  }

  retry(): void {
    this.loadAll();
  }

  private loadAll(): void {
    this.state.set('loading');
    const custom = this.customRange();
    // Con rango del calendario se piden dias con la zona horaria, igual que Metricas; con los botones, como siempre
    const { current, previous } = custom
      ? { current: custom, previous: previousCalendarDayRange(custom) }
      : computePeriodRanges(this.periodOption());
    const tz = custom ? METRICS_TIMEZONE : undefined;
    const days = this.periodDays();

    this.dashboardService
      .getSummary(current.from, current.to, tz)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => {
          this.summary.set(summary);
          this.lastUpdatedAt.set(new Date().toISOString());
          this.state.set(summary.total_interactions === 0 ? 'empty' : 'loaded');
        },
        error: () => {
          this.summary.set(null);
          this.state.set('error');
        },
      });

    // El periodo anterior es solo para el delta de cada KPI: si falla, el
    // KPI se muestra sin delta, no bloquea el resto de la pantalla.
    this.previousSummary.set(null);
    this.dashboardService
      .getSummary(previous.from, previous.to, tz)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => this.previousSummary.set(summary),
        error: () => this.previousSummary.set(null),
      });

    this.dashboardService
      .getByCategory(days)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (categories) => this.byCategory.set(categories),
        error: () => this.byCategory.set([]),
      });

    this.dashboardService
      .listPendingReview()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => this.pendingReview.set(items),
        error: () => this.pendingReview.set([]),
      });

    this.dashboardService
      .listRecent(days)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => this.recentActivity.set(items),
        error: () => this.recentActivity.set([]),
      });
  }
}
