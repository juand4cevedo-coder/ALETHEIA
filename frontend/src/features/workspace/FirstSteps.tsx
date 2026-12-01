import { useQuery } from "@tanstack/react-query";
import type { CaseTotalsOut } from "../../api/generated";
import { organizationHealthOptions } from "../../api/generated/@tanstack/react-query.gen.ts";
import { ButtonLink } from "../../components/ui/ButtonLink.tsx";
import { Panel } from "../../components/ui/Panel.tsx";
import { VistoIcon } from "../../components/ui/icons.tsx";
import { ROUTES } from "../../config/routes.ts";
import styles from "./FirstSteps.module.css";

type Step = {
  key: string;
  title: string;
  description: string;
  to: string;
  action: string;
  done: boolean;
};

type FirstStepsProps = {
  totals: CaseTotalsOut | undefined;
  /** Quien gestiona el equipo también tiene el paso de invitar. */
  canManageTeam: boolean;
  /** El caso más reciente: la primera prueba se sube ahí, sin buscarlo en la lista. */
  latestCaseId?: string;
};

// Primeros pasos: casi nadie lee una guía antes de usar un producto, así que el inicio enseña
// haciendo. Cada paso se marca solo, con los datos reales de la cuenta, y la lista desaparece
// cuando ya no hace falta. Los pasos van unidos por una línea: se leen como un recorrido, no
// como tres avisos sueltos.
export function FirstSteps({
  totals,
  canManageTeam,
  latestCaseId,
}: FirstStepsProps) {
  const health = useQuery({
    ...organizationHealthOptions(),
    enabled: canManageTeam,
  });
  if (!totals) return null;
  if (canManageTeam && health.isPending) return null;

  const steps: Step[] = [
    {
      key: "caso",
      title: "Abra su primer caso",
      description:
        "Un caso reúne las pruebas, las tareas y el equipo de un mismo asunto.",
      to: ROUTES.newCase,
      action: "Abrir un caso",
      done: totals.open + totals.closed > 0,
    },
    {
      key: "prueba",
      title: "Suba la primera prueba",
      description:
        "Queda guardada tal como llegó, con su huella y la hora exacta en que la recibió.",
      to: latestCaseId ? `${ROUTES.cases}/${latestCaseId}` : ROUTES.cases,
      action: latestCaseId ? "Subir la primera prueba" : "Ir a mis casos",
      done: totals.evidences > 0,
    },
  ];
  if (canManageTeam && typeof health.data?.seats_used === "number") {
    steps.push({
      key: "equipo",
      title: "Invite a quien trabaja con usted",
      description:
        "Cada persona entra con su propia cuenta y solo ve los casos a los que la asigne.",
      to: ROUTES.members,
      action: "Invitar",
      done: health.data.seats_used > 1,
    });
  }

  const completed = steps.filter((step) => step.done).length;
  if (completed === steps.length) return null;
  // El siguiente paso es el primero sin hacer: solo ese lleva su acción.
  const next = steps.find((step) => !step.done)!;

  return (
    <Panel
      title="Primeros pasos"
      description={`${completed} de ${steps.length} listos.`}
    >
      <ol className={styles.steps}>
        {steps.map((step, index) => (
          <li
            key={step.key}
            className={styles.step}
            data-state={
              step.done ? "done" : step === next ? "current" : "pending"
            }
            aria-current={step === next ? "step" : undefined}
          >
            <span className={styles.marker} aria-hidden="true">
              {step.done ? <VistoIcon size={14} /> : index + 1}
            </span>
            <div className={styles.body}>
              <h3 className={styles.title}>
                {step.title}
                {step.done && <span className="visually-hidden"> (hecho)</span>}
              </h3>
              <p className={styles.description}>{step.description}</p>
              {step === next && (
                <span className={styles.action}>
                  <ButtonLink to={step.to} size="sm">
                    {step.action}
                  </ButtonLink>
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
