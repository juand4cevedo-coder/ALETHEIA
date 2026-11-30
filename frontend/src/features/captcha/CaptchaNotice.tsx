import { useEffect, useRef } from "react";

import { CirculoVistoIcon, CargandoIcon } from "../../components/ui/icons.tsx";
import type { CaptchaStatus } from "./useCaptcha.ts";
import styles from "./CaptchaNotice.module.css";

// Estado de la verificación de persona bajo el botón del formulario. No pide nada a la persona:
// solo cuenta que el navegador está comprobando, en una línea discreta que se anuncia una vez.
export function CaptchaNotice({
  status,
  onRetry,
}: {
  status: CaptchaStatus;
  onRetry: () => void;
}) {
  const messageRef = useRef<HTMLParagraphElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (restoreFocus.current && status !== "failed") {
      restoreFocus.current = false;
      messageRef.current?.focus();
    }
  }, [status]);

  return (
    <div className={styles.notice} data-status={status}>
      <p
        className={styles.message}
        role="status"
        ref={messageRef}
        tabIndex={-1}
      >
        {status === "solving" && (
          <>
            <CargandoIcon
              size={14}
              aria-hidden="true"
              className={styles.spin}
            />
            Comprobando en su navegador que es una persona
          </>
        )}
        {status === "ready" && (
          <>
            <CirculoVistoIcon size={14} aria-hidden="true" />
            Verificación lista. Sin cookies ni servicios externos.
          </>
        )}
        {status === "failed" && "No pudimos hacer la verificación."}
      </p>
      {status === "failed" && (
        <button
          type="button"
          className={styles.retry}
          onClick={() => {
            restoreFocus.current = true;
            onRetry();
          }}
        >
          Intentar de nuevo
        </button>
      )}
    </div>
  );
}
