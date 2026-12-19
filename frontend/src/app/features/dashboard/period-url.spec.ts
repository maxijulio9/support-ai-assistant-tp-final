import { parseHistoryParams } from '../interactions/history-url-state';
import {
  DEFAULT_PERIOD_OPTION,
  DashboardPeriodState,
  historyLinkParams,
  parsePeriodParams,
  periodDays,
  serializePeriodParams,
} from './period-url';

const NOW = new Date(2026, 11, 19, 12, 0);
const params = (values: Partial<Record<string, string>>) => ({ get: (name: string) => values[name] ?? null });

describe('parsePeriodParams', () => {
  it('sin parametros usa 30 dias', () => {
    expect(parsePeriodParams(params({}), NOW)).toEqual({ option: '30d', custom: null });
    expect(DEFAULT_PERIOD_OPTION).toBe('30d');
  });

  it.each([
    ['hoy', 'today'],
    ['7d', '7d'],
    ['30d', '30d'],
  ])('periodo=%s es %s', (value, option) => {
    expect(parsePeriodParams(params({ periodo: value }), NOW)).toEqual({ option, custom: null });
  });

  it('un periodo desconocido cae a 30 dias', () => {
    expect(parsePeriodParams(params({ periodo: '90d' }), NOW).option).toBe('30d');
    expect(parsePeriodParams(params({ periodo: 'today' }), NOW).option).toBe('30d');
  });

  it('desde y hasta validos son el rango del calendario', () => {
    expect(parsePeriodParams(params({ desde: '2026-11-01', hasta: '2026-12-19' }), NOW)).toEqual({
      option: '30d',
      custom: { from: '2026-11-01', to: '2026-12-19' },
    });
  });

  it('un rango invalido se ignora entero y cae a 30 dias, aunque venga periodo', () => {
    const invalid = [
      { desde: '2026-11-01' },
      { hasta: '2026-11-01' },
      { desde: 'ayer', hasta: '2026-11-01' },
      { desde: '2026-02-30', hasta: '2026-03-01' },
      { desde: '2026-12-10', hasta: '2026-12-01' },
      { desde: '2026-12-01', hasta: '2026-12-20' },
      { desde: '2025-12-19', hasta: '2026-12-19' },
    ];
    for (const values of invalid) {
      expect(parsePeriodParams(params({ ...values, periodo: 'hoy' }), NOW)).toEqual({ option: '30d', custom: null });
    }
  });

  it('acepta 365 dias justos', () => {
    expect(parsePeriodParams(params({ desde: '2025-12-20', hasta: '2026-12-19' }), NOW).custom).not.toBeNull();
  });
});

describe('serializePeriodParams', () => {
  it('un boton se escribe en periodo y saca desde y hasta', () => {
    expect(serializePeriodParams({ option: 'today', custom: null })).toEqual({ periodo: 'hoy', desde: null, hasta: null });
    expect(serializePeriodParams({ option: '30d', custom: null })).toEqual({ periodo: '30d', desde: null, hasta: null });
  });

  it('un rango se escribe en desde y hasta y saca periodo', () => {
    expect(serializePeriodParams({ option: '30d', custom: { from: '2026-11-01', to: '2026-12-19' } })).toEqual({
      periodo: null,
      desde: '2026-11-01',
      hasta: '2026-12-19',
    });
  });

  it('lo que se escribe se vuelve a leer igual', () => {
    const states: DashboardPeriodState[] = [
      { option: 'today', custom: null },
      { option: '7d', custom: null },
      { option: '30d', custom: null },
      { option: '30d', custom: { from: '2026-11-01', to: '2026-12-19' } },
    ];
    for (const state of states) {
      const written = serializePeriodParams(state);
      expect(parsePeriodParams({ get: (name) => written[name] ?? null }, NOW)).toEqual(state);
    }
  });
});

describe('periodDays', () => {
  it('traduce los botones a dias terminando hoy', () => {
    expect(periodDays({ option: 'today', custom: null }, NOW)).toEqual({ from: '2026-12-19', to: '2026-12-19' });
    expect(periodDays({ option: '7d', custom: null }, NOW)).toEqual({ from: '2026-12-13', to: '2026-12-19' });
    expect(periodDays({ option: '30d', custom: null }, NOW)).toEqual({ from: '2026-11-20', to: '2026-12-19' });
  });

  it('un rango del calendario va tal cual', () => {
    expect(periodDays({ option: '30d', custom: { from: '2026-11-01', to: '2026-11-05' } }, NOW)).toEqual({
      from: '2026-11-01',
      to: '2026-11-05',
    });
  });
});

describe('historyLinkParams', () => {
  it('arma desde y hasta del periodo, tambien para los botones', () => {
    expect(historyLinkParams({ option: '7d', custom: null }, NOW)).toEqual({ desde: '2026-12-13', hasta: '2026-12-19' });
    expect(historyLinkParams({ option: '30d', custom: { from: '2026-11-01', to: '2026-11-05' } }, NOW)).toEqual({
      desde: '2026-11-01',
      hasta: '2026-11-05',
    });
  });

  it('el Historial lee el mismo rango que se le manda', () => {
    const link = historyLinkParams({ option: '7d', custom: null }, NOW);
    const view = parseHistoryParams({ get: (name) => link[name] ?? null }, [], NOW);

    expect(view.range).toEqual({ from: '2026-12-13', to: '2026-12-19' });
  });
});
