import {
  ServerFilters,
  casesCountText,
  issueKeyOf,
  listParams,
  mergeCategories,
  sameServerFilters,
} from './history-query';
import { InteractionListItem } from '../../api/models/interaction-list-item';

const NONE: ServerFilters = { range: null, status: null, category: null, issueKey: null };

describe('issueKeyOf', () => {
  it('reconoce una clave sin distinguir mayusculas y la normaliza', () => {
    expect(issueKeyOf('TF-45')).toBe('TF-45');
    expect(issueKeyOf('  tf-45 ')).toBe('TF-45');
    expect(issueKeyOf('Soporte-7')).toBe('SOPORTE-7');
  });

  it('no toma como clave un texto que no tiene esa forma', () => {
    expect(issueKeyOf('')).toBeNull();
    expect(issueKeyOf('TF-')).toBeNull();
    expect(issueKeyOf('45')).toBeNull();
    expect(issueKeyOf('TF-45 vpn')).toBeNull();
    expect(issueKeyOf('no puedo entrar')).toBeNull();
  });
});

describe('listParams', () => {
  it('sin filtros solo manda limite y desplazamiento', () => {
    expect(listParams(NONE, 200, 0)).toEqual({ limit: 200, offset: 0 });
  });

  it('manda estado, categoria y ticket con los nombres del contrato', () => {
    const params = listParams({ ...NONE, status: 'PUBLISH_FAILED', category: 'Red', issueKey: 'TF-45' }, 200, 400);

    expect(params).toEqual({ decision: 'PUBLISH_FAILED', category: 'Red', issue_key: 'TF-45', limit: 200, offset: 400 });
  });

  it('con rango manda los instantes de los dias argentinos', () => {
    const params = listParams({ ...NONE, range: { from: '2026-11-01', to: '2026-11-05' } }, 200, 0);

    expect(params.from_date).toBe('2026-11-01T00:00:00-03:00');
    expect(params.to_date).toBe('2026-11-05T23:59:59.999999-03:00');
  });
});

describe('sameServerFilters', () => {
  it('compara por valor, incluido el rango', () => {
    const a: ServerFilters = { ...NONE, status: 'ESCALATE', range: { from: '2026-11-01', to: '2026-11-05' } };

    expect(sameServerFilters(a, { ...a, range: { from: '2026-11-01', to: '2026-11-05' } })).toBe(true);
    expect(sameServerFilters(a, { ...a, range: null })).toBe(false);
    expect(sameServerFilters(a, { ...a, status: null })).toBe(false);
    expect(sameServerFilters(NONE, { ...NONE, issueKey: 'TF-1' })).toBe(false);
  });
});

describe('casesCountText', () => {
  it('con todo cargado cuenta los casos', () => {
    expect(casesCountText(194, false)).toBe('194 casos');
    expect(casesCountText(1, false)).toBe('1 caso');
    expect(casesCountText(0, false)).toBe('0 casos');
  });

  it('con interacciones sin cargar dice que son mas de los cargados', () => {
    expect(casesCountText(194, true)).toBe('más de 194 casos');
    expect(casesCountText(1, true)).toBe('más de 1 caso');
  });
});

describe('mergeCategories', () => {
  const item = (category: string | null): InteractionListItem => ({ category }) as InteractionListItem;

  it('acumula lo conocido con lo nuevo, sin repetir y ordenado', () => {
    expect(mergeCategories(['Red'], [item('Acceso'), item('Red'), item(null)], null)).toEqual(['Acceso', 'Red']);
  });

  it('incluye la elegida aunque no este entre lo cargado', () => {
    expect(mergeCategories([], [item('Red')], 'Hardware')).toEqual(['Hardware', 'Red']);
  });
});
