import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useSearchParams } from "react-router";

import type { ArchiveSummaryData, ListCasesData } from "../api/generated";
import {
  archiveSummaryOptions,
  listCasesQueryKey,
} from "../api/generated/@tanstack/react-query.gen.ts";
import { listCases } from "../api/generated/sdk.gen.ts";
import { Button } from "../components/ui/Button.tsx";
import { EmptyState } from "../components/ui/EmptyState.tsx";
import { FilingNumber } from "../components/ui/FilingNumber.tsx";
import { FilterPanel } from "../components/ui/FilterPanel.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SearchField } from "../components/ui/SearchField.tsx";
import { Select } from "../components/ui/Select.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { SystemError } from "../components/ui/SystemError.tsx";
import { ROUTES } from "../config/routes.ts";
import { pageTitle } from "../config/site.ts";
import { apiProblem } from "../features/auth/apiProblem.ts";
import { formatBytes } from "../features/billing/format.ts";
import { formatColombiaDate } from "../features/cases/dates.ts";
import { CASE_SEARCH_MAX, caseSearchError } from "../features/cases/search.ts";
import {
  PRACTICE_AREA_LABELS,
  type PracticeArea,
} from "../features/cases/practiceAreas.ts";
import styles from "./ArchivePage.module.css";

type Basis =
  "organization_policy" | "legal_or_contractual_duty" | "litigation_hold";
type Review = "due" | "upcoming";
type Query = NonNullable<ArchiveSummaryData["query"]>;

const BASIS_LABELS: Record<Basis, string> = {
  organization_policy: "Política del despacho",
  legal_or_contractual_duty: "Deber legal o contractual",
  litigation_hold: "Bloqueo por litigio",
};
const REVIEW_LABELS: Record<Review, string> = {
  due: "Plazo vencido, para revisión",
  upcoming: "Plazo vigente",
};
const AREAS = Object.keys(PRACTICE_AREA_LABELS) as PracticeArea[];
const BASES = Object.keys(BASIS_LABELS) as Basis[];

function pick<T extends string>(
  value: string | null,
  allowed: readonly T[],
): T | undefined {
  return allowed.find((option) => option === value);
}

