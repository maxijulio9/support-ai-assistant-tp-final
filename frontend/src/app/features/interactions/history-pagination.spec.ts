import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS, needsMoreBatch, paginateCases, parsePageSize, rangeLabelText } from './history-pagination';

const rows = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

describe('parsePageSize', () => {
  it('las opciones son 10, 20 y 50, con 20 por defecto', () => {
    expect(PAGE_SIZE_OPTIONS).toEqual([10, 20, 50]);
    expect(DEFAULT_PAGE_SIZE).toBe(20);
  });

  it.each(['10', '20', '50', 10, 20, 50])('acepta %j', (value) => {
    expect(parsePageSize(value)).toBe(Number(value));
  });

  it.each([null, undefined, '', 'abc', '15', '0', '-10', '1e1', '20.5', '100', 7, Number.NaN])('%j se ignora y usa 20', (value) => {
    expect(parsePageSize(value)).toBe(20);
  });
});

describe('paginateCases', () => {
  it('la primera pagina trae las primeras filas segun el tamano', () => {
    const page = paginateCases(rows(67), 1, 20);

    expect(page.items).toEqual(rows(20));
    expect(page).toMatchObject({ page: 1, totalPages: 4, total: 67, from: 1, to: 20 });
  });

  it('la ultima pagina trae solo las que sobran', () => {
    const page = paginateCases(rows(67), 4, 20);

    expect(page.items).toEqual([61, 62, 63, 64, 65, 66, 67]);
    expect(page).toMatchObject({ from: 61, to: 67 });
  });

  it.each([
    [10, 7],
    [20, 4],
    [50, 2],
  ])('con %s por pagina hay %s paginas para 67 casos', (size, pages) => {
    expect(paginateCases(rows(67), 1, size).totalPages).toBe(pages);
  });

  it('un total justo no deja una pagina de mas', () => {
    expect(paginateCases(rows(40), 2, 20).totalPages).toBe(2);
    expect(paginateCases(rows(40), 2, 20).items).toEqual(rows(40).slice(20));
  });

  it('una pagina fuera de rango vuelve a la primera', () => {
    expect(paginateCases(rows(67), 99, 20).page).toBe(1);
    expect(paginateCases(rows(67), 0, 20).page).toBe(1);
    expect(paginateCases(rows(67), -1, 20).page).toBe(1);
    expect(paginateCases(rows(67), 1.5, 20).page).toBe(1);
    expect(paginateCases(rows(67), Number.NaN, 20).page).toBe(1);
  });

  it('al agrandar el tamano, la pagina que ya no existe vuelve a la primera', () => {
    expect(paginateCases(rows(67), 5, 20).page).toBe(1);
    expect(paginateCases(rows(67), 5, 10).page).toBe(5);
    expect(paginateCases(rows(67), 5, 50).page).toBe(1);
  });

  it('sin casos queda una pagina vacia', () => {
    expect(paginateCases([], 1, 20)).toMatchObject({ items: [], page: 1, totalPages: 1, total: 0, from: 0, to: 0 });
  });

  it('un tamano invalido se trata como 20', () => {
    expect(paginateCases(rows(67), 1, 15).items).toHaveLength(20);
  });

  it('recorrer todas las paginas devuelve cada caso una sola vez', () => {
    for (const size of PAGE_SIZE_OPTIONS) {
      const first = paginateCases(rows(103), 1, size);
      const seen = Array.from({ length: first.totalPages }, (_, index) => paginateCases(rows(103), index + 1, size).items).flat();

      expect(seen).toEqual(rows(103));
    }
  });

  it('no modifica la lista original', () => {
    const original = rows(30);
    paginateCases(original, 2, 10);

    expect(original).toEqual(rows(30));
  });
});

describe('needsMoreBatch', () => {
  it('pide otra tanda si la pagina pedida necesita casos que no estan y quedan en el servidor', () => {
    expect(needsMoreBatch(40, 3, 20, true)).toBe(true);
    expect(needsMoreBatch(59, 3, 20, true)).toBe(true);
  });

  it('no pide si los casos cargados alcanzan para llenar la pagina', () => {
    expect(needsMoreBatch(60, 3, 20, true)).toBe(false);
    expect(needsMoreBatch(194, 3, 50, true)).toBe(false);
  });

  it('no pide si no queda nada en el servidor, aunque la pagina no se llene', () => {
    expect(needsMoreBatch(45, 3, 20, false)).toBe(false);
    expect(needsMoreBatch(0, 1, 20, false)).toBe(false);
  });

  it('con pocos casos cargados sigue pidiendo hasta llenar la primera pagina', () => {
    expect(needsMoreBatch(3, 1, 20, true)).toBe(true);
    expect(needsMoreBatch(20, 1, 20, true)).toBe(false);
  });

  it('un tamano o pagina invalidos se tratan como los de siempre', () => {
    expect(needsMoreBatch(10, 1, 15, true)).toBe(true);
    expect(needsMoreBatch(20, 0, 20, true)).toBe(false);
  });
});

describe('rangeLabelText', () => {
  const page = { from: 21, to: 40, total: 194 };

  it('con interacciones sin cargar dice "más de"', () => {
    expect(rangeLabelText(page, true)).toBe('21-40 de más de 194 casos');
  });

  it('con todo cargado da el total', () => {
    expect(rangeLabelText(page, false)).toBe('21-40 de 194 casos');
    expect(rangeLabelText({ from: 1, to: 1, total: 1 }, false)).toBe('1-1 de 1 caso');
  });

  it('no usa rayas largas ni el separador prohibido', () => {
    expect(rangeLabelText(page, true)).not.toMatch(/[\u2013\u2014\u00b7]/);
  });
});
