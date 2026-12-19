import { DailyMetric } from '../../api/models/daily-metric';
import { formatShortDay } from '../../shared/format-short-day';
import { rate } from '../../shared/kpi-metrics';
import { DayRange, daysInRange, parseIsoDateLocal, toIsoDate } from './period';

// Hasta esta cantidad de dias el grafico va por dia; con mas se agrupa por semana
export const MAX_DAILY_EVOLUTION_DAYS = 90;

export type EvolutionGranularity = 'day' | 'week';

export interface EvolutionPoint {
  date: string;
  label: string;
  autoPublish: number;
  escalate: number;
  // Promedio de confianza del dia; null si ningun puntaje ese dia
  avgConfidence: number | null;
  // Solicitudes que no se resolvieron automaticamente
  rest: number;
  total: number;
  // Ultimo dia que cubre un punto semanal; no esta en los puntos de un dia
  weekEnd?: string;
  // Entero de 0 a 100. null si ese dia no tuvo solicitudes: no es 0 %, es un
  // dia sin dato y el grafico deja un hueco.
  percent: number | null;
}

export interface EvolutionPeriod {
  autoPublish: number;
  total: number;
  percent: number | null;
}

export function evolutionGranularity(range: DayRange): EvolutionGranularity {
  return daysInRange(range) > MAX_DAILY_EVOLUTION_DAYS ? 'week' : 'day';
}

// Con un solo dia no hay evolucion que mostrar
export function isSingleDay(range: DayRange): boolean {
  return range.from === range.to;
}

// Cada cuantas etiquetas del eje se muestra una, para que no se pisen: todas
// hasta 7 puntos, una de cada 5 con 30 dias, y crece con la cantidad
export function axisLabelInterval(pointCount: number): number {
  return Math.max(0, Math.ceil(pointCount / 7) - 1);
}

// Un punto por cada dia del rango, tenga o no fila en la respuesta.
export function buildEvolutionPoints(range: DayRange, days: DailyMetric[]): EvolutionPoint[] {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const start = parseIsoDateLocal(range.from);
  const end = parseIsoDateLocal(range.to);
  const points: EvolutionPoint[] = [];

  for (let cursor = start; cursor <= end; cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1)) {
    const date = toIsoDate(cursor);
    const metric = byDate.get(date);
    const autoPublish = metric?.auto_publish_count ?? 0;
    const total = metric?.total_interactions ?? 0;
    points.push({
      date,
      label: formatShortDay(date),
      autoPublish,
      escalate: metric?.escalate_count ?? 0,
      avgConfidence: metric?.avg_confidence_score ?? null,
      rest: Math.max(0, total - autoPublish),
      total,
      percent: percentOf(autoPublish, total),
    });
  }
  return points;
}

// Lunes de la semana de un dia AAAA-MM-DD
function mondayOf(day: string): string {
  const date = parseIsoDateLocal(day);
  const sinceMonday = (date.getDay() + 6) % 7;
  return toIsoDate(new Date(date.getFullYear(), date.getMonth(), date.getDate() - sinceMonday));
}

// Suma los dias de cada semana (de lunes a domingo). El primer y el ultimo
// punto pueden cubrir menos de siete dias si el rango no empieza en lunes ni
// termina en domingo; cada punto lleva como fecha su primer dia y en weekEnd el ultimo.
export function groupByWeek(points: EvolutionPoint[]): EvolutionPoint[] {
  const weeks = new Map<string, EvolutionPoint[]>();
  for (const point of points) {
    const monday = mondayOf(point.date);
    const week = weeks.get(monday);
    if (week) week.push(point);
    else weeks.set(monday, [point]);
  }

  return Array.from(weeks.values()).map((days) => {
    const first = days[0];
    const last = days[days.length - 1];
    const autoPublish = days.reduce((sum, day) => sum + day.autoPublish, 0);
    const total = days.reduce((sum, day) => sum + day.total, 0);
    // Promedio ponderado por solicitudes, solo con los dias que tienen puntaje
    const scored = days.filter((day) => day.avgConfidence !== null && day.total > 0);
    const scoredTotal = scored.reduce((sum, day) => sum + day.total, 0);
    return {
      date: first.date,
      label: first.label,
      autoPublish,
      escalate: days.reduce((sum, day) => sum + day.escalate, 0),
      avgConfidence:
        scoredTotal === 0 ? null : scored.reduce((sum, day) => sum + day.avgConfidence! * day.total, 0) / scoredTotal,
      rest: Math.max(0, total - autoPublish),
      total,
      weekEnd: last.date,
      percent: percentOf(autoPublish, total),
    };
  });
}

