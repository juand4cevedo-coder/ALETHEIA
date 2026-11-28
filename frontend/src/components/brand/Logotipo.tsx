import { LOGOTIPO_ANCHO } from "../../brand/logotipo.ts";
import styles from "./Logotipo.module.css";

/** El logotipo de ALETHEIA: la palabra en Bodoni Moda convertida en contornos
 * (public/brand/logotipo.svg). Se pinta con una máscara, así toma el color del texto que lo
 * rodea, no depende de que cargue la fuente y sus trazos no pesan en el JavaScript de la
 * portada. Es decorativo: el enlace o el encabezado que lo contiene lleva el nombre accesible.
 * `alto` es la caja completa; la mayúscula ocupa 20 de sus 26 unidades. */
export function Logotipo({ alto = 15 }: { alto?: number }) {
  return (
    <span
      className={styles.logotipo}
      style={{ height: alto, width: (alto * LOGOTIPO_ANCHO) / 26 }}
      aria-hidden="true"
    />
  );
}
