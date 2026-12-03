import {
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import fieldStyles from "./Field.module.css";
import styles from "./Select.module.css";
import { ChevronAbajoIcon, CirculoAlertaIcon } from "./icons.tsx";

type SelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "className" | "id" | "multiple"
> & {
  /** Etiqueta del selector, encima de él como en los campos de texto. */
  label: string;
  options: readonly { value: string; label: string }[];
  /** Ayuda fija bajo el selector. El error la reemplaza mientras exista. */
  help?: string;
  error?: string;
  ref?: Ref<HTMLSelectElement>;
  /** Ayuda dinámica bajo el selector, como lo que permite la opción elegida. */
  children?: ReactNode;
  /** Identificador de esa ayuda, para leerla junto con el selector. */
  describedBy?: string;
};

// Selector (CMP-UI-003): un select nativo con la misma forma de Field. El nativo da gratis el
// teclado, el lector de pantalla y la lista del sistema en el celular; sirve para pocas opciones
// fijas, como el rol de una invitación.
export function Select({
  label,
  options,
  help,
  error,
  ref,
  children,
  describedBy: extraDescription,
  ...selectProps
}: SelectProps) {
  const id = useId();
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [selectedLabel, setSelectedLabel] = useState("");
  const [truncated, setTruncated] = useState(false);
  const helpId = help && !error ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy =
    [extraDescription, helpId, errorId].filter(Boolean).join(" ") || undefined;

  useLayoutEffect(() => {
    setSelectedLabel(selectRef.current?.selectedOptions[0]?.text ?? "");
  }, [selectProps.value, selectProps.defaultValue, options]);

  useEffect(() => {
    const form = selectRef.current?.form;
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reset = () => {
      timer = setTimeout(() => {
        setSelectedLabel(selectRef.current?.selectedOptions[0]?.text ?? "");
      }, 0);
    };
    form.addEventListener("reset", reset);
    return () => {
      form.removeEventListener("reset", reset);
      clearTimeout(timer);
    };
  }, []);

  useLayoutEffect(() => {
    const select = selectRef.current;
    const measure = measureRef.current;
    if (!select || !measure) return;
    const update = () => {
      const style = getComputedStyle(select);
      const available =
        select.clientWidth -
        parseFloat(style.paddingLeft || "0") -
        parseFloat(style.paddingRight || "0");
      setTruncated(available > 0 && measure.offsetWidth > available);
    };
    update();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(select);
    observer?.observe(measure);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [selectedLabel]);

  return (
    <div className={fieldStyles.field}>
      <label htmlFor={id} className={fieldStyles.label}>
        {label}
      </label>
      <div
        className={fieldStyles.control}
        data-invalid={error ? "true" : undefined}
      >
        <select
          {...selectProps}
          ref={(node) => {
            selectRef.current = node;
            if (typeof ref === "function") ref(node);
            else if (ref) ref.current = node;
          }}
          id={id}
          className={`${fieldStyles.input} ${styles.select}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            setSelectedLabel(
              event.currentTarget.selectedOptions[0]?.text ?? "",
            );
            selectProps.onChange?.(event);
          }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronAbajoIcon
          className={styles.chevron}
          size={16}
          aria-hidden="true"
        />
      </div>
      <span className={styles.measureBox} aria-hidden="true">
        <span ref={measureRef} className={styles.measure}>
          {selectedLabel}
        </span>
      </span>
      {truncated && (
        <p className={styles.fullValue} aria-hidden="true">
          {selectedLabel}
        </p>
      )}
      {children}
      {error ? (
        <p id={errorId} className={fieldStyles.error}>
          <CirculoAlertaIcon size={14} aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : (
        help && (
          <p id={helpId} className={fieldStyles.help}>
            {help}
          </p>
        )
      )}
    </div>
  );
}
