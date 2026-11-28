import type { IconComponent } from "./icons.tsx";
import styles from "./Medalla.module.css";

/** Un ícono dentro de un medallón: anillo fino, un segundo anillo interior y un punto de latón,
 * el mismo lenguaje del sello de la marca. Cuando el elemento que lo contiene se apunta (la
 * fila de una lista, una tarjeta con la clase global `medalla-grupo`), el medallón se llena de
 * esmeralda y el ícono pasa a marfil. Es decorativo: el texto que lo acompaña dice lo mismo. */
export function Medalla({
  icono: Icono,
  tamano = 60,
}: {
  icono: IconComponent;
  tamano?: number;
}) {
  return (
    <span
      className={styles.medalla}
      style={{ width: tamano, height: tamano }}
      aria-hidden="true"
    >
      <Icono size={Math.round(tamano * 0.44)} />
    </span>
  );
}
