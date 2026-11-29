// Fotografías del sitio. Va aparte de media.ts para que la portada, que solo usa fotos, no cargue
// también el código de las capturas del producto. Usa el mismo dominio de distribución.
const CDN = String(import.meta.env.VITE_CDN_URL ?? "").replace(/\/+$/, "");

/** Fotografías editoriales de Unsplash (licencia gratuita, créditos en docs/diseno/imagenes.md),
 * en WebP a 640, 1280, 1920 y 2560 px, este último para pantallas retina grandes. El navegador elige el ancho con srcset y sizes. */
export type Foto =
  | "equipo-portada"
  | "abogado-llamada"
  | "cliente"
  | "equipo"
  | "acuerdo"
  | "socio"
  | "despacho"
  | "firma"
  | "reunion"
  | "revision"
  | "expediente"
  | "biblioteca";

/** Versión de las fotografías: /media se guarda una semana en el navegador, así que al
 * regenerarlas (otro color, otra nitidez) se sube este número para que se pidan de nuevo. */
const VERSION_FOTOS = "?v=2";

function fotoUrl(foto: Foto, ancho: number): string {
  return `${CDN}/media/fotos/${foto}-${ancho}.webp${VERSION_FOTOS}`;
}

/** Punto de cada foto que nunca debe salir del cuadro, en porcentaje del ancho y del alto: el
 * borde superior de las caras y el centro del grupo. Con object-fit: cover, object-position
 * alinea ese punto de la foto con el mismo punto del recuadro, así que las cabezas no se cortan
 * aunque el recuadro sea mucho más ancho o más alto que la foto. Las fotos sin personas se
 * centran. Lo comprueba un barrido en el navegador (docs/diseno/imagenes.md).
 *
 * La regla vive en styles/fotos.css, sobre el atributo data-foto: así viene en el HTML
 * prerenderizado y la foto se ve bien encuadrada desde la primera pintura. Un estilo en línea no
 * serviría: la política de seguridad de contenidos no admite estilos en el HTML. Una prueba
 * comprueba que el CSS diga lo mismo que esta tabla. */
export const FOCO: Readonly<Record<Foto, string>> = {
  "equipo-portada": "32% 6%",
  "abogado-llamada": "59% 4%",
  cliente: "58% 14%",
  equipo: "43% 0%",
  acuerdo: "33% 8%",
  socio: "27% 24%",
  despacho: "53% 10%",
  firma: "49% 7%",
  reunion: "35% 12%",
  revision: "50% 50%",
  expediente: "50% 4%",
  biblioteca: "50% 50%",
};

/** Fotos con una versión más grande que 2560 px: las que van de fondo en un panel alto, que en
 * una pantalla de 2× se dibujan a más de 3000 px. Las demás no la necesitan. */
const ANCHO_EXTRA: Partial<Record<Foto, number>> = {
  "abogado-llamada": 3800,
  reunion: 3800,
};

/** Atributos de una fotografía responsive. `sizes` dice cuánto ocupa en pantalla: con
 * object-fit: cover, el ancho al que se dibuja la foto, que puede ser mayor que el recuadro. */
export function fotoProps(
  foto: Foto,
  sizes: string,
): {
  src: string;
  srcSet: string;
  sizes: string;
  "data-foto": Foto;
} {
  return {
    src: fotoUrl(foto, 1280),
    srcSet: [
      640,
      1280,
      1920,
      2560,
      ...(ANCHO_EXTRA[foto] ? [ANCHO_EXTRA[foto]] : []),
    ]
      .map((ancho) => `${fotoUrl(foto, ancho)} ${ancho}w`)
      .join(", "),
    sizes,
    "data-foto": foto,
  };
}
