import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Link, useOutletContext } from "react-router";

import type { Me, TaskInboxItem } from "../api/generated";
import { taskCalendarOptions } from "../api/generated/@tanstack/react-query.gen.ts";
import { Button } from "../components/ui/Button.tsx";
import { DescargarIcon, FlechaDerechaIcon } from "../components/ui/icons.tsx";
import { EmptyState } from "../components/ui/EmptyState.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { ROUTES } from "../config/routes.ts";
import { pageTitle } from "../config/site.ts";
import {
  addMonths,
  currentMonth,
  dayKey,
  dayLabel,
  gridRange,
  monthGrid,
  monthLabel,
  timeLabel,
} from "../features/calendar/calendar.ts";
import { buildIcs } from "../features/calendar/ics.ts";
import styles from "./CalendarPage.module.css";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

const PRIORITY_LABELS: Record<TaskInboxItem["priority"], string> = {
  urgent: "Urgente",
  high: "Alta",
  normal: "Normal",
  low: "Baja",
};

const STATUS_LABELS: Record<TaskInboxItem["status"], string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  completed: "Completada",
  canceled: "Cancelada",
};

function download(content: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/calendar;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// Calendario de plazos: las tareas con fecha de los casos que la persona ve, por mes. El
// asistente solo ve las suyas. Es de consulta: las tareas se crean y se completan dentro de
// cada caso.
export function CalendarPage() {
  const me = useOutletContext<Me>();
  const monthRef = useRef<HTMLHeadingElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const [month, setMonth] = useState(() => currentMonth());
  const [today, setToday] = useState(() => dayKey(new Date().toISOString()));
  const [selected, setSelected] = useState<string>(today);
  useEffect(() => {
    const refreshToday = () => setToday(dayKey(new Date().toISOString()));
    const timer = window.setInterval(refreshToday, 60_000);
    window.addEventListener("focus", refreshToday);
    document.addEventListener("visibilitychange", refreshToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshToday);
      document.removeEventListener("visibilitychange", refreshToday);
    };
  }, []);
  // Se pide toda la cuadrícula visible, no solo el mes: los días vecinos también se pueden elegir.
  const range = gridRange(month);
  const calendar = useQuery({
    ...taskCalendarOptions({ query: range }),
    enabled: me.organization != null && !me.platform_admin,
    placeholderData: keepPreviousData,
  });
  const dataReady = calendar.isSuccess && !calendar.isPlaceholderData;

  const byDay = useMemo(() => {
    const map = new Map<string, TaskInboxItem[]>();
    for (const task of dataReady ? (calendar.data?.items ?? []) : []) {
      if (!task.due_at) continue;
      const key = dayKey(task.due_at);
      map.set(key, [...(map.get(key) ?? []), task]);
    }
    return map;
  }, [calendar.data, dataReady]);

  const weeks = monthGrid(month);
  const chosen = byDay.get(selected) ?? [];
  const monthPrefix = `${month.year}-${String(month.month).padStart(2, "0")}-`;
  const monthTasks = dataReady
    ? (calendar.data?.items ?? []).filter(
        (task) => task.due_at && dayKey(task.due_at).startsWith(monthPrefix),
      )
    : [];
  const truncated = dataReady && calendar.data?.truncated === true;

  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${selected}"]`)
      ?.focus();
  }, [selected, month]);

  function onDayKeyDown(event: KeyboardEvent<HTMLButtonElement>, key: string) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const date = new Date(`${key}T00:00:00Z`);
    const weekday = (date.getUTCDay() + 6) % 7;
    const shift =
      event.key === "ArrowLeft"
        ? -1
        : event.key === "ArrowRight"
          ? 1
          : event.key === "ArrowUp"
            ? -7
            : event.key === "ArrowDown"
              ? 7
              : event.key === "Home"
                ? -weekday
                : event.key === "End"
                  ? 6 - weekday
                  : null;
    if (shift === null && event.key !== "PageUp" && event.key !== "PageDown")
      return;
    event.preventDefault();
    if (shift !== null) {
      date.setUTCDate(date.getUTCDate() + shift);
    } else {
      const target = addMonths(
        { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 },
        event.key === "PageUp" ? -1 : 1,
      );
      const last = new Date(
        Date.UTC(target.year, target.month, 0),
      ).getUTCDate();
      date.setUTCDate(1);
      date.setUTCFullYear(
        target.year,
        target.month - 1,
        Math.min(Number(key.slice(8, 10)), last),
      );
    }
    const next = date.toISOString().slice(0, 10);
    if (next === selected) return;
    moveFocus.current = true;
    if (
      !weeks.some((week) => week.some((cell) => cell.key === next)) ||
      shift === null
    ) {
      setMonth({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 });
    }
    setSelected(next);
  }

  function move(delta: number) {
    const next = addMonths(month, delta);
    setMonth(next);
    const key = `${next.year}-${String(next.month).padStart(2, "0")}-01`;
    setSelected(key);
  }

  function exportIcs() {
    // Solo los plazos del mes elegido: la cuadrícula trae además días de los meses vecinos.
    const ics = buildIcs(monthTasks);
    if (ics)
      download(
        ics,
        `plazos-aletheia-${month.year}-${String(month.month).padStart(2, "0")}.ics`,
      );
  }

  return (
    <div className={styles.screen}>
      <title>{pageTitle("Calendario de plazos")}</title>
      <meta name="robots" content="noindex" />
      <PageHeader
        title="Calendario de plazos"
        description="Las fechas límite de las tareas de sus casos, mes a mes."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={exportIcs}
            disabled={monthTasks.length === 0 || !dataReady || truncated}
          >
            <DescargarIcon size={16} aria-hidden="true" />
            Llevar a mi calendario
          </Button>
        }
      />
      <div className={styles.bar}>
        <div className={styles.nav}>
          <button
            type="button"
            className={styles.step}
            onClick={() => move(-1)}
            aria-label="Mes anterior"
          >
            <FlechaDerechaIcon
              className={styles.flip}
              size={18}
              aria-hidden="true"
            />
          </button>
          <h2
            ref={monthRef}
            tabIndex={-1}
            className={styles.month}
            aria-live="polite"
          >
            {monthLabel(month)}
          </h2>
          <button
            type="button"
            className={styles.step}
            onClick={() => move(1)}
            aria-label="Mes siguiente"
          >
            <FlechaDerechaIcon size={18} aria-hidden="true" />
          </button>
        </div>
        <Button
          variant="text"
          size="sm"
          onClick={() => {
            const now = new Date();
            const key = dayKey(now.toISOString());
            setToday(key);
            setMonth(currentMonth(now));
            setSelected(key);
          }}
        >
          Hoy
        </Button>
      </div>

      {calendar.isError && (
        <div className={styles.failure}>
          <Notice tone="error">
            No pudimos cargar los plazos. Inténtelo de nuevo en un momento.
          </Notice>
          <Button
            variant="secondary"
            size="sm"
            busy={calendar.isFetching}
            onClick={() => {
              monthRef.current?.focus();
              void calendar.refetch();
            }}
          >
            Intentar de nuevo
          </Button>
        </div>
      )}
      {truncated && (
        <Notice tone="warning">
          El período mostrado tiene más plazos de los que se muestran. No se
          puede exportar el mes completo desde esta vista.
        </Notice>
      )}

      <div
        ref={gridRef}
        className={styles.grid}
        role="grid"
        aria-label={monthLabel(month)}
        aria-busy={!dataReady && !calendar.isError}
      >
        <div className={styles.weekdays} role="row">
          {WEEKDAYS.map((name) => (
            <span key={name} role="columnheader">
              {name}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]!.key} className={styles.week} role="row">
            {week.map((cell) => {
              const items = byDay.get(cell.key) ?? [];
              const shownTitles = items.slice(0, 2).map((task) => task.title);
              const visibleLabels = [
                ...shownTitles,
                ...(items.length > 2 ? [`+${items.length - 2} más`] : []),
              ];
              return (
                <button
                  key={cell.key}
                  type="button"
                  role="gridcell"
                  className={styles.cell}
                  data-date={cell.key}
                  data-outside={!cell.inMonth || undefined}
                  data-today={cell.key === today || undefined}
                  aria-selected={cell.key === selected}
                  aria-current={cell.key === today ? "date" : undefined}
                  tabIndex={cell.key === selected ? 0 : -1}
                  aria-label={`${visibleLabels.length ? `${cell.day}. ${visibleLabels.join(". ")}. ` : ""}${dayLabel(cell.key)}: ${
                    !dataReady
                      ? calendar.isError
                        ? "plazos no disponibles"
                        : "consultando plazos"
                      : items.length === 0
                        ? truncated
                          ? "sin plazos mostrados"
                          : "sin plazos"
                        : items.length === 1
                          ? truncated
                            ? "1 plazo mostrado"
                            : "1 plazo"
                          : `${items.length} plazos${truncated ? " mostrados" : ""}`
                  }`}
                  onClick={() => setSelected(cell.key)}
                  onKeyDown={(event) => onDayKeyDown(event, cell.key)}
                >
                  <span className={styles.number}>{cell.day} </span>
                  <span className={styles.chips} aria-hidden="true">
                    {items.slice(0, 2).map((task) => (
                      <span
                        key={task.id}
                        className={styles.chip}
                        data-priority={task.priority}
                        data-done={task.status === "completed" || undefined}
                      >
                        {task.title}{" "}
                      </span>
                    ))}
                    {items.length > 2 && (
                      <span className={styles.more}>
                        +{items.length - 2} más
                      </span>
                    )}
                  </span>
                  {items.length > 0 && (
                    <span className={styles.dots} aria-hidden="true">
                      {items.slice(0, 3).map((task) => (
                        <i key={task.id} data-priority={task.priority} />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <section className={styles.day} aria-labelledby="calendar-day">
        <h2 id="calendar-day" className={styles.dayTitle}>
          {dayLabel(selected)}
        </h2>
        {!dataReady ? (
          <p className={styles.empty} role="status">
            {calendar.isError
              ? "No se pudieron consultar los plazos de este día."
              : "Consultando los plazos de este día."}
          </p>
        ) : chosen.length === 0 ? (
          truncated ? (
            <p className={styles.empty}>
              No hay plazos mostrados para este día.
            </p>
          ) : monthTasks.length === 0 && !calendar.isPending ? (
            <EmptyState
              title="Este mes no tiene plazos"
              description="Las tareas con fecha límite aparecen aquí. Se crean dentro de cada caso, en la pestaña Tareas y plazos."
              actions={
                <Link to={ROUTES.cases} className={styles.link}>
                  Ir a mis casos
                </Link>
              }
            />
          ) : (
            <p className={styles.empty}>No hay plazos este día.</p>
          )
        ) : (
          <ul className={styles.list}>
            {chosen.map((task) => (
              <li key={task.id} className={styles.item}>
                <span className={styles.time}>{timeLabel(task.due_at!)}</span>
                <div className={styles.body}>
                  <Link to={ROUTES.caseDetail(task.case_id)}>{task.title}</Link>
                  <small>
                    {task.case_title}. Responsable: {task.assignee_name}.
                  </small>
                </div>
                <span className={styles.tags}>
                  <span className={styles.tag} data-priority={task.priority}>
                    {PRIORITY_LABELS[task.priority]}
                  </span>
                  <span className={styles.tag}>
                    {STATUS_LABELS[task.status]}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
