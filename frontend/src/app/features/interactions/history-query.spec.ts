import {
  SUBJECT_SEARCH_NOTE,
  ServerFilters,
  casesChipText,
  countNoticeText,
  isSubjectSearch,
  issueKeyOf,
  listParams,
  loadMoreText,
  mergeCategories,
  remainingCount,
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

describe('isSubjectSearch', () => {
  it('es busqueda por asunto cuando hay texto que no es una clave', () => {
    expect(isSubjectSearch('vpn')).toBe(true);
    expect(isSubjectSearch('TF-')).toBe(true);
  });

  it('no lo es con el campo vacio ni con una clave', () => {
    expect(isSubjectSearch('')).toBe(false);
    expect(isSubjectSearch('   ')).toBe(false);
    expect(isSubjectSearch('TF-45')).toBe(false);
  });

  it('la nota no usa rayas largas ni el separador prohibido', () => {
    expect(SUBJECT_SEARCH_NOTE).not.toMatch(/[\u2013\u2014\u00b7/]/);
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

describe('carga de la siguiente tanda', () => {
  it('cuenta lo que falta y nunca baja de cero', () => {
    expect(remainingCount(200, 693)).toBe(493);
    expect(remainingCount(200, 200)).toBe(0);
    expect(remainingCount(250, 200)).toBe(0);
  });

  it('el texto dice cuantas faltan y pide a lo sumo una tanda', () => {
    expect(loadMoreText(200, 200, 693)).toBe('Cargar 200 más (faltan 493)');
    expect(loadMoreText(200, 600, 693)).toBe('Cargar 93 más (faltan 93)');
  });

  it('sin interacciones pendientes no hay boton', () => {
    expect(loadMoreText(200, 693, 693)).toBeNull();
    expect(loadMoreText(200, 0, 0)).toBeNull();
  });
});

describe('countNoticeText', () => {
  it('dice de que es cada numero', () => {
    expect(countNoticeText(194, 200, 693)).toBe('Mostrando 194 casos (200 de 693 interacciones cargadas)');
  });

  it('con un solo caso va en singular', () => {
    expect(countNoticeText(1, 3, 10)).toBe('Mostrando 1 caso (3 de 10 interacciones cargadas)');
  });

  it('no avisa si ya esta todo cargado', () => {
    expect(countNoticeText(194, 693, 693)).toBeNull();
    expect(countNoticeText(0, 0, 0)).toBeNull();
  });
});

describe('casesChipText', () => {
  it('sin pendientes cuenta casos', () => {
    expect(casesChipText(194, 693, 693)).toBe('194 casos');
    expect(casesChipText(1, 1, 1)).toBe('1 caso');
  });

  it('con pendientes aclara que son los cargados', () => {
    expect(casesChipText(194, 200, 693)).toBe('194 casos cargados');
    expect(casesChipText(1, 3, 10)).toBe('1 caso cargado');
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
