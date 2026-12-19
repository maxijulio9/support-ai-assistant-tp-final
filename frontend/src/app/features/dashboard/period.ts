export type PeriodOption = 'today' | '7d' | '30d';

export interface PeriodRange {
  from: string;
  to: string;
}

export interface PeriodRanges {
  current: PeriodRange;
  previous: PeriodRange;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Periodo anterior: misma duracion que "current", inmediatamente antes, sin
// solapamiento (previous.to === current.from). Compartido por la ventana
// corrediza de Inicio (7 dias/30 dias, mas abajo) y por el selector de rango
// libre de Metricas.
export function previousPeriodOf(current: PeriodRange): PeriodRange {
  const durationMs = new Date(current.to).getTime() - new Date(current.from).getTime();
  return {
    from: new Date(new Date(current.from).getTime() - durationMs).toISOString(),
    to: current.from,
  };
}

// "Hoy" se ancla a la medianoche local: el período actual es lo transcurrido
// del día calendario, y el anterior es el día calendario completo de ayer
// (no "la misma cantidad de horas transcurridas", a proposito distinto del
// caso 7/30 dias). "7 días"/"30 días" son ventana corrediza, reutilizando
// previousPeriodOf.
export function computePeriodRanges(option: PeriodOption, now: Date = new Date()): PeriodRanges {
  if (option === 'today') {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - MS_PER_DAY);

    return {
      current: { from: startOfToday.toISOString(), to: now.toISOString() },
      previous: { from: startOfYesterday.toISOString(), to: startOfToday.toISOString() },
    };
  }

  const days = option === '7d' ? 7 : 30;
  const current = { from: new Date(now.getTime() - days * MS_PER_DAY).toISOString(), to: now.toISOString() };

  return { current, previous: previousPeriodOf(current) };
}

const SHORT_DAY = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const SHORT_DAY_YEAR = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

// Texto corto del periodo activo de Inicio: "6 nov", "31 oct al 6 nov". Se
// cuenta en dias calendario terminando hoy (7 dias son hoy y los 6 anteriores).
// Con un rango que cruza de anio, o que no es del anio en curso, se incluye
// el anio.
export function periodRangeLabel(option: PeriodOption, now: Date = new Date()): string {
  const days = option === 'today' ? 1 : option === '7d' ? 7 : 30;
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1));
  const withYear = start.getFullYear() !== end.getFullYear();

  if (days === 1) return SHORT_DAY.format(end);
  const format = withYear ? SHORT_DAY_YEAR : SHORT_DAY;
  return `${format.format(start)} al ${format.format(end)}`;
}

// --- Rango de dias de Metricas (AAAA-MM-DD + tz, contrato del backend) ---

export interface DayRange {
  from: string;
  to: string;
}

export const METRICS_TIMEZONE = 'America/Argentina/La_Rioja';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Dia calendario local en formato AAAA-MM-DD.
export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Inversa de toIsoDate: parsea los componentes a mano para construir una
// fecha local a medianoche. new Date('AAAA-MM-DD') se interpreta como UTC,
// y en husos detras de UTC (como este) muestra el dia anterior.
export function parseIsoDateLocal(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

// Formato AAAA-MM-DD y fecha calendario real (rechaza por ejemplo "30 de
// febrero", que Date "arreglaria" corriendolo a marzo).
export function isValidIsoDate(value: string): boolean {
  return ISO_DATE_PATTERN.test(value) && toIsoDate(parseIsoDateLocal(value)) === value;
}

// Resuelve un rango de dias a partir de dos valores de query param: solo se
// usan si AMBOS estan presentes, con formato AAAA-MM-DD y son fechas
// calendario validas (por ejemplo, una URL vieja con instantes ISO no pasa
// la validacion). Si falta cualquiera de los dos o no son validos, se cae
// al fallback completo.
export function resolveDateRange(from: string | null, to: string | null, fallback: DayRange): DayRange {
  if (from && to && isValidIsoDate(from) && isValidIsoDate(to)) {
    return { from, to };
  }
  return fallback;
}

// Rango por defecto de Metricas: los ultimos 30 dias calendario incluyendo
// hoy (from = hoy menos 29 dias, to = hoy). Distinto de
// computePeriodRanges('30d'), que es una ventana corrediza con la hora
// incluida y sigue siendo la que usa Inicio.
export function defaultMetricsDayRange(now: Date = new Date()): DayRange {
  const to = toIsoDate(now);
  const from = toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
  return { from, to };
}

// Cantidad de dias que cubre el rango, contados inclusive (from y to
// cuentan los dos). from === to cuenta como 1.
export function daysInRange(range: DayRange): number {
  const from = parseIsoDateLocal(range.from);
  const to = parseIsoDateLocal(range.to);
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY) + 1;
}

