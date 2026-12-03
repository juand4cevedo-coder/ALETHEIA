import type { ReactNode, Ref, RefObject } from "react";

import { useDismissible } from "../../features/workspace/dismissedNotices.ts";
import styles from "./Notice.module.css";
import {
  AdvertenciaIcon,
  CerrarIcon,
  CirculoAlertaIcon,
  CirculoVistoIcon,
  InfoIcon,
  type IconComponent,
} from "./icons.tsx";

type Tone = "info" | "success" | "warning" | "error";

const ICONS: Record<Tone, IconComponent> = {
  info: InfoIcon,
  success: CirculoVistoIcon,
  warning: AdvertenciaIcon,
  error: CirculoAlertaIcon,
};

type NoticeProps = {
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
  /** Se desactiva si otra región viva ya anuncia el mensaje. */
  announce?: boolean;
} & (
  | { tone: Tone; dismissId?: never; dismissFocusRef?: never }
  | {
      tone: "info";
      /** Identificador del aviso que se guarda al cerrarlo. */
      dismissId: string;
      /** Elemento que recibe el foco después de cerrar el aviso. */
      dismissFocusRef: RefObject<HTMLElement | null>;
    }
);

// Aviso en línea (CMP-UI-010). Los errores usan role alert y se anuncian de inmediato; lo demás
// usa role status, que el lector de pantalla lee sin interrumpir. El icono acompaña al texto,
// nunca lo reemplaza.
export function Notice({
  tone,
  children,
  ref,
  dismissId,
  dismissFocusRef,
  announce = true,
}: NoticeProps) {
  const Icon = ICONS[tone];
  const { visible, dismiss } = useDismissible(dismissId);
  if (!visible) return null;
  return (
    <div
      ref={ref}
      className={styles.notice}
      data-tone={tone}
      role={announce ? (tone === "error" ? "alert" : "status") : undefined}
      tabIndex={tone === "error" ? -1 : undefined}
    >
      <Icon size={16} aria-hidden="true" />
      <div className={styles.content}>{children}</div>
      {dismissId && (
        <button
          type="button"
          className={styles.dismiss}
          aria-label="Cerrar este aviso"
          title="Cerrar este aviso"
          onClick={({ currentTarget }) => {
            if (currentTarget.ownerDocument.activeElement === currentTarget) {
              dismissFocusRef.current?.focus();
            }
            dismiss();
          }}
        >
          <CerrarIcon size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
