import styles from "./BrandMark.module.css";

// La lechuza de ALETHEIA en el modo de color vigente: burdeos en el claro y marfil en el
// oscuro, donde el burdeos se perdería sobre el fondo casi negro. El cambio de
// archivo lo hace el CSS (BrandMark.module.css), sin código: la portada no paga por él.
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <img
      className={styles.mark}
      src="/brand/symbol-dark.svg?v=6"
      alt=""
      width={size}
      height={size}
    />
  );
}
