import styles from "./BrandMark.module.css";

// La lechuza de ALETHEIA en el modo de color vigente: esmeralda en el claro y verde menta en el
// oscuro, donde el esmeralda se perdería sobre el fondo verde noche. El cambio de
// archivo lo hace el CSS (BrandMark.module.css), sin código: la portada no paga por él.
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <img
      className={styles.mark}
      src="/brand/symbol-dark.svg?v=7"
      alt=""
      width={size}
      height={size}
    />
  );
}
