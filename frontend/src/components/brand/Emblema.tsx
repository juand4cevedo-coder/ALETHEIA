import { useEffect, useId, useRef, useState } from "react";

import { LECHUZA, arco, marcas } from "../../brand/geometria.ts";
import styles from "./Emblema.module.css";
import { movimientoReducido } from "../../lib/preferencias.ts";

const C = 120;
const MARCAS = marcas(C, C, 95, 5, 10);
const [OJO_IZQUIERDO, OJO_DERECHO] = LECHUZA.ojos;

/** El sello completo: los anillos con las 64 marcas de la huella, la leyenda y la lechuza al
 * centro. Al entrar en pantalla se dibuja trazo por trazo, una sola vez: los anillos, las marcas
 * una tras otra, los ojos, y al final la ceja, el pico y la pupila de latón. Con movimiento
 * reducido aparece completo. Es decorativo salvo que se le pase `titulo`. */
export function Emblema({
  tamano = 240,
  titulo,
  leyenda = true,
}: {
  tamano?: number;
  titulo?: string;
  leyenda?: boolean;
}) {
  const id = useId();
  const ref = useRef<SVGSVGElement>(null);
  // Espera a entrar en pantalla solo si hay con qué observarlo y el movimiento está permitido.
  const [dibujo, setDibujo] = useState<"listo" | "espera" | "dibuja">(() =>
    typeof IntersectionObserver !== "undefined" && !movimientoReducido()
      ? "espera"
      : "listo",
  );
  useEffect(() => {
    const el = ref.current;
    if (!el || dibujo !== "espera") return;
    const observador = new IntersectionObserver(
      ([entrada]) => {
        if (entrada?.isIntersecting) {
          setDibujo("dibuja");
          observador.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observador.observe(el);
    return () => observador.disconnect();
  }, [dibujo]);
  return (
    <svg
      ref={ref}
      data-dibujo={dibujo}
      className={styles.emblema}
      viewBox="0 0 240 240"
      width={tamano}
      height={tamano}
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
      focusable="false"
    >
      <defs>
        <path id={`${id}-arriba`} d={arco(C, C, 106, true)} />
        <path id={`${id}-abajo`} d={arco(C, C, 110, false)} />
      </defs>
      <g className={styles.tinta}>
        <circle
          className={styles.trazo}
          cx={C}
          cy={C}
          r={117}
          pathLength={1}
          strokeWidth={1.6}
        />
        <circle
          className={styles.trazo}
          cx={C}
          cy={C}
          r={99}
          pathLength={1}
          strokeWidth={1}
        />
        <g className={styles.marcas}>
          {MARCAS.map((m, i) => (
            <path
              key={i}
              d={m.d}
              strokeWidth={m.larga ? 1.8 : 1}
              style={{ ["--i" as string]: i }}
            />
          ))}
        </g>
        <circle
          className={styles.trazo}
          cx={C}
          cy={C}
          r={80}
          pathLength={1}
          strokeWidth={1}
        />
      </g>
      {/* La lechuza, en su retícula de 64, ocupa el círculo interior. */}
      <g transform="translate(70 70) scale(1.5625)">
        <path className={styles.relleno} d={LECHUZA.ceja} />
        {LECHUZA.ojos.map((o, i) => (
          <circle
            key={i}
            className={`${styles.tinta} ${styles.trazo}`}
            cx={o.cx}
            cy={o.cy}
            r={LECHUZA.radioOjo}
            pathLength={1}
            strokeWidth={LECHUZA.grosor}
            style={{ ["--i" as string]: 4 + i }}
          />
        ))}
        <circle
          className={styles.relleno}
          cx={OJO_IZQUIERDO.cx}
          cy={OJO_IZQUIERDO.cy}
          r={LECHUZA.radioPupila}
        />
        <path className={styles.relleno} d={LECHUZA.pico} />
        <circle
          className={styles.pupila}
          cx={OJO_DERECHO.cx}
          cy={OJO_DERECHO.cy}
          r={LECHUZA.radioPupila}
        />
      </g>
      {leyenda && (
        <g className={styles.leyenda}>
          <text>
            <textPath
              href={`#${id}-arriba`}
              startOffset="50%"
              textAnchor="middle"
            >
              ALETHEIA
            </textPath>
          </text>
          <text>
            <textPath
              href={`#${id}-abajo`}
              startOffset="50%"
              textAnchor="middle"
            >
              HUELLA, SELLO Y CUSTODIA
            </textPath>
          </text>
        </g>
      )}
    </svg>
  );
}
