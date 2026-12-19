import { HistoryRange, rangeApiParams } from './history-range';
import { InteractionListItem } from '../../api/models/interaction-list-item';

// Lo que decide el servidor en el Historial: periodo, estado, categoria y
// ticket. La busqueda por asunto no esta aca porque el servidor no la tiene.
export interface ServerFilters {
  range: HistoryRange | null;
  status: string | null;
  category: string | null;
  // Clave de ticket normalizada, o null si la busqueda no tiene esa forma
  issueKey: string | null;
}

// Letras, guion y numero, como las claves de Jira (por ejemplo TF-45)
const ISSUE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;

// Los tickets se guardan en mayusculas: se normaliza para no depender de como se escribio
export function issueKeyOf(term: string): string | null {
  const trimmed = term.trim();
  return ISSUE_KEY_PATTERN.test(trimmed) ? trimmed.toUpperCase() : null;
}

export function sameServerFilters(a: ServerFilters, b: ServerFilters): boolean {
  return (
    a.status === b.status &&
    a.category === b.category &&
    a.issueKey === b.issueKey &&
    a.range?.from === b.range?.from &&
    a.range?.to === b.range?.to
  );
}

export interface InteractionsQuery {
  from_date?: string;
  to_date?: string;
  decision?: string;
  category?: string;
  issue_key?: string;
  limit: number;
  offset: number;
}

// Parametros del pedido de una tanda. Lo que no esta puesto no se manda.
export function listParams(filters: ServerFilters, limit: number, offset: number): InteractionsQuery {
  return {
    ...rangeApiParams(filters.range),
    ...(filters.status ? { decision: filters.status } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.issueKey ? { issue_key: filters.issueKey } : {}),
    limit,
    offset,
  };
}

function casesWord(count: number): string {
  return count === 1 ? 'caso' : 'casos';
}

// Texto de casos con el mismo criterio para el chip y el paginador: mientras
// queden interacciones sin cargar el numero es un piso, no el total.
export function casesCountText(cases: number, hasMore: boolean): string {
  return `${hasMore ? 'más de ' : ''}${cases} ${casesWord(cases)}`;
}

// Categorias que se pueden elegir: salen de los datos, pero con la lista ya
// filtrada por el servidor no pueden depender solo de lo ultimo cargado
// (elegir una dejaria solo esa). Se acumulan, y la elegida siempre esta.
export function mergeCategories(
  known: readonly string[],
  items: readonly InteractionListItem[],
  selected: string | null,
): string[] {
  const set = new Set(known);
  for (const item of items) if (item.category) set.add(item.category);
  if (selected) set.add(selected);
  return Array.from(set).sort();
}
