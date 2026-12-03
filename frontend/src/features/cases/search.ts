// Límite de los parámetros de búsqueda de casos y del archivo histórico.
export const CASE_SEARCH_MAX = 120;

export function caseSearchError(search: string): string | undefined {
  if (Array.from(search.trim()).length > CASE_SEARCH_MAX) {
    return `Use hasta ${CASE_SEARCH_MAX} caracteres para buscar.`;
  }
}
