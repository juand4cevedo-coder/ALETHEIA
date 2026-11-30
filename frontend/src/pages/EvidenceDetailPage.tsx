import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useOutletContext, useParams } from "react-router";

import { readEvidence, type Me } from "../api/generated";
import { renewSession } from "../api/sessionFetch.ts";
import { Button } from "../components/ui/Button.tsx";
import { ButtonLink } from "../components/ui/ButtonLink.tsx";
import { Hash } from "../components/ui/Hash.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { Panel } from "../components/ui/Panel.tsx";
import { SystemError } from "../components/ui/SystemError.tsx";
import { ROUTES } from "../config/routes.ts";
import { pageTitle } from "../config/site.ts";
import { MESSAGES } from "../content/messages.ts";
import { apiProblem } from "../features/auth/apiProblem.ts";
import { custodyActionLabel } from "../features/cases/custodyActions.ts";
import { formatColombiaTime } from "../features/cases/dates.ts";
import {
  detectedTypeLabel,
  TYPE_LABELS,
} from "../features/cases/evidenceLabels.ts";
import { ShareEvidencePanel } from "../features/cases/ShareEvidencePanel.tsx";
import { TimestampPanel } from "../features/cases/TimestampPanel.tsx";
import styles from "./EvidenceDetailPage.module.css";