// Periodo anterior en dias: misma cantidad de dias que "current", termina
// el dia antes del primer dia de "current". Version en dias de
// previousPeriodOf, para Metricas.
export function previousCalendarDayRange(current: DayRange): DayRange {
  const dayCount = daysInRange(current);
  const currentFrom = parseIsoDateLocal(current.from);

  const to = new Date(currentFrom.getFullYear(), currentFrom.getMonth(), currentFrom.getDate() - 1);
  const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - (dayCount - 1));

  return { from: toIsoDate(from), to: toIsoDate(to) };
}

// --- Rango personalizado de Inicio ---

export const MAX_CUSTOM_RANGE_DAYS = 365;
export const CUSTOM_RANGE_TOO_LONG = `El rango puede ser de hasta ${MAX_CUSTOM_RANGE_DAYS} días`;
export const CUSTOM_RANGE_FUTURE = 'No se pueden elegir fechas futuras';

// Dias calendario del periodo de los botones, terminando hoy (7 dias son hoy
// y los 6 anteriores): los mismos que muestra periodRangeLabel. Es el rango
// que se pide a las categorias, que se piden por dia y no por instante.
export function presetDayRange(option: PeriodOption, now: Date = new Date()): DayRange {
  const days = option === 'today' ? 1 : option === '7d' ? 7 : 30;
  return {
    from: toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))),
    to: toIsoDate(now),
  };
}

// Resultado de validar lo que eligio la persona en el calendario. Sin los
// dos extremos todavia no hay nada que validar (error null); un rango que no
// vale trae el motivo para mostrarlo.
export type CustomRangeCheck = { range: DayRange; error: null } | { range: null; error: string | null };

export function checkCustomRange(start: Date | null, end: Date | null, now: Date = new Date()): CustomRangeCheck {
  if (!start || !end) return { range: null, error: null };
  return checkDayRange({ from: toIsoDate(start), to: toIsoDate(end) }, now);
}

// Lo mismo para un rango ya en dias, como el que viene de la URL
export function checkDayRange(range: DayRange, now: Date = new Date()): CustomRangeCheck {
  if (!isValidIsoDate(range.from) || !isValidIsoDate(range.to) || range.from > range.to) {
    return { range: null, error: null };
  }
  if (range.to > toIsoDate(now)) return { range: null, error: CUSTOM_RANGE_FUTURE };
  if (daysInRange(range) > MAX_CUSTOM_RANGE_DAYS) return { range: null, error: CUSTOM_RANGE_TOO_LONG };
  return { range, error: null };
}

// "1 nov al 19 dic", o solo "6 nov" si es un dia. Con un rango que cruza de
// anio, o que no termina en el anio en curso, se incluye el anio.
export function dayRangeLabel(range: DayRange, now: Date = new Date()): string {
  const start = parseIsoDateLocal(range.from);
  const end = parseIsoDateLocal(range.to);
  if (range.from === range.to) {
    return (end.getFullYear() === now.getFullYear() ? SHORT_DAY : SHORT_DAY_YEAR).format(end);
  }
  const withYear = start.getFullYear() !== end.getFullYear() || end.getFullYear() !== now.getFullYear();
  const format = withYear ? SHORT_DAY_YEAR : SHORT_DAY;
  return `${format.format(start)} al ${format.format(end)}`;
}
