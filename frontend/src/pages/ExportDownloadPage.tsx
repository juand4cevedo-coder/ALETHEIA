import { useRef } from "react";
import { Link } from "react-router";

import { inspectExport } from "../api/generated";
import { Button } from "../components/ui/Button.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { ROUTES } from "../config/routes.ts";
import { pageTitle } from "../config/site.ts";
import { useDownloadLink } from "../features/auth/useDownloadLink.ts";
import styles from "./ExportDownloadPage.module.css";

async function inspect(token: string, signal: AbortSignal) {
  const { data } = await inspectExport({
    body: { token },
    signal,
    throwOnError: true,
  });
  return data;
}

export function ExportDownloadPage() {
  const { state, token, retry } = useDownloadLink(inspect);
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <div className={styles.page}>
      <title>{pageTitle("Descargar paquete")}</title>
      <meta name="robots" content="noindex" />
      <div className={styles.card}>
        <h1 ref={heading} tabIndex={-1}>
          Descargar paquete
        </h1>
        <p
          role="status"
          className={state.kind === "checking" ? undefined : "visually-hidden"}
        >
          {state.kind === "checking"
            ? "Comprobando el enlace."
            : state.kind === "ready"
              ? "El paquete está listo para descargar."
              : ""}
        </p>
        {state.kind === "expired" && (
          <Notice tone="info">
            <p>
              Este enlace no existe o ya venció. Solicite un nuevo paquete desde
              el caso.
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
              El enlace está vigente hasta el{" "}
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
              action="/api/v1/exports/download"
              method="post"
              className={styles.form}
            >
              <input type="hidden" name="token" value={token} />
              <Button type="submit">Descargar ZIP</Button>
            </form>
            <p className={styles.scope}>
              El paquete permite comprobar huellas y cadena de custodia. Un
              sello de tiempo externo solo aparece cuando una autoridad lo haya
              emitido.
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
