import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiConfiguration } from '../../api/api-configuration';
import { getMetricsSummaryApiMetricsSummaryGet } from '../../api/fn/internal-api/get-metrics-summary-api-metrics-summary-get';
import { getMetricsByCategoryApiMetricsByCategoryGet } from '../../api/fn/internal-api/get-metrics-by-category-api-metrics-by-category-get';
import { listInteractionsApiInteractionsGet } from '../../api/fn/internal-api/list-interactions-api-interactions-get';
import { MetricsSummaryResponse } from '../../api/models/metrics-summary-response';
import { CategoryMetric } from '../../api/models/category-metric';
import { InteractionListItem } from '../../api/models/interaction-list-item';
import { DayRange, METRICS_TIMEZONE } from './period';
import { rangeApiParams } from '../interactions/history-range';

// Decision que marca una interaccion pendiente de revision humana.
// Confirmado en el backend: backend/app/modules/response_generator/schemas.py:9
const DECISION_NEEDS_REVIEW = 'NEEDS_REVIEW';

// El contrato no declara un maximo para "limit" (ver justificacion identica
// en review.service.ts y interactions.service.ts). Mismo techo de UX que la
// cola de Revision, para que el banner y el conteo real coincidan.
const PENDING_REVIEW_LIMIT = 200;

const RECENT_ACTIVITY_LIMIT = 6;

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(ApiConfiguration);

  readonly pendingReviewLimit = PENDING_REVIEW_LIMIT;

  // Los botones mandan instantes; un rango de dias (AAAA-MM-DD) va con la zona horaria, como en Metricas
  getSummary(fromDate: string, toDate: string, tz?: string): Observable<MetricsSummaryResponse> {
    return getMetricsSummaryApiMetricsSummaryGet(this.http, this.apiConfig.rootUrl, {
      from_date: fromDate,
      to_date: toDate,
      ...(tz ? { tz } : {}),
    }).pipe(map((response) => response.body));
  }

  getByCategory(range: DayRange): Observable<CategoryMetric[]> {
    return getMetricsByCategoryApiMetricsByCategoryGet(this.http, this.apiConfig.rootUrl, {
      from_date: range.from,
      to_date: range.to,
      tz: METRICS_TIMEZONE,
    }).pipe(
      map((response) => response.body.categories),
    );
  }

  listPendingReview(): Observable<InteractionListItem[]> {
    return listInteractionsApiInteractionsGet(this.http, this.apiConfig.rootUrl, {
      decision: DECISION_NEEDS_REVIEW,
      limit: PENDING_REVIEW_LIMIT,
      offset: 0,
    }).pipe(map((response) => response.body.interactions));
  }

  // Las ultimas del periodo, con los dias argentinos que usa Historial
  listRecent(range: DayRange): Observable<InteractionListItem[]> {
    return listInteractionsApiInteractionsGet(this.http, this.apiConfig.rootUrl, {
      ...rangeApiParams(range),
      limit: RECENT_ACTIVITY_LIMIT,
      offset: 0,
    }).pipe(map((response) => response.body.interactions));
  }
}
