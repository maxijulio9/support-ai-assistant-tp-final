import { HISTORY_PARAMS } from '../interactions/history-url-state';
import { DayRange, PeriodOption, checkDayRange, presetDayRange } from './period';

// Periodo de Inicio que vive en la URL: ?periodo=hoy|7d|30d para los botones,
// o ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD para un rango elegido en el calendario.
// Lectura y escritura son funciones puras: lo invalido cae a 30 dias sin error.
export interface DashboardPeriodState {
  option: PeriodOption;
  // Rango del calendario; si hay, ningun boton esta marcado
  custom: DayRange | null;
}

export const DEFAULT_PERIOD_OPTION: PeriodOption = '30d';

export const PERIOD_PARAMS = { period: 'periodo', from: 'desde', to: 'hasta' } as const;

const PERIOD_URL_VALUES: Record<PeriodOption, string> = { today: 'hoy', '7d': '7d', '30d': '30d' };

interface ParamSource {
  get(name: string): string | null;
}

function optionFromUrl(value: string | null): PeriodOption | null {
  const entry = Object.entries(PERIOD_URL_VALUES).find(([, urlValue]) => urlValue === value);
  return entry ? (entry[0] as PeriodOption) : null;
}

// Si hay desde o hasta se espera un rango completo y valido (dias reales, sin
// futuro, hasta 365 dias, desde no mayor que hasta); si no lo es, se ignora
// todo y se usan 30 dias, sin mirar periodo.
export function parsePeriodParams(params: ParamSource, now: Date = new Date()): DashboardPeriodState {
  const from = params.get(PERIOD_PARAMS.from);
  const to = params.get(PERIOD_PARAMS.to);

  if (from !== null || to !== null) {
    const { range } = checkDayRange({ from: from ?? '', to: to ?? '' }, now);
    return range ? { option: DEFAULT_PERIOD_OPTION, custom: range } : { option: DEFAULT_PERIOD_OPTION, custom: null };
  }
  return { option: optionFromUrl(params.get(PERIOD_PARAMS.period)) ?? DEFAULT_PERIOD_OPTION, custom: null };
}

// null en un parametro significa "sin parametro": el router lo saca de la URL
export function serializePeriodParams(state: DashboardPeriodState): Record<string, string | null> {
  if (state.custom) {
    return { [PERIOD_PARAMS.period]: null, [PERIOD_PARAMS.from]: state.custom.from, [PERIOD_PARAMS.to]: state.custom.to };
  }
  return { [PERIOD_PARAMS.period]: PERIOD_URL_VALUES[state.option], [PERIOD_PARAMS.from]: null, [PERIOD_PARAMS.to]: null };
}

// Dias del periodo: el rango del calendario, o los dias de los botones terminando hoy
export function periodDays(state: DashboardPeriodState, now: Date = new Date()): DayRange {
  return state.custom ?? presetDayRange(state.option, now);
}

// Parametros con los que el Historial abre el mismo periodo, en el formato que el lee de su URL
export function historyLinkParams(state: DashboardPeriodState, now: Date = new Date()): Record<string, string> {
  const days = periodDays(state, now);
  return { [HISTORY_PARAMS.rangeFrom]: days.from, [HISTORY_PARAMS.rangeTo]: days.to };
}
