import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { retryEvidenceTimestampMutation } from "../../api/generated/@tanstack/react-query.gen.ts";
import { Button } from "../../components/ui/Button.tsx";
import { buttonClassName } from "../../components/ui/buttonStyles.ts";
import { Notice } from "../../components/ui/Notice.tsx";
import { Panel } from "../../components/ui/Panel.tsx";
import { StatusBadge } from "../../components/ui/StatusBadge.tsx";
import { apiProblem } from "../auth/apiProblem.ts";
import { formatColombiaTime } from "./dates.ts";
import styles from "./TimestampPanel.module.css";

type Props = {
  caseId: string;
  evidenceId: string;
  sha256: string;
  status: "pending" | "stamped" | "failed";
  time: string | null;
  authority: string | null | undefined;
  /** Quién puede pedir otra vez un sello fallido: quien sube evidencia. */
  canRetry: boolean;
  onChanged: () => void;
};

// Sello de tiempo RFC 3161 de una evidencia (HU-020): cuándo se obtuvo y quién lo firmó, cómo
// comprobarlo sin ALETHEIA, y pedirlo otra vez si falló.
export function TimestampPanel({
  caseId,
  evidenceId,
  sha256,
  status,
  time,
  authority,
  canRetry,
  onChanged,
}: Props) {
  const queryClient = useQueryClient();
  const statusRef = useRef<HTMLDivElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const retry = useMutation({
    ...retryEvidenceTimestampMutation(),
    onSuccess: async () => {
      if (document.activeElement === retryButton.current) {
        statusRef.current?.focus();
      }
      onChanged();
      await queryClient.invalidateQueries();
    },
  });
  const tsr = `/api/v1/cases/${caseId}/evidences/${evidenceId}/timestamp`;

  return (
    <Panel
      title="Sello de tiempo"
      description="Prueba, firmada por una autoridad externa, de que esta huella existía en esa fecha."
    >
      <div className={styles.stack}>
        <div ref={statusRef} role="status" tabIndex={-1}>
          {status === "pending" && (
            <StatusBadge tone="pending">Sello pendiente</StatusBadge>
          )}
          {status === "stamped" && (
            <StatusBadge tone="ok">Sello obtenido</StatusBadge>
          )}
          {status === "failed" && (
            <StatusBadge tone="error">Sello fallido</StatusBadge>
          )}
        </div>
        {status === "pending" && (
          <p>
            Estamos pidiendo el sello a la autoridad. Suele llegar en unos
            minutos. Puede volver a abrir esta pantalla para ver el estado.
          </p>
        )}
        {status === "stamped" && (
          <>
            <p>
              {time ? (
                <>
                  Sellado el{" "}
                  <time dateTime={time}>
                    {formatColombiaTime(time, { seconds: true })}
                  </time>
                </>
              ) : (
                "Sellado"
              )}
              {authority ? ` por ${authority}.` : "."}
            </p>
            <div>
              <a
                href={tsr}
                download
                className={buttonClassName({
                  variant: "secondary",
                  size: "sm",
                })}
              >
                Descargar el sello (.tsr)
              </a>
            </div>
            <details>
              <summary>Cómo verificarlo sin ALETHEIA</summary>
              <p>
                Guarde copias del original y del sello con los nombres{" "}
                <code>archivo-original</code> y <code>sello.tsr</code>. Guarde
                el certificado publicado por la autoridad como{" "}
                <code>autoridad.pem</code> y ejecute el comando en esa carpeta.
              </p>
              <pre translate="no" tabIndex={0}>
                {
                  "openssl ts -verify -data archivo-original -in sello.tsr -CAfile autoridad.pem"
                }
              </pre>
              <p>
                La huella SHA-256 del archivo, para cotejar el sello, es{" "}
                <code translate="no">{sha256}</code>.
              </p>
            </details>
          </>
        )}
        {status === "failed" && (
          <>
            <p>
              La autoridad no concedió un sello válido para esta huella. La
              evidencia y su cadena de custodia siguen intactas; solo falta este
              sello.
            </p>
            {canRetry && (
              <div>
                <Button
                  ref={retryButton}
                  size="sm"
                  busy={retry.isPending}
                  keepFocusWhileBusy
                  onClick={() =>
                    retry.mutate({
                      path: { case_id: caseId, evidence_id: evidenceId },
                    })
                  }
                >
                  Pedir el sello otra vez
                </Button>
              </div>
            )}
            {retry.isError && (
              <Notice tone="error">
                <p>
                  {apiProblem(retry.error).detail ??
                    "No pudimos pedir el sello. Inténtelo de nuevo."}
                </p>
              </Notice>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
