import { DailyMetric } from '../../api/models/daily-metric';
import { formatShortDay } from '../../shared/format-short-day';
import {
  axisLabelInterval,
  buildEvolutionPoints,
  buildEvolutionSeries,
  evolutionGranularity,
  evolutionHeadline,
  evolutionPeriod,
  evolutionSubtitle,
  evolutionSummary,
  groupByWeek,
  hasEvolutionData,
  isSingleDay,
  pointTooltip,
} from './auto-publish-evolution';

function day(date: string, autoPublish: number, total: number): DailyMetric {
  return {
    date,
    auto_publish_count: autoPublish,
    total_interactions: total,
    avg_confidence_score: null,
    discarded_count: 0,
    escalate_count: 0,
    needs_review_count: 0,
    publish_failed_count: 0,
    request_info_count: 0,
    resolved_count: 0,
    resolved_externally_count: 0,
  };
}

describe('buildEvolutionPoints', () => {
  const range = { from: '2026-11-01', to: '2026-11-04' };

  it('arma un punto por dia del rango con los dos segmentos y el porcentaje entero', () => {
    const points = buildEvolutionPoints(range, [day('2026-11-01', 1, 3), day('2026-11-02', 2, 4)]);
    expect(points.map((point) => point.date)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']);
    expect(points[0]).toMatchObject({ autoPublish: 1, rest: 2, total: 3, percent: 33 });
    expect(points[1]).toMatchObject({ autoPublish: 2, rest: 2, total: 4, percent: 50 });
  });

  it('un dia sin fila o sin solicitudes queda sin dato, no en 0 %', () => {
    const points = buildEvolutionPoints(range, [day('2026-11-02', 0, 0), day('2026-11-04', 0, 5)]);
    expect(points[0].percent).toBeNull();
    expect(points[1].percent).toBeNull();
    expect(points[2]).toMatchObject({ total: 0, rest: 0, percent: null });
    expect(points[3]).toMatchObject({ rest: 5, percent: 0 });
  });

  it('ignora filas fuera del rango', () => {
    const points = buildEvolutionPoints(range, [day('2026-10-31', 1, 1)]);
    expect(hasEvolutionData(points)).toBe(false);
  });

  it('el resto nunca es negativo aunque el contrato venga inconsistente', () => {
    const points = buildEvolutionPoints(range, [day('2026-11-01', 5, 3)]);
    expect(points[0].rest).toBe(0);
  });
});

describe('evolutionPeriod y evolutionHeadline', () => {
  const range = { from: '2026-11-01', to: '2026-11-03' };

  it('el porcentaje sale de los totales y no del promedio de los dias', () => {
    const points = buildEvolutionPoints(range, [day('2026-11-01', 1, 1), day('2026-11-02', 1, 9)]);
    expect(evolutionPeriod(points)).toEqual({ autoPublish: 2, total: 10, percent: 20 });
  });

  it('arma el dato clave y la aclaracion', () => {
    const points = buildEvolutionPoints(range, [day('2026-11-01', 6, 8)]);
    expect(evolutionHeadline(evolutionPeriod(points))).toEqual({
      main: '75 % resuelto automáticamente',
      detail: '(6 de 8 solicitudes en el período)',
    });
  });

  it('sin solicitudes no hay porcentaje ni aclaracion', () => {
    const points = buildEvolutionPoints(range, []);
    expect(evolutionHeadline(evolutionPeriod(points))).toEqual({
      main: 'Sin solicitudes en este período',
      detail: null,
    });
  });
});

describe('pointTooltip', () => {
  const range = { from: '2026-11-01', to: '2026-11-02' };

  it('muestra resueltas, total y porcentaje', () => {
    const [point] = buildEvolutionPoints(range, [day('2026-11-01', 2, 3)]);
    expect(pointTooltip(point)).toBe(`${point.label}: 2 de 3 resueltas automáticamente (67 %)`);
  });

  it('un dia sin solicitudes lo dice', () => {
    const [, point] = buildEvolutionPoints(range, [day('2026-11-01', 2, 3)]);
    expect(pointTooltip(point)).toBe(`${point.label}: Sin solicitudes`);
  });
});

describe('evolutionSummary', () => {
  const range = { from: '2026-11-01', to: '2026-11-05' };

  it('describe periodo, dia con mas solicitudes y dias sin solicitudes', () => {
    const points = buildEvolutionPoints(range, [
      day('2026-11-01', 1, 4),
      day('2026-11-02', 3, 8),
      day('2026-11-04', 2, 4),
    ]);
    const text = evolutionSummary(points);
    expect(text).toContain('se resolvió automáticamente el 38 %, 6 de 16 solicitudes');
    expect(text).toContain(`Día con más solicitudes: ${points[1].label}, con 8.`);
    expect(text).toContain('2 días sin solicitudes.');
  });

  it('sin ninguna solicitud lo dice en vez de inventar valores', () => {
    expect(evolutionSummary(buildEvolutionPoints(range, []))).toMatch(/^Sin solicitudes del /);
  });

  it('lista vacia', () => {
    expect(evolutionSummary([])).toBe('Sin datos en el rango.');
  });
});

describe('evolutionGranularity', () => {
  it('hasta 90 dias es por dia y con mas es por semana', () => {
    expect(evolutionGranularity({ from: '2026-09-21', to: '2026-12-19' })).toBe('day');
    expect(evolutionGranularity({ from: '2026-09-20', to: '2026-12-19' })).toBe('week');
    expect(evolutionGranularity({ from: '2026-12-19', to: '2026-12-19' })).toBe('day');
  });
});

describe('isSingleDay', () => {
  it('es un dia solo cuando desde y hasta coinciden', () => {
    expect(isSingleDay({ from: '2026-12-19', to: '2026-12-19' })).toBe(true);
    expect(isSingleDay({ from: '2026-12-18', to: '2026-12-19' })).toBe(false);
  });
});

describe('axisLabelInterval', () => {
  it('muestra todas las etiquetas con pocos puntos y espacia las demas', () => {
    expect(axisLabelInterval(1)).toBe(0);
    expect(axisLabelInterval(7)).toBe(0);
    expect(axisLabelInterval(30)).toBe(4);
    expect(axisLabelInterval(53)).toBe(7);
  });
});

describe('groupByWeek', () => {
  // 2026-11-02 es lunes
  it('suma los dias de cada semana, que empieza el lunes', () => {
    const range = { from: '2026-11-02', to: '2026-11-15' };
    const points = buildEvolutionPoints(range, [
      day('2026-11-02', 1, 2),
      day('2026-11-08', 2, 3),
      day('2026-11-09', 4, 4),
      day('2026-11-15', 0, 1),
    ]);
    const weeks = groupByWeek(points);

    expect(weeks).toHaveLength(2);
    expect(weeks[0]).toMatchObject({ date: '2026-11-02', weekEnd: '2026-11-08', autoPublish: 3, total: 5, rest: 2, percent: 60 });
    expect(weeks[1]).toMatchObject({ date: '2026-11-09', weekEnd: '2026-11-15', autoPublish: 4, total: 5, rest: 1, percent: 80 });
  });

  it('un rango que no empieza en lunes ni termina en domingo deja semanas parciales', () => {
    const range = { from: '2026-11-04', to: '2026-11-10' };
    const weeks = groupByWeek(buildEvolutionPoints(range, [day('2026-11-04', 1, 1), day('2026-11-10', 1, 2)]));

    expect(weeks.map((week) => [week.date, week.weekEnd, week.total])).toEqual([
      ['2026-11-04', '2026-11-08', 1],
      ['2026-11-09', '2026-11-10', 2],
    ]);
  });

  it('una semana sin solicitudes queda sin dato, no en 0 %', () => {
    const weeks = groupByWeek(buildEvolutionPoints({ from: '2026-11-02', to: '2026-11-08' }, []));

    expect(weeks[0]).toMatchObject({ total: 0, percent: null });
  });

  it('el domingo cuenta en la semana que termina, no en la siguiente', () => {
    const weeks = groupByWeek(buildEvolutionPoints({ from: '2026-11-08', to: '2026-11-09' }, []));

    expect(weeks.map((week) => week.date)).toEqual(['2026-11-08', '2026-11-09']);
  });

  it('el total de las semanas es el de los dias', () => {
    const range = { from: '2026-10-01', to: '2026-12-19' };
    const days = [day('2026-10-05', 1, 3), day('2026-11-20', 2, 4), day('2026-12-19', 5, 5)];
    const points = buildEvolutionPoints(range, days);

    expect(evolutionPeriod(groupByWeek(points))).toEqual(evolutionPeriod(points));
  });

  it('el puntaje de la semana pesa cada dia por sus solicitudes', () => {
    const points = buildEvolutionPoints({ from: '2026-11-02', to: '2026-11-03' }, [
      { ...day('2026-11-02', 0, 1), avg_confidence_score: 0.9 },
      { ...day('2026-11-03', 0, 3), avg_confidence_score: 0.5 },
    ]);

    expect(groupByWeek(points)[0].avgConfidence).toBeCloseTo(0.6);
  });
});

describe('buildEvolutionSeries', () => {
  it('hasta 90 dias devuelve un punto por dia', () => {
    expect(buildEvolutionSeries({ from: '2026-10-01', to: '2026-10-30' }, [])).toHaveLength(30);
  });

  it('con mas de 90 dias agrupa por semana', () => {
    const series = buildEvolutionSeries({ from: '2026-01-05', to: '2026-12-13' }, []);

    expect(series).toHaveLength(49);
    expect(series.every((point) => point.weekEnd !== undefined)).toBe(true);
  });
});

describe('textos por semana', () => {
  it('el subtitulo aclara la agrupacion', () => {
    expect(evolutionSubtitle('day')).toBe('Solicitudes por día y cuántas resolvió el sistema sin intervención');
    expect(evolutionSubtitle('week')).toMatch(/^Solicitudes por semana/);
    expect(`${evolutionSubtitle('day')}${evolutionSubtitle('week')}`).not.toMatch(/[\u2013\u2014\u00b7]/);
  });

  it('el tooltip de una semana muestra de que dias es', () => {
    const [week] = groupByWeek(buildEvolutionPoints({ from: '2026-11-02', to: '2026-11-08' }, [day('2026-11-03', 1, 2)]));

    expect(pointTooltip(week)).toBe(`Semana del ${week.label} al ${formatShortDay('2026-11-08')}: 1 de 2 resueltas automáticamente (50 %)`);
  });

  it('el resumen habla de semanas', () => {
    const weeks = groupByWeek(buildEvolutionPoints({ from: '2026-11-02', to: '2026-11-22' }, [day('2026-11-10', 1, 2)]));
    const text = evolutionSummary(weeks, 'week');

    expect(text).toContain('Solicitudes por semana');
    expect(text).toContain('2 semanas sin solicitudes.');
  });
});
