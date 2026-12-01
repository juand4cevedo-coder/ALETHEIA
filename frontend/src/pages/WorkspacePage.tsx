import { Navigate, useOutletContext } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { listCasesOptions } from "../api/generated/@tanstack/react-query.gen.ts";

import type { CaseSummaryOut, Me } from "../api/generated";
import { ButtonLink } from "../components/ui/ButtonLink.tsx";
import { Button } from "../components/ui/Button.tsx";
import { fotoProps } from "../config/fotos.ts";
import { greeting } from "../features/session/greeting.ts";
import { Panel } from "../components/ui/Panel.tsx";
import { StatTile } from "../components/ui/StatTile.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { EmptyState } from "../components/ui/EmptyState.tsx";
import { ROUTES } from "../config/routes.ts";
import { pageTitle } from "../config/site.ts";
import { ResendVerification } from "../features/auth/ResendVerification.tsx";
import { FirstSteps } from "../features/workspace/FirstSteps.tsx";
import { OrganizationHealthPanel } from "../features/workspace/OrganizationHealthPanel.tsx";
import { PlanStatusNotice } from "../features/workspace/PlanStatusNotice.tsx";
import { TaskInbox } from "../features/workspace/TaskInbox.tsx";
import {
  managesOrganization,
  managesTeam,
  ROLE_LABELS,
} from "../features/workspace/roles.ts";
import { canOpenCases } from "../features/cases/roles.ts";
import { custodyActionLabel } from "../features/cases/custodyActions.ts";
import { formatRecentActivity } from "../features/cases/dates.ts";
import styles from "./WorkspacePage.module.css";
import {
  CarpetaAbiertaIcon,
  DiscoIcon,
  HuellaIcon,
  MasIcon,
  RelojIcon,
  UsuarioAgregarIcon,
} from "../components/ui/icons.tsx";

const ACTION_TONE: Record<string, "ok" | "pending" | "error" | "muted"> = {
  evidence_stamped: "ok",
  chain_verified: "ok",
  evidence_stamp_failed: "error",
  case_closed: "muted",
  case_retention_updated: "muted",
  export_ready: "ok",
};

function toneForAction(action: string): "ok" | "pending" | "error" | "muted" {
  return ACTION_TONE[action] ?? "pending";
}

