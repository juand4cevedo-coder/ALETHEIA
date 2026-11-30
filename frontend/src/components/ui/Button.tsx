import type { ButtonHTMLAttributes, Ref } from "react";

import styles from "./Button.module.css";
import { buttonClassName, type ButtonStyleOptions } from "./buttonStyles.ts";
import { CargandoIcon } from "./icons.tsx";

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> &
  ButtonStyleOptions & {
    ref?: Ref<HTMLButtonElement>;
    /** Ocupa todo el ancho de su contenedor, como la acción principal de un formulario. */
    block?: boolean;
    /** La acción está en curso: el botón no responde y muestra que trabaja. */
    busy?: boolean;
    /** Mantiene el botón en la navegación mientras se completa la acción. */
    keepFocusWhileBusy?: boolean;
  };

// Botón de acción (CMP-UI-001). Para ir a otra página se usa ButtonLink.
export function Button({
  variant,
  size,
  block = false,
  busy = false,
  keepFocusWhileBusy = false,
  type = "button",
  children,
  disabled,
  onClick,
  ...buttonProps
}: ButtonProps) {
  const className = buttonClassName({ variant, size });
  const ariaDisabled =
    busy && keepFocusWhileBusy ? true : buttonProps["aria-disabled"];
  return (
    <button
      {...buttonProps}
      // Sin type explícito, un botón dentro de un formulario lo enviaría.
      type={type}
      className={block ? `${className} ${styles.block}` : className}
      disabled={disabled || (busy && !keepFocusWhileBusy)}
      aria-disabled={ariaDisabled}
      aria-busy={busy || undefined}
      onClick={(event) => {
        if (ariaDisabled === true || ariaDisabled === "true") {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    >
      {busy && (
        <CargandoIcon className={styles.spinner} size={16} aria-hidden="true" />
      )}
      {children}
    </button>
  );
}
