import { useRef } from "react";
import { Link } from "react-router";

import { inspectSharedEvidence } from "../api/generated";
import { Button } from "../components/ui/Button.tsx";
import { Hash } from "../components/ui/Hash.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { ROUTES } from "../config/routes.ts";
import { pageTitle } from "../config/site.ts";
import { useDownloadLink } from "../features/auth/useDownloadLink.ts";
import { formatBytes } from "../features/billing/format.ts";
import styles from "./ExportDownloadPage.module.css";

async function inspect(token: string, signal: AbortSignal) {
  const { data } = await inspectSharedEvidence({
    body: { token },
    signal,
    throwOnError: true,
  });
  return data;
}

export function SharedEvidencePage() {
  const { state, token, retry } = useDownloadLink(inspect);
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <div className={styles.page}>
      <title>{pageTitle("Descargar evidencia")}</title>
      <meta name="robots" content="noindex" />
      <div className={styles.card}>
        <h1 ref={heading} tabIndex={-1}>
          Descargar evidencia
        </h1>
        <p
          role="status"
          className={state.kind === "checking" ? undefined : "visually-hidden"}
        >
          {state.kind === "checking"
            ? "Comprobando el enlace."
            : state.kind === "ready"
              ? "El archivo está listo para descargar."
              : ""}
        </p>
        {state.kind === "expired" && (
          <Notice tone="info">
            <p>
              Este enlace no existe, ya venció o fue revocado. Pídale a quien se
              lo envió que genere uno nuevo.
            </p>
          </Notice>
        )}
        {state.kind === "error" && (
          <Notice tone="error">
            <p>No pudimos comprobar el enlace.</p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                heading.current?.focus();
                retry();
              }}
            >
              Intentar de nuevo
            </Button>
          </Notice>
        )}
        {state.kind === "ready" && token && (
          <>
            <p>
              <strong>{state.info.filename}</strong>,{" "}
              {formatBytes(state.info.size_bytes)}. El enlace está vigente hasta
              el{" "}
              <time dateTime={state.info.expires_at}>
                {new Intl.DateTimeFormat("es-CO", {
                  dateStyle: "long",
                  timeStyle: "short",
                  timeZone: "America/Bogota",
                }).format(new Date(state.info.expires_at))}
              </time>
              .
            </p>
            <form
              action="/api/v1/shared-evidence/download"
              method="post"
              className={styles.form}
            >
              <input type="hidden" name="token" value={token} />
              <Button type="submit">Descargar el archivo</Button>
            </form>
            <p className={styles.scope}>
              Antes de entregarlo, ALETHEIA comprueba el archivo contra su
              huella SHA-256. Puede verificarlo usted también con esta huella:
            </p>
            <Hash value={state.info.sha256} variant="full" />
            <p className={styles.scope}>
              Esta descarga queda registrada en la cadena de custodia del caso.
            </p>
          </>
        )}
        <Link className={styles.back} to={ROUTES.home}>
          Ir al inicio
        </Link>
      </div>
    </div>
  );
}