// Inicio del espacio de trabajo (HU-031): lo primero que ve la persona al ingresar. El orden
// sigue lo que la persona tiene que hacer: arriba la acción principal y lo que la bloquea (el
// correo sin verificar), después el resumen y el trabajo pendiente. La navegación ya vive en el
// menú lateral, así que aquí no se repite. Un asistente
// no abre casos, así que su acción principal es distinta a la del resto del equipo; el
// propietario y el administrador además gestionan el despacho, así que ven accesos que un
// abogado no necesita. Nada aquí usa datos que la API no exponga ya en /me o en el libro de
// casos.
export function WorkspacePage() {
  const me = useOutletContext<Me>();
  const overviewRef = useRef<HTMLElement>(null);
  const activityRef = useRef<HTMLHeadingElement>(null);
  const canCreate = canOpenCases(me.organization);
  // En una firma, quien la dirige arma el equipo; los casos los abren sus abogados (ADR-062).
  const leadsFirm =
    me.organization?.role === "owner" && me.organization.kind === "firm";
  const canPay = me.permissions?.includes("billing.manage") ?? false;

  const totals = useQuery({
    ...listCasesOptions({ query: { status: "open", limit: 1 } }),
    enabled: me.organization != null && !me.platform_admin,
  });
  const recent = useQuery({
    ...listCasesOptions({ query: { status: "all", limit: 5 } }),
    enabled: me.organization != null && !me.platform_admin,
  });

  if (me.platform_admin) return <Navigate to={ROUTES.platform} replace />;

  // Acceso defensivo: una respuesta con otra forma (por ejemplo en una prueba que no simula
  // este endpoint) no debe tumbar la pantalla, solo se trata como «sin datos todavía».
  const caseTotals = totals.data?.totals;
  const recentItems = recent.data?.items;

  const hello = greeting(me.full_name);

  return (
    <div className={styles.screen}>
      <title>{pageTitle("Espacio de trabajo")}</title>
      <meta name="robots" content="noindex" />

      {/* Bienvenida: el saludo sobre la foto de un despacho, bajo la tinta de la marca. */}
      <header className={`${styles.welcome} on-ink`}>
        <img
          className={styles.welcomePhoto}
          {...fotoProps("despacho", "(min-width: 1100px) 1100px, 130vw")}
          alt=""
          width={1920}
          height={1080}
        />
        <div className={styles.welcomeCopy}>
          <h1 className={styles.welcomeTitle}>{hello}</h1>
          {me.organization && (
            <p className={styles.welcomeText}>
              {me.organization.kind === "individual"
                ? "Su despacho independiente"
                : `${me.organization.name}, ${ROLE_LABELS[me.organization.role]}`}
            </p>
          )}
        </div>
        {me.organization &&
          (canCreate && me.email_verified ? (
            <ButtonLink to={ROUTES.newCase} size="sm">
              <MasIcon size={16} aria-hidden="true" />
              Abrir un caso
            </ButtonLink>
          ) : leadsFirm ? (
            <ButtonLink to={ROUTES.members} size="sm">
              <UsuarioAgregarIcon size={16} aria-hidden="true" />
              Invitar a su equipo
            </ButtonLink>
          ) : (
            <ButtonLink
              to={ROUTES.cases}
              size="sm"
              variant={me.email_verified ? "primary" : "secondary"}
            >
              <CarpetaAbiertaIcon size={16} aria-hidden="true" />
              {canCreate ? "Ver mis casos" : "Ver mis casos asignados"}
            </ButtonLink>
          ))}
      </header>

      {!me.email_verified && (
        <section className={styles.verify} aria-labelledby="titulo-verificar">
          <h2 id="titulo-verificar" className={styles.verifyTitle}>
            Verifique su correo
          </h2>
          <p className={styles.note}>
            Abra el enlace que le enviamos al crear la cuenta. Hasta entonces no
            podrá abrir casos. Si el enlace venció o no le llegó, pida uno
            nuevo.
          </p>
          <div className={styles.resend}>
            <ResendVerification email={me.email} />
          </div>
        </section>
      )}

      {me.organization && (
        <>
          <PlanStatusNotice subscription={me.subscription} canPay={canPay} />

          {canCreate && me.email_verified && (
            <FirstSteps
              totals={caseTotals}
              canManageTeam={managesTeam(me.organization?.role)}
              latestCaseId={recentItems?.[0]?.id}
            />
          )}

          <section
            ref={overviewRef}
            className={styles.overview}
            aria-label="Resumen de sus casos"
            aria-busy={totals.isFetching}
            tabIndex={-1}
          >
            <StatTile
              icon={CarpetaAbiertaIcon}
              label="Casos abiertos"
              value={
                caseTotals?.open ??
                (totals.isPending ? "Cargando" : "No disponible")
              }
            />
            <StatTile
              icon={DiscoIcon}
              label="En archivo histórico"
              value={
                caseTotals?.closed ??
                (totals.isPending ? "Cargando" : "No disponible")
              }
            />
            <StatTile
              icon={RelojIcon}
              label="Pruebas por sellar"
              value={
                caseTotals?.pending_stamps ??
                (totals.isPending ? "Cargando" : "No disponible")
              }
              note={
                caseTotals && caseTotals.pending_stamps > 0
                  ? "Pruebas que esperan su sello de tiempo."
                  : undefined
              }
            />
            <StatTile
              icon={HuellaIcon}
              label="Movimientos registrados"
              value={
                caseTotals?.custody_events ??
                (totals.isPending ? "Cargando" : "No disponible")
              }
            />
          </section>
          {totals.isError && (
            <div className={styles.retry}>
              <p role="status" className={styles.note}>
                No pudimos cargar el resumen. Puede seguir trabajando desde la
                lista de casos.
              </p>
              <Button
                variant="secondary"
                size="sm"
                busy={totals.isFetching}
                onClick={() => {
                  overviewRef.current?.focus();
                  void totals.refetch();
                }}
              >
                Reintentar resumen
              </Button>
            </div>
          )}

          {managesOrganization(me.organization?.role) && (
            <OrganizationHealthPanel />
          )}

          <TaskInbox me={me} />

          <Panel title="Actividad reciente" titleRef={activityRef}>
            {recent.isPending && (
              <p role="status">Cargando la actividad reciente</p>
            )}
            {recent.isError && (
              <div className={styles.retry}>
                <p role="status" className={styles.note}>
                  No pudimos cargar la actividad reciente.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  busy={recent.isFetching}
                  onClick={() => {
                    activityRef.current?.focus();
                    void recent.refetch();
                  }}
                >
                  Reintentar actividad
                </Button>
              </div>
            )}
            {recentItems && recentItems.length === 0 && (
              <EmptyState
                compact
                title={
                  canCreate
                    ? "Todavía no hay casos"
                    : leadsFirm
                      ? "Arme su equipo"
                      : "Nada asignado por ahora"
                }
                description={
                  canCreate
                    ? "Abra el primero y empiece a reunir el contexto de su equipo."
                    : leadsFirm
                      ? "En una firma, los casos los abren sus abogados. Invítelos y aquí verá lo que van haciendo."
                      : "Cuando le asignen un caso, su actividad aparecerá aquí."
                }
              />
            )}
            {recentItems && recentItems.length > 0 && (
              <ul className={styles.activity}>
                {recentItems.map((item: CaseSummaryOut) => (
                  <li key={item.id} className={styles.activityRow}>
                    <a
                      href={`${ROUTES.cases}/${item.id}`}
                      className={styles.activityLink}
                    >
                      <span className={styles.activityTitle}>{item.title}</span>
                      {item.last_event && (
                        <span className={styles.activityMeta}>
                          <StatusBadge
                            tone={toneForAction(item.last_event.action)}
                          >
                            {custodyActionLabel(item.last_event.action)}
                          </StatusBadge>
                          {item.last_event.actor_name && (
                            <span>por {item.last_event.actor_name}</span>
                          )}
                          <span>
                            {formatRecentActivity(item.last_activity_at)}
                          </span>
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}

      {!me.organization && (
        <p className={styles.note}>
          Su cuenta ya no pertenece a ninguna organización. Para volver a
          trabajar en una, pida a su propietario que lo invite de nuevo.
        </p>
      )}
    </div>
  );
}