// Los puntos del grafico: por dia, o por semana si el rango es largo
export function buildEvolutionSeries(range: DayRange, days: DailyMetric[]): EvolutionPoint[] {
  const points = buildEvolutionPoints(range, days);
  return evolutionGranularity(range) === 'week' ? groupByWeek(points) : points;
}

export function evolutionSubtitle(granularity: EvolutionGranularity): string {
  return granularity === 'week'
    ? 'Solicitudes por semana, de lunes a domingo, y cuántas resolvió el sistema sin intervención'
    : 'Solicitudes por día y cuántas resolvió el sistema sin intervención';
}

function percentOf(count: number, total: number): number | null {
  const value = rate(count, total);
  return value === null ? null : Math.round(value * 100);
}

export function hasEvolutionData(points: EvolutionPoint[]): boolean {
  return points.some((point) => point.total > 0);
}

// Totales del periodo elegido; el porcentaje sale de los totales, no del
// promedio de los porcentajes diarios.
export function evolutionPeriod(points: EvolutionPoint[]): EvolutionPeriod {
  const autoPublish = points.reduce((sum, point) => sum + point.autoPublish, 0);
  const total = points.reduce((sum, point) => sum + point.total, 0);
  return { autoPublish, total, percent: percentOf(autoPublish, total) };
}

export interface EvolutionHeadline {
  // Dato clave, en texto grande
  main: string;
  // Aclaracion en gris, null si no hay solicitudes
  detail: string | null;
}

export function evolutionHeadline(period: EvolutionPeriod): EvolutionHeadline {
  if (period.total === 0 || period.percent === null) {
    return { main: 'Sin solicitudes en este período', detail: null };
  }
  return {
    main: `${period.percent} % resuelto automáticamente`,
    detail: `(${period.autoPublish} de ${period.total} solicitudes en el período)`,
  };
}

export function pointTooltip(point: EvolutionPoint): string {
  const when = point.weekEnd === undefined ? point.label : `Semana del ${point.label} al ${formatShortDay(point.weekEnd)}`;
  if (point.total === 0 || point.percent === null) return `${when}: Sin solicitudes`;
  return `${when}: ${point.autoPublish} de ${point.total} resueltas automáticamente (${point.percent} %)`;
}

// Resumen en texto del grafico, para lectores de pantalla.
export function evolutionSummary(points: EvolutionPoint[], granularity: EvolutionGranularity = 'day'): string {
  if (points.length === 0) return 'Sin datos en el rango.';
  const weekly = granularity === 'week';
  const first = points[0];
  const last = points[points.length - 1];
  const range = `del ${first.label} al ${formatShortDay(last.weekEnd ?? last.date)}`;
  const period = evolutionPeriod(points);
  if (period.total === 0) return `Sin solicitudes ${range}.`;

  const busiest = points.reduce((best, point) => (point.total > best.total ? point : best));
  const gaps = points.filter((point) => point.total === 0).length;
  const unit = weekly ? 'semana' : 'día';

  const parts = [
    `Solicitudes por ${unit} y cuántas resolvió el sistema sin intervención, ${range}.`,
    `En el período se resolvió automáticamente el ${period.percent} %, ${period.autoPublish} de ${period.total} solicitudes.`,
    `${weekly ? 'Semana' : 'Día'} con más solicitudes: ${weekly ? 'la del ' : ''}${busiest.label}, con ${busiest.total}.`,
  ];
  if (gaps > 0) parts.push(gaps === 1 ? `1 ${unit} sin solicitudes.` : `${gaps} ${weekly ? 'semanas' : 'días'} sin solicitudes.`);
  return parts.join(' ');
}