export function EvidenceDetailPage() {
  const me = useOutletContext<Me>();
  const { caseId = "", evidenceId = "" } = useParams();
  const back = `${ROUTES.caseDetail(caseId)}#evidencias`;
  const downloading = useRef(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadError, setDownloadError] = useState<
    "session" | "start" | null
  >(null);
  const eventList = useRef<HTMLOListElement>(null);
  const [eventFocus, setEventFocus] = useState<{
    evidenceId: string;
    seq?: number;
  } | null>(null);
  const [moreStatus, setMoreStatus] = useState<{
    evidenceId: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!eventFocus || eventFocus.evidenceId !== evidenceId) return;
    const list = eventList.current;
    const target = list?.querySelector<HTMLElement>(
      `[data-event-seq="${eventFocus.seq}"]`,
    );
    (target ?? list)?.focus();
  }, [eventFocus, evidenceId]);

  async function downloadOriginal() {
    if (downloading.current) return;
    downloading.current = true;
    setDownloadBusy(true);
    setDownloadError(null);
    try {
      if (!(await renewSession())) {
        setDownloadError("session");
        return;
      }
      window.location.assign(
        `/api/v1/cases/${caseId}/evidences/${evidenceId}/download`,
      );
    } catch {
      setDownloadError("start");
    } finally {
      downloading.current = false;
      setDownloadBusy(false);
    }
  }
  const detail = useInfiniteQuery({
    queryKey: ["evidenceDetail", caseId, evidenceId],
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await readEvidence({
        path: { case_id: caseId, evidence_id: evidenceId },
        query: pageParam === null ? undefined : { event_cursor: pageParam },
        signal,
        throwOnError: true,
      });
      return data;
    },
    getNextPageParam: (page) => page.next_event_seq ?? undefined,
    retry: (count, error) => {
      const status = apiProblem(error).status;
      return status !== 404 && status !== 422 && count < 2;
    },
  });

  async function loadMore(button: HTMLButtonElement) {
    const hadFocus = document.activeElement === button;
    const pageCount = detail.data?.pages.length ?? 0;
    const response = await detail.fetchNextPage({ cancelRefetch: false });
    if (response.isError) return;
    const newEvents = response.data?.pages[pageCount]?.events ?? [];
    if (newEvents.length > 0) {
      setMoreStatus({
        evidenceId,
        message:
          newEvents.length === 1
            ? "Se cargó un evento más."
            : `Se cargaron ${newEvents.length} eventos más.`,
      });
    }
    if (
      !response.hasNextPage &&
      hadFocus &&
      (document.activeElement === button ||
        document.activeElement === document.body)
    ) {
      setEventFocus({ evidenceId, seq: newEvents[0]?.seq });
    }
  }

  if (detail.isPending) {
    return (
      <div className={styles.screen}>
        <title>{pageTitle("Evidencia")}</title>
        <meta name="robots" content="noindex" />
        <p role="status">Cargando evidencia</p>
      </div>
    );
  }

  if (detail.isError && !detail.data) {
    const problem = apiProblem(detail.error);
    const missing = problem.status === 404 || problem.status === 422;
    return (
      <div className={styles.screen}>
        <title>{pageTitle("Evidencia no disponible")}</title>
        <meta name="robots" content="noindex" />
        <PageHeader title="Evidencia no disponible" />
        <Notice tone={missing ? "info" : "error"}>
          {missing ? (
            MESSAGES.notFound
          ) : (
            <SystemError requestId={problem.requestId} />
          )}
        </Notice>
        <div className={styles.actions}>
          {!missing && (
            <Button variant="secondary" onClick={() => void detail.refetch()}>
              Intentar de nuevo
            </Button>
          )}
          <ButtonLink to={back} variant="secondary">
            Volver al caso
          </ButtonLink>
        </div>
      </div>
    );
  }

  const evidence = detail.data.pages[0];
  const events = detail.data.pages.flatMap((page) => page.events);
  return (
    <div
      className={styles.screen}
      data-long-filename={evidence.original_filename.length > 64 || undefined}
    >
      <title>{pageTitle(evidence.original_filename)}</title>
      <meta name="robots" content="noindex" />
      <PageHeader
        title={evidence.original_filename}
        description="Lo que se sabe de esta prueba: quién la subió, de dónde viene y su huella."
        actions={
          <div className={styles.actions}>
            {me.organization?.role !== "assistant" && me.organization && (
              <Button
                variant="secondary"
                busy={downloadBusy}
                keepFocusWhileBusy
                onClick={() => void downloadOriginal()}
              >
                {downloadBusy ? "Preparando descarga" : "Descargar original"}
              </Button>
            )}
            <ButtonLink to={back} variant="secondary">
              Volver al caso
            </ButtonLink>
          </div>
        }
      />
      {downloadError && (
        <Notice tone="error">
          {downloadError === "session" ? (
            <>
              <p>
                No pudimos verificar su sesión. Compruebe su conexión o ingrese
                de nuevo para descargar el archivo.
              </p>
              <ButtonLink
                to={ROUTES.signIn}
                state={{ from: ROUTES.evidenceDetail(caseId, evidenceId) }}
                variant="secondary"
                size="sm"
              >
                Ingresar de nuevo
              </ButtonLink>
            </>
          ) : (
            <p>No pudimos iniciar la descarga. Inténtelo de nuevo.</p>
          )}
        </Notice>
      )}
      <Panel title="Archivo y procedencia">
        <dl className={styles.facts}>
          <div>
            <dt>Origen declarado por quien subió el archivo</dt>
            <dd>{evidence.declared_origin}</dd>
          </div>
          <div>
            <dt>Tipo declarado</dt>
            <dd>{TYPE_LABELS[evidence.declared_type]}</dd>
          </div>
          <div>
            <dt>Tipo detectado por el sistema</dt>
            <dd>{detectedTypeLabel(evidence.detected_type)}</dd>
          </div>
          <div>
            <dt>Tamaño exacto</dt>
            <dd>
              {new Intl.NumberFormat("es-CO").format(evidence.size_bytes)} bytes
            </dd>
          </div>
          <div>
            <dt>Conservado</dt>
            <dd>
              <time dateTime={evidence.uploaded_at}>
                {formatColombiaTime(evidence.uploaded_at)}
              </time>
            </dd>
          </div>
          <div>
            <dt>Huella SHA-256</dt>
            <dd>
              <Hash value={evidence.sha256} variant="full" />
            </dd>
          </div>
        </dl>
      </Panel>
      <TimestampPanel
        caseId={caseId}
        evidenceId={evidenceId}
        sha256={evidence.sha256}
        status={evidence.tsa_status}
        time={evidence.tsa_time}
        authority={evidence.tsa_authority}
        canRetry={me.organization != null}
        onChanged={() => void detail.refetch()}
      />
      {me.organization?.role !== "assistant" && me.organization && (
        <ShareEvidencePanel caseId={caseId} evidenceId={evidenceId} />
      )}
      <Panel
        title="Eventos de esta evidencia"
        description="Los números indican su posición en la cadena de custodia del caso."
      >
        <p className="visually-hidden" role="status">
          {moreStatus?.evidenceId === evidenceId ? moreStatus.message : ""}
        </p>
        <ol ref={eventList} className={styles.events} tabIndex={-1}>
          {events.map((event) => (
            <li key={event.seq} tabIndex={-1} data-event-seq={event.seq}>
              <div>
                <strong>
                  #{event.seq}: {custodyActionLabel(event.action)}
                </strong>
                <span>
                  {event.actor_name ??
                    (event.action === "evidence_link_downloaded"
                      ? "Persona con el enlace"
                      : "Sistema")}
                </span>
              </div>
              <time dateTime={event.occurred_at}>
                {formatColombiaTime(event.occurred_at, { seconds: true })}
              </time>
              <div className={styles.eventHash}>
                <span>Huella del evento</span>
                <Hash value={event.event_hash} variant="full" />
              </div>
            </li>
          ))}
        </ol>
        {detail.isFetchNextPageError && (
          <Notice tone="error">
            No pudimos cargar más eventos. Inténtelo de nuevo.
          </Notice>
        )}
        {detail.hasNextPage && (
          <Button
            variant="secondary"
            busy={detail.isFetchingNextPage}
            keepFocusWhileBusy
            onClick={(event) => void loadMore(event.currentTarget)}
          >
            {detail.isFetchingNextPage ? "Cargando más" : "Ver más eventos"}
          </Button>
        )}
      </Panel>
    </div>
  );
}
