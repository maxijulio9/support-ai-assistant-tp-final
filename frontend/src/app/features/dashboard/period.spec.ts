import {
  CUSTOM_RANGE_FUTURE,
  CUSTOM_RANGE_TOO_LONG,
  checkCustomRange,
  computePeriodRanges,
  dayRangeLabel,
  presetDayRange,
  daysInRange,
  parseIsoDateLocal,
  periodRangeLabel,
  previousCalendarDayRange,
  previousPeriodOf,
  resolveDateRange,
  toIsoDate,
} from './period';

describe('resolveDateRange', () => {
  const fallback = { from: '2026-09-13', to: '2026-10-13' };

  it('from y to ambos presentes y validos: devuelve esos dos', () => {
    const result = resolveDateRange('2026-09-01', '2026-09-30', fallback);
    expect(result).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });

  it('solo from presente (sin to): devuelve el fallback completo, no mezcla', () => {
    const result = resolveDateRange('2026-09-01', null, fallback);
    expect(result).toEqual(fallback);
  });

  it('solo to presente (sin from): devuelve el fallback completo, no mezcla', () => {
    const result = resolveDateRange(null, '2026-09-30', fallback);
    expect(result).toEqual(fallback);
  });

  it('ninguno presente: devuelve el fallback completo', () => {
    const result = resolveDateRange(null, null, fallback);
    expect(result).toEqual(fallback);
  });

  it('formato invalido (instante ISO de una URL vieja): devuelve el fallback', () => {
    const result = resolveDateRange('2026-09-01T00:00:00.000Z', '2026-09-30T00:00:00.000Z', fallback);
    expect(result).toEqual(fallback);
  });

  it('fecha calendario invalida (30 de febrero): devuelve el fallback', () => {
    const result = resolveDateRange('2026-02-30', '2026-03-01', fallback);
    expect(result).toEqual(fallback);
  });
});

describe('previousPeriodOf', () => {
  it('devuelve un rango de la misma duracion, contiguo e inmediatamente anterior', () => {
    const current = { from: '2026-09-10T00:00:00.000Z', to: '2026-09-17T00:00:00.000Z' };
    const previous = previousPeriodOf(current);

    expect(previous.to).toBe(current.from);
    const currentDuration = new Date(current.to).getTime() - new Date(current.from).getTime();
    const previousDuration = new Date(previous.to).getTime() - new Date(previous.from).getTime();
    expect(previousDuration).toBe(currentDuration);
  });

  it('funciona con un rango libre que no es multiplo de dias exactos', () => {
    const current = { from: '2026-09-10T08:15:00.000Z', to: '2026-09-15T20:45:00.000Z' };
    const previous = previousPeriodOf(current);

    expect(previous.to).toBe(current.from);
    const currentDuration = new Date(current.to).getTime() - new Date(current.from).getTime();
    expect(new Date(previous.from).getTime()).toBe(new Date(current.from).getTime() - currentDuration);
  });
});

