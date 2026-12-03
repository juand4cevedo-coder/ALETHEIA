import { useId } from "react";

import styles from "./SegmentedControl.module.css";

type Option<T extends string> = { value: T; label: string };

// Control segmentado: elige una vista entre pocas opciones excluyentes (abiertas o resueltas,
// mensual o anual). Los radios nativos permiten cambiar de opción con las flechas.
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.control}>
      <legend className="visually-hidden">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className={styles.option}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
