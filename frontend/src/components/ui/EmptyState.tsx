import type { ReactNode } from "react";

import styles from "./EmptyState.module.css";

type EmptyStateProps = {
  title: string;
  description: ReactNode;
  actions?: ReactNode;
  /** Panel lateral opcional, por ejemplo una vista previa de lo que aparecerá aquí. */
  aside?: ReactNode;
  /** Dentro de un panel que ya tiene su título: el vacío es un renglón más del panel, con un
   * título de tercer nivel y del tamaño del texto, no el gran título de una pantalla vacía. */
  compact?: boolean;
};

// Pantalla vacía: explica qué falta y ofrece el primer paso; el panel lateral es opcional.
export function EmptyState({
  title,
  description,
  actions,
  aside,
  compact = false,
}: EmptyStateProps) {
  const Heading = compact ? "h3" : "h2";
  return (
    <section
      className={styles.empty}
      data-aside={aside ? "true" : undefined}
      data-compact={compact || undefined}
    >
      <div className={styles.text}>
        <Heading className={styles.title}>{title}</Heading>
        <p className={styles.description}>{description}</p>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {aside && <div className={styles.aside}>{aside}</div>}
    </section>
  );
}