describe('computePeriodRanges', () => {
  it('hoy: actual es desde medianoche local hasta ahora, anterior es el dia calendario completo de ayer', () => {
    const now = new Date(2026, 8, 15, 14, 30, 0); // 15 sep 2026, 14:30 local
    const { current, previous } = computePeriodRanges('today', now);

    const expectedTodayMidnight = new Date(2026, 8, 15, 0, 0, 0).toISOString();
    const expectedYesterdayMidnight = new Date(2026, 8, 14, 0, 0, 0).toISOString();

    expect(current.from).toBe(expectedTodayMidnight);
    expect(current.to).toBe(now.toISOString());
    expect(previous.from).toBe(expectedYesterdayMidnight);
    expect(previous.to).toBe(expectedTodayMidnight);
  });

  it('hoy: el limite exacto de medianoche (00:00:00.000) ya cuenta como "hoy", no como ayer', () => {
    const midnight = new Date(2026, 8, 15, 0, 0, 0, 0);
    const { current, previous } = computePeriodRanges('today', midnight);

    expect(current.from).toBe(midnight.toISOString());
    expect(current.to).toBe(midnight.toISOString());
    expect(previous.to).toBe(midnight.toISOString());
    expect(previous.from).toBe(new Date(2026, 8, 14, 0, 0, 0, 0).toISOString());
  });

  it('hoy: 1ms antes de medianoche todavia pertenece al "anterior" (ayer)', () => {
    const justBeforeMidnight = new Date(2026, 8, 15, 0, 0, 0, 0).getTime() - 1;
    const { current } = computePeriodRanges('today', new Date(justBeforeMidnight));

    // El "current.from" para esa invocacion es la medianoche del 14, no del 15:
    // confirma que la funcion ancla "hoy" al dia calendario de la fecha dada,
    // no a un corte fijo de 24hs hacia atras.
    expect(current.from).toBe(new Date(2026, 8, 14, 0, 0, 0, 0).toISOString());
  });

  it('7 dias: ventana corrediza, el anterior es contiguo y de igual duracion', () => {
    const now = new Date(2026, 8, 15, 10, 0, 0);
    const { current, previous } = computePeriodRanges('7d', now);

    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    expect(new Date(current.from).getTime()).toBe(now.getTime() - sevenDaysMs);
    expect(current.to).toBe(now.toISOString());
    expect(previous.to).toBe(current.from);
    expect(new Date(previous.from).getTime()).toBe(new Date(current.from).getTime() - sevenDaysMs);
  });

  it('30 dias: ventana corrediza, el anterior es contiguo y de igual duracion', () => {
    const now = new Date(2026, 8, 15, 10, 0, 0);
    const { current, previous } = computePeriodRanges('30d', now);

    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    expect(new Date(current.from).getTime()).toBe(now.getTime() - thirtyDaysMs);
    expect(previous.to).toBe(current.from);
    expect(new Date(previous.from).getTime()).toBe(new Date(current.from).getTime() - thirtyDaysMs);
  });

  it('7d y 30d no usan la logica de medianoche de "hoy"', () => {
    const now = new Date(2026, 8, 15, 23, 59, 0);
    const { current: current7d } = computePeriodRanges('7d', now);
    const { current: current30d } = computePeriodRanges('30d', now);
    // si usaran medianoche, current.to seria distinto de "now" exacto
    expect(current7d.to).toBe(now.toISOString());
    expect(current30d.to).toBe(now.toISOString());
  });
});

