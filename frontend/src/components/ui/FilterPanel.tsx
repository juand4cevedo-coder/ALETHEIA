import { type ReactNode, useState } from "react";

import styles from "./FilterPanel.module.css";
import { ChevronAbajoIcon } from "./icons.tsx";
import { useMediaQuery } from "./useMediaQuery.ts";

type FilterPanelProps = {
  children: ReactNode;
  /** Cuántos filtros están aplicados; se muestra junto al título cuando el panel está cerrado. */
  active?: number;
  label?: string;
  collapsibleOnDesktop?: boolean;
};

// Filtros de una lista. En pantallas anchas están siempre a la vista; en el celular se pliegan
// tras un botón «Filtros» para que el primer pantallazo muestre los resultados y no una pila de
// campos. Es un elemento details nativo: el teclado y los lectores de pantalla lo entienden sin
// código adicional.
export function FilterPanel({
  children,
  active = 0,
  label = "Filtros",
  collapsibleOnDesktop = false,
}: FilterPanelProps) {
  const wide = useMediaQuery("(min-width: 700px)");
  const collapsible = !wide || collapsibleOnDesktop;
  const [opened, setOpened] = useState(false);
  return (
    <details
      className={styles.panel}
      data-collapsible={collapsibleOnDesktop || undefined}
      open={!collapsible || opened}
      onToggle={(event) => {
        if (collapsible) setOpened(event.currentTarget.open);
      }}
    >
      <summary className={styles.summary}>
        {label}
        {active > 0 && (
          <>
            <span className={styles.count} aria-hidden="true">
              {active}
            </span>
            <span className="visually-hidden">
              {active === 1
                ? "1 filtro aplicado"
                : `${active} filtros aplicados`}
            </span>
          </>
        )}
        <ChevronAbajoIcon
          size={16}
          className={styles.chevron}
          aria-hidden="true"
        />
      </summary>
      {children}
    </details>
  );
}