// Banco de datos: el archivo de casos cerrados donde la persona es miembro. Es una vista de
// lectura: encontrar un caso, ver cuánto se conserva y hasta cuándo, y llevarse el índice. El
// contenido de cada caso se abre desde el caso, con su cadena de custodia.
export function ArchivePage() {
  const [params, setParams] = useSearchParams();
  const [now] = useState(() => Date.now());
  const typed = params.get("q") ?? "";
  const searchError = caseSearchError(typed);
  const [search, setSearch] = useState(typed.trim());
  const year = /^\d{4}$/.test(params.get("anio") ?? "")
    ? (params.get("anio") as string)
    : undefined;
  const area = pick(params.get("area"), AREAS);
  const basis = pick(params.get("base"), BASES);
  const review = pick<Review>(params.get("plazo"), ["due", "upcoming"]);
  const hold = params.get("bloqueo") === "si" ? true : undefined;

  // La consulta espera una pausa breve: escribir una palabra no dispara una solicitud por tecla.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(typed.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const filters: Query = {
    search: search || undefined,
    closed_from: year ? `${year}-01-01` : undefined,
    closed_to: year ? `${year}-12-31` : undefined,
    practice_area: area,
    retention_basis: basis,
    retention_review: review,
    legal_hold: hold,
  };
  const filterCount = [year, area, basis, review, hold].filter(
    (value) => value !== undefined,
  ).length;
  const filtering = typed.trim().length > 0 || filterCount > 0;

  const summary = useQuery({
    ...archiveSummaryOptions({ query: filters }),
    enabled: !searchError,
    placeholderData: keepPreviousData,
  });
  // Los años del selector salen del archivo completo, no del filtro puesto.
  const everything = useQuery({ ...archiveSummaryOptions({ query: {} }) });

  const listQuery: NonNullable<ListCasesData["query"]> = {
    status: "closed",
    ...filters,
  };
  const results = useInfiniteQuery({
    enabled: !searchError,
    queryKey: [
      { ...listCasesQueryKey({ query: listQuery })[0], _archive: true },
    ],
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await listCases({
        query: pageParam ? { ...listQuery, cursor: pageParam } : listQuery,
        signal,
        throwOnError: true,
      });
      return data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    placeholderData: keepPreviousData,
  });
  const items = results.data?.pages.flatMap((page) => page.items) ?? [];
  const waiting =
    !searchError &&
    (typed.trim() !== search || results.isPending || results.isPlaceholderData);
  const figures =
    searchError || waiting || summary.isPlaceholderData
      ? undefined
      : summary.data;

  function setParam(name: string, value: string | undefined) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  }

  const exportQuery = new URLSearchParams(
    Object.entries({ ...filters, search: typed.trim() || undefined })
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  ).toString();
  const total = figures?.cases;
  const list = useRef<HTMLUListElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const currentSearch = useRef(exportQuery);
  const [pageFocus, setPageFocus] = useState<{ caseId?: string } | null>(null);

  useEffect(() => {
    currentSearch.current = exportQuery;
  }, [exportQuery]);

  useEffect(() => {
    if (pageFocus === null) return;
    const firstLink = Array.from(
      list.current?.querySelectorAll<HTMLAnchorElement>(
        "a[data-archive-case]",
      ) ?? [],
    ).find((link) => link.dataset.archiveCase === pageFocus.caseId);
    (firstLink ?? list.current)?.focus();
  }, [pageFocus]);

  async function loadMore(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    const hadFocus = document.activeElement === button;
    const pageCount = results.data?.pages.length ?? 0;
    const result = await results.fetchNextPage({ cancelRefetch: false });
    const first = result.data?.pages[pageCount]?.items[0];
    if (
      hadFocus &&
      currentSearch.current === exportQuery &&
      !result.hasNextPage &&
      !result.isError &&
      (document.activeElement === button ||
        document.activeElement === document.body)
    ) {
      setPageFocus({ caseId: first?.id });
    }
  }

  return (
    <div className={styles.screen}>
      <title>{pageTitle("Banco de datos")}</title>
      <PageHeader
        title="Banco de datos"
        titleRef={titleRef}
        description="Consulte sus casos cerrados y revise sus plazos de conservación."
        actions={
          searchError ? (
            <Button variant="secondary" aria-disabled="true">
              Descargar el índice (CSV)
            </Button>
          ) : (
            <a
              className={styles.export}
              href={`/api/v1/archive/export${exportQuery ? `?${exportQuery}` : ""}`}
              download
            >
              Descargar el índice (CSV)
            </a>
          )
        }
      />

      <form
        className={styles.tools}
        role="search"
        aria-label="Archivo histórico"
        onSubmit={(event) => event.preventDefault()}
      >
        <SearchField
          label="Buscar en el archivo"
          help="Título, radicado, archivo o huella SHA-256"
          value={typed}
          maxLength={CASE_SEARCH_MAX}
          error={searchError}
          onChange={(value) => setParam("q", value)}
        />
        <FilterPanel
          label="Filtros del archivo"
          active={filterCount}
          collapsibleOnDesktop
        >
          <div className={styles.filters}>
            <Select
              label="Año de cierre"
              help={
                everything.isError
                  ? "No pudimos cargar los años de cierre."
                  : undefined
              }
              value={year ?? ""}
              onChange={(event) => setParam("anio", event.target.value)}
              options={[
                { value: "", label: "Todos" },
                ...(everything.data?.by_year ?? []).map((entry) => ({
                  value: String(entry.year),
                  label: `${entry.year} (${entry.cases})`,
                })),
              ]}
            />
            {everything.isError && !summary.isError && (
              <Button
                variant="secondary"
                size="sm"
                busy={everything.isFetching}
                onClick={() => {
                  titleRef.current?.focus();
                  void everything.refetch();
                }}
              >
                Reintentar años
              </Button>
            )}
            <Select
              label="Especialidad"
              value={area ?? ""}
              onChange={(event) => setParam("area", event.target.value)}
              options={[
                { value: "", label: "Todas" },
                ...AREAS.map((option) => ({
                  value: option,
                  label: PRACTICE_AREA_LABELS[option],
                })),
              ]}
            />
            <Select
              label="Base de conservación"
              value={basis ?? ""}
              onChange={(event) => setParam("base", event.target.value)}
              options={[
                { value: "", label: "Todas" },
                ...BASES.map((option) => ({
                  value: option,
                  label: BASIS_LABELS[option],
                })),
              ]}
            />
            <Select
              label="Plazo de conservación"
              value={review ?? ""}
              onChange={(event) => setParam("plazo", event.target.value)}
              options={[
                { value: "", label: "Todos" },
                ...(Object.keys(REVIEW_LABELS) as Review[]).map((option) => ({
                  value: option,
                  label: REVIEW_LABELS[option],
                })),
              ]}
            />
            <Button
              variant="secondary"
              size="sm"
              aria-disabled={filterCount === 0}
              onClick={() => {
                setParams(
                  (current) => {
                    const next = new URLSearchParams(current);
                    for (const key of [
                      "anio",
                      "area",
                      "base",
                      "plazo",
                      "bloqueo",
                    ])
                      next.delete(key);
                    return next;
                  },
                  { replace: true },
                );
              }}
            >
              Quitar los filtros
            </Button>
          </div>
        </FilterPanel>
      </form>

      {summary.isError ? (
        <div className={styles.failure}>
          <Notice tone="error">
            {summary.error && apiProblem(summary.error).status === 403 ? (
              <p>Su cuenta no consulta casos.</p>
            ) : (
              <SystemError requestId={apiProblem(summary.error).requestId} />
            )}
          </Notice>
          {apiProblem(summary.error).status !== 403 && (
            <Button
              variant="secondary"
              size="sm"
              busy={summary.isFetching}
              onClick={() => {
                titleRef.current?.focus();
                void summary.refetch();
                if (everything.isError && Object.values(filters).some(Boolean))
                  void everything.refetch();
              }}
            >
              Reintentar cifras
            </Button>
          )}
        </div>
      ) : (
        <section aria-label="Cifras del archivo" className={styles.figures}>
          <Figure label="Casos archivados" value={figures?.cases} />
          <Figure label="Evidencias conservadas" value={figures?.evidences} />
          <Figure
            label="Tamaño conservado"
            text={figures ? formatBytes(figures.stored_bytes) : undefined}
          />
          <Figure
            label="Plazo vencido"
            value={figures?.review_due}
            hint="Casos listos para revisar su conservación"
            onSelect={() =>
              setParam("plazo", review === "due" ? undefined : "due")
            }
            active={review === "due"}
          />
          <Figure
            label="Con bloqueo por litigio"
            value={figures?.legal_hold}
            onSelect={() => setParam("bloqueo", hold ? undefined : "si")}
            active={hold === true}
          />
        </section>
      )}

      <p ref={status} className={styles.count} role="status" tabIndex={-1}>
        {searchError
          ? "Revise los datos de búsqueda"
          : waiting
            ? "Buscando en el archivo"
            : results.isError && !items.length
              ? "No pudimos consultar el archivo"
              : total === undefined
                ? ""
                : total === 1
                  ? "1 caso archivado coincide"
                  : `${total} casos archivados coinciden`}
      </p>

      {waiting || searchError ? null : results.isError && !items.length ? (
        <div className={styles.failure}>
          <Notice tone="error">
            <p>No pudimos consultar el archivo.</p>
            <SystemError requestId={apiProblem(results.error).requestId} />
          </Notice>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              status.current?.focus();
              void results.refetch();
            }}
          >
            Intentar de nuevo
          </Button>
        </div>
      ) : results.isSuccess && items.length === 0 ? (
        <EmptyState
          title={
            filtering
              ? "Ningún caso del archivo coincide"
              : "Todavía no tiene casos archivados"
          }
          description={
            filtering
              ? "Pruebe con otras palabras o quite algún filtro."
              : "Cuando cierre un caso, aparece aquí con su cadena de custodia y su plazo de conservación."
          }
        />
      ) : (
        <ul
          ref={list}
          className={styles.list}
          aria-label="Casos archivados"
          tabIndex={-1}
        >
          {items.map((item) => (
            <li key={item.id} className={styles.row}>
              <div className={styles.main}>
                <Link
                  className={styles.title}
                  to={ROUTES.caseDetail(item.id)}
                  data-archive-case={item.id}
                  translate="no"
                >
                  {item.title}
                </Link>
                <p className={styles.meta}>
                  {item.filing_number && (
                    <FilingNumber digits={item.filing_number} />
                  )}
                  {item.court && <span>{item.court}</span>}
                  {item.practice_area && (
                    <span>{PRACTICE_AREA_LABELS[item.practice_area]}</span>
                  )}
                  <span>
                    {Object.values(item.evidence_by_type).reduce(
                      (sum, count) => sum + count,
                      0,
                    )}{" "}
                    evidencias
                  </span>
                </p>
              </div>
              <div className={styles.keep}>
                {item.closed_at && (
                  <span>
                    Cerrado el{" "}
                    <time dateTime={item.closed_at}>
                      {formatColombiaDate(item.closed_at)}
                    </time>
                  </span>
                )}
                {item.legal_hold ? (
                  <StatusBadge tone="error">Bloqueo por litigio</StatusBadge>
                ) : item.retention_until ? (
                  <StatusBadge
                    tone={
                      new Date(item.retention_until).getTime() <= now
                        ? "pending"
                        : "ok"
                    }
                  >
                    {new Date(item.retention_until).getTime() <= now
                      ? "Plazo vencido, para revisión"
                      : `Se conserva hasta ${new Intl.DateTimeFormat("es-CO", {
                          timeZone: "America/Bogota",
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        }).format(new Date(item.retention_until))}`}
                  </StatusBadge>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {!waiting && !searchError && results.hasNextPage && (
        <div className={styles.failure}>
          {results.isFetchNextPageError && (
            <Notice tone="error">
              <p>No pudimos cargar más casos. Puede volver a intentarlo.</p>
            </Notice>
          )}
          <Button
            variant="secondary"
            busy={results.isFetchingNextPage}
            keepFocusWhileBusy
            onClick={(event) => void loadMore(event)}
          >
            Cargar más casos
          </Button>
        </div>
      )}
    </div>
  );
}

function Figure({
  label,
  value,
  text,
  hint,
  onSelect,
  active,
}: {
  label: string;
  value?: number;
  text?: string;
  hint?: string;
  onSelect?: () => void;
  active?: boolean;
}) {
  const shown = text ?? (value === undefined ? " " : String(value));
  const body = (
    <>
      <span className={styles.figureValue}>{shown}</span>
      <span className={styles.figureLabel}>{label}</span>
      {hint && <span className={styles.figureHint}>{hint}</span>}
    </>
  );
  return onSelect ? (
    <button
      type="button"
      className={styles.figure}
      data-active={active || undefined}
      aria-pressed={active}
      onClick={onSelect}
    >
      {body}
    </button>
  ) : (
    <div className={styles.figure}>{body}</div>
  );
}