describe('toIsoDate', () => {
  it('formatea año, mes y dia con ceros a la izquierda', () => {
    expect(toIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('ignora la hora del Date recibido', () => {
    expect(toIsoDate(new Date(2026, 8, 14, 23, 59, 59))).toBe('2026-09-14');
  });
});

describe('parseIsoDateLocal', () => {
  it('parsea AAAA-MM-DD como fecha local, a medianoche', () => {
    const date = parseIsoDateLocal('2026-09-14');
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(8);
    expect(date.getDate()).toBe(14);
    expect(date.getHours()).toBe(0);
  });

  it('es la inversa exacta de toIsoDate', () => {
    const day = '2026-12-31';
    expect(toIsoDate(parseIsoDateLocal(day))).toBe(day);
  });
});

describe('previousCalendarDayRange', () => {
  it('misma cantidad de dias que current, termina el dia antes del primero de current', () => {
    const current = { from: '2026-09-14', to: '2026-10-13' };
    const previous = previousCalendarDayRange(current);

    expect(previous.to).toBe('2026-09-13');
    expect(previous.from).toBe('2026-08-15');
  });

  it('un solo dia', () => {
    const current = { from: '2026-09-20', to: '2026-09-20' };
    const previous = previousCalendarDayRange(current);

    expect(previous).toEqual({ from: '2026-09-19', to: '2026-09-19' });
  });

  it('cruza el limite de un mes', () => {
    const current = { from: '2026-10-01', to: '2026-10-05' };
    const previous = previousCalendarDayRange(current);

    expect(previous.to).toBe('2026-09-30');
    expect(previous.from).toBe('2026-09-26');
  });

  it('cruza el limite de un año', () => {
    const current = { from: '2027-01-01', to: '2027-01-10' };
    const previous = previousCalendarDayRange(current);

    expect(previous.to).toBe('2026-12-31');
    expect(previous.from).toBe('2026-12-22');
  });
});

describe('daysInRange', () => {
  it('un solo dia (from === to) cuenta como 1', () => {
    expect(daysInRange({ from: '2026-05-10', to: '2026-05-10' })).toBe(1);
  });

  it('366 dias exactos: un año bisiesto completo, de 1/1 a 31/12', () => {
    expect(daysInRange({ from: '2024-01-01', to: '2024-12-31' })).toBe(366);
  });

  it('367 dias: un dia mas que el limite del contrato de /api/metrics/daily', () => {
    expect(daysInRange({ from: '2024-01-01', to: '2025-01-01' })).toBe(367);
  });

  it('cruza un 29 de febrero: la cuenta no asume años de 365 dias', () => {
    expect(daysInRange({ from: '2023-03-01', to: '2024-03-01' })).toBe(367);
  });
});

describe('periodRangeLabel', () => {
  const today = new Date(2026, 10, 6, 15, 30);

  it('hoy: solo el dia', () => {
    expect(periodRangeLabel('today', today)).toBe('6 nov');
  });

  it('7 dias: hoy y los 6 anteriores', () => {
    expect(periodRangeLabel('7d', today)).toBe('31 oct al 6 nov');
  });

  it('30 dias: hoy y los 29 anteriores', () => {
    expect(periodRangeLabel('30d', today)).toBe('8 oct al 6 nov');
  });

  it('si cruza de anio, incluye el anio en los dos extremos', () => {
    expect(periodRangeLabel('7d', new Date(2026, 0, 3))).toBe('28 dic 2025 al 3 ene 2026');
  });

  it('no depende de la hora del dia', () => {
    expect(periodRangeLabel('7d', new Date(2026, 10, 6, 0, 1))).toBe(periodRangeLabel('7d', new Date(2026, 10, 6, 23, 59)));
  });
});

describe('presetDayRange', () => {
  const now = new Date(2026, 11, 19, 15, 30);

  it('hoy es solo el dia de hoy', () => {
    expect(presetDayRange('today', now)).toEqual({ from: '2026-12-19', to: '2026-12-19' });
  });

  it('7 y 30 dias terminan hoy y cuentan hoy', () => {
    expect(presetDayRange('7d', now)).toEqual({ from: '2026-12-13', to: '2026-12-19' });
    expect(presetDayRange('30d', now)).toEqual({ from: '2026-11-20', to: '2026-12-19' });
  });

  it('coincide con los dias del texto del periodo', () => {
    expect(daysInRange(presetDayRange('7d', now))).toBe(7);
    expect(daysInRange(presetDayRange('30d', now))).toBe(30);
  });
});

describe('checkCustomRange', () => {
  const now = new Date(2026, 11, 19, 15, 30);
  const day = (year: number, month: number, date: number) => new Date(year, month - 1, date);

  it('un rango valido devuelve los dias', () => {
    expect(checkCustomRange(day(2026, 11, 1), day(2026, 12, 19), now)).toEqual({
      range: { from: '2026-11-01', to: '2026-12-19' },
      error: null,
    });
  });

  it('sin los dos extremos no hay rango ni error', () => {
    expect(checkCustomRange(day(2026, 11, 1), null, now)).toEqual({ range: null, error: null });
    expect(checkCustomRange(null, null, now)).toEqual({ range: null, error: null });
  });

  it('un solo dia vale', () => {
    expect(checkCustomRange(day(2026, 12, 19), day(2026, 12, 19), now).range).toEqual({ from: '2026-12-19', to: '2026-12-19' });
  });

  it('no acepta fechas futuras', () => {
    expect(checkCustomRange(day(2026, 12, 1), day(2026, 12, 20), now)).toEqual({ range: null, error: CUSTOM_RANGE_FUTURE });
  });

  it('acepta 365 dias y rechaza 366', () => {
    expect(checkCustomRange(day(2025, 12, 20), day(2026, 12, 19), now).range).not.toBeNull();
    expect(checkCustomRange(day(2025, 12, 19), day(2026, 12, 19), now)).toEqual({ range: null, error: CUSTOM_RANGE_TOO_LONG });
  });

  it('desde posterior a hasta o una fecha invalida se ignoran sin error', () => {
    expect(checkCustomRange(day(2026, 12, 10), day(2026, 12, 1), now)).toEqual({ range: null, error: null });
    expect(checkCustomRange(new Date(Number.NaN), day(2026, 12, 1), now)).toEqual({ range: null, error: null });
  });

  it('los mensajes no usan rayas largas ni el separador prohibido', () => {
    expect(`${CUSTOM_RANGE_FUTURE}${CUSTOM_RANGE_TOO_LONG}`).not.toMatch(/[\u2013\u2014\u00b7]/);
  });
});

describe('dayRangeLabel', () => {
  const now = new Date(2026, 11, 19, 15, 30);

  it('un rango del anio en curso va sin anio', () => {
    expect(dayRangeLabel({ from: '2026-11-01', to: '2026-12-19' }, now)).toMatch(/^1 nov\.? al 19 dic\.?$/);
  });

  it('un solo dia muestra solo ese dia', () => {
    expect(dayRangeLabel({ from: '2026-11-06', to: '2026-11-06' }, now)).toMatch(/^6 nov\.?$/);
  });

  it('si cruza de anio o no es del anio en curso incluye el anio', () => {
    expect(dayRangeLabel({ from: '2025-12-20', to: '2026-12-19' }, now)).toContain('2025');
    expect(dayRangeLabel({ from: '2025-03-01', to: '2025-04-01' }, now)).toContain('2025');
  });
});
