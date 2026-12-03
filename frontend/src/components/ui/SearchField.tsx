import { useId, useRef } from "react";

import { BuscarIcon, CerrarIcon } from "./icons.tsx";
import styles from "./SearchField.module.css";

type SearchFieldProps = {
  label: string;
  help: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  error?: string;
};

export function SearchField({
  label,
  help,
  value,
  onChange,
  maxLength,
  error,
}: SearchFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.control}>
        <BuscarIcon size={16} className={styles.icon} aria-hidden="true" />
        <input
          ref={input}
          id={id}
          type="search"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          // El navegador cuenta unidades UTF-16. La búsqueda valida caracteres Unicode.
          maxLength={maxLength * 2}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {value !== "" && (
          <button
            type="button"
            className={styles.clear}
            aria-label="Borrar búsqueda"
            onClick={() => {
              input.current?.focus();
              onChange("");
            }}
          >
            <CerrarIcon size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <p id={`${id}-help`} className={error ? styles.error : styles.help}>
        {error ?? help}
      </p>
    </div>
  );
}
