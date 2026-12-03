import type { ReactNode, Ref } from "react";

import styles from "./PageHeader.module.css";

type PageHeaderProps = {
  title: string;
  titleRef?: Ref<HTMLHeadingElement>;
  description?: ReactNode;
  actions?: ReactNode;
};

// Encabezado de pantalla del espacio de trabajo: título, apoyo y acciones.
export function PageHeader({
  title,
  titleRef,
  description,
  actions,
}: PageHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.text}>
        <h1
          className={styles.title}
          ref={titleRef}
          tabIndex={titleRef ? -1 : undefined}
        >
          {title}
        </h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
