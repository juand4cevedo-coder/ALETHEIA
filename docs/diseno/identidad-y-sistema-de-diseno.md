# Identidad y sistema de diseño

| Campo | Contenido |
| --- | --- |
| Estado | Vigente desde la versión 0.54.0, 28 de noviembre de 2026 |
| Decisión | [ADR-064](../adr/adr-064.md), que reemplaza a [ADR-060](../adr/adr-060.md) |
| Imágenes | [Imágenes del producto](imagenes.md) |

## Color

Los valores viven en `frontend/src/styles/tokens.css`, la única fuente de la paleta. El sitio público, el acceso y el espacio de trabajo la heredan. La prueba `tokens.test.ts` comprueba las variables y exige 7:1 para los pares de texto y superficies que enumera. Otros usos, incluidos los textos sobre fondos de marca en modo oscuro, necesitan verificarse por separado.

| Token | Claro | Oscuro | Uso |
| --- | --- | --- | --- |
| `--paper` | `#F7F6F0` | `#13241E` | Lienzo: marfil claro; en el oscuro, verde bosque que no llega al negro |
| `--paper-raised` | `#FFFFFF` | `#1D3029` | Tarjetas, paneles y campos, un escalón por encima del lienzo |
| `--paper-sunken` | `#ECEEE6` | `#182A23` | Superficies hundidas y secundarias |
| `--canvas-app` | `#F2F4EE` | `#0F1D18` | Lienzo del espacio de trabajo |
| `--ink-900` | `#07573E` | `#0E7D5B` | Esmeralda: marca y acción principal |
| `--ink-700` | `#064A35` | `#0B6A4D` | Esmeralda profundo para otras superficies de marca |
| `--action-fill`, `--action-fill-hover` | `#07573E`, `#064A35` | `#07573E`, `#064A35` | Relleno del botón principal y su estado al apuntarlo |
| `--brand-text`, `--ink-500`, `--brass-600` | `#0B5641` | `#74DEB6` | Esmeralda para enlaces y otros textos de marca |
| `--seal`, `--seal-line` | `#86610F`, `#E3C98C` | `#E0C070`, `#D6B370` | Oro: solo donde hay sello, custodia o algo de valor |
| `--seal-strong` | `#624609` | `#ECD193` | Texto dorado sobre papel y fichas de fundamento legal |
| `--wash-menta`, `--wash-oro`, `--wash-salvia` | `#DFF0E7`, `#F5ECD5`, `#E6EEDD` | `#1A3D32`, `#2B2C19`, `#1D3529` | Ambientes de color de cada sección |
| `--text`, `--text-2`, `--text-3` | `#13201B`, `#3E4D46`, `#36433C` | `#F1F7F3`, `#CFE0D8`, `#BFD0C8` | Texto sobre las superficies principales |
| `--ok`, `--warn`, `--err` | `#17563A`, `#69420E`, `#922125` | `#90DCB3`, `#EFC782`, `#FFBBC0` | Estados, siempre acompañados de texto |

La psicología del color es deliberada. El esmeralda es el color de la calma, el equilibrio y la confianza, y casi ningún programa jurídico lo usa; el oro dice que lo guardado tiene valor; el marfil cansa menos que el blanco. Cada sección de la portada toma su ambiente (menta, oro o salvia) con degradados lineales que nacen y terminan en el papel, así la página cambia de tono sin cortes. No se usan halos ni degradados radiales.

## Tipografía

| Familia | Uso |
| --- | --- |
| Bodoni Moda | Títulos, cifras, precios y números de apartados, con tamaño óptico |
| Schibsted Grotesk | Interfaz, texto corrido, formularios y navegación |
| Geist Mono | Radicados, huellas, números de comprobante y valores técnicos |

El texto se dibuja con interletraje, tamaño óptico y `font-synthesis: none`, para que el navegador nunca imite una negrita o una cursiva. Las cifras son proporcionales: en Schibsted Grotesk la variante tabular también ensancha la coma y el punto. Las tres fuentes se alojan con el producto en subconjunto latino, con respaldos de métricas calculadas para que la página no salte al cargarlas.

## Marca

El símbolo es la lechuza de Atenea, que presidió el primer juicio con jurado del mito griego, en el Areópago: una ceja en V que termina en dos penachos y baja hasta el pico, dos ojos en anillo y una sola pupila de oro. Toda la geometría sale de `frontend/src/brand/geometria.ts`, y `frontend/scripts/marca.mjs` genera los archivos. El logotipo es la palabra ALETHEIA en Bodoni Moda convertida en contornos por `frontend/scripts/logotipo.py`; se pinta con una máscara CSS, así toma el color del texto y no suma JavaScript.

| Versión | Dónde va | Archivo |
| --- | --- | --- |
| Sello (la lechuza en el anillo de 64 marcas de la huella) | Portada del ingreso, imágenes para compartir | `public/brand/emblema.svg`, `emblema-oscuro.svg` |
| Símbolo | Menú y encabezado: esmeralda en el claro, menta en el oscuro, marfil sobre fotos | `public/brand/symbol-dark.svg`, `symbol-dark-mode.svg`, `symbol-white.svg` |
| Ícono | La lechuza marfil sobre esmeralda: favicon, íconos instalables y logo de los correos | `public/favicon.svg`, `favicon.png`, `favicon.ico`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `public/email/logo-claro.png` |
| Logotipo | Junto al símbolo en el menú y el pie | `public/brand/logotipo.svg` y componente `Logotipo` |

Los enlaces a íconos, al manifiesto y a la marca llevan `?v=7`; las capturas del producto, `?v=7`, y las fotografías, `?v=2`. Al cambiar un archivo con el mismo nombre se sube ese número, porque el navegador guarda `/brand` y `/media` una semana.

## Imágenes

Fotografía editorial de abogados en su trabajo y, al pie, una biblioteca antigua con bustos de mármol. Ninguna página repite foto. El detalle de cada foto, su autor y su licencia está en [Imágenes del producto](imagenes.md).

## Movimiento

| Elemento | Comportamiento |
| --- | --- |
| Portada | Un telón esmeralda se retira y el título sube detrás de una máscara; la foto se acerca despacio. Si la página llegó prerenderizada, las animaciones retoman el punto en que iban al montarse. |
| Secciones | Los títulos suben desde un borde, las imágenes se despliegan desde el centro y los rótulos trazan un filete de oro al entrar en pantalla. |
| Cinta de áreas del derecho | Se desplaza sola y se pausa al pasar el puntero (WCAG 2.2.2). |
| Botones y campos | El botón principal se llena de un esmeralda más profundo de izquierda a derecha; bajo el campo activo se dibuja una línea de marca. |
| Medallones | Al apuntar la fila o la tarjeta, el medallón se llena de esmeralda y el ícono gira apenas. |
| Espacio de trabajo | Las cifras de los indicadores suben desde una máscara al aparecer el panel. |
| Movimiento reducido | Con `prefers-reduced-motion` todo queda quieto, también si se pide con la página abierta. |

Todo el movimiento es CSS: no suma JavaScript a la carga inicial.

## Componentes

| Elemento | Aplicación |
| --- | --- |
| Menú del sitio | Píldora de vidrio que flota separada del borde; cada enlace traza un subrayado al apuntarlo. Incluye «Comprobar un archivo». |
| Botón | Primario, secundario, de texto o de peligro, planos, sin halo. |
| Campo | Etiqueta persistente que toma el color de la marca, línea bajo el campo activo, foco visible y error con una sacudida corta. |
| Medallón | Ícono en un anillo con punto de oro (`Medalla` e `IconTile`), en listas, indicadores y el índice legal. |
| Planes | Precio en Bodoni, sello de oro en el recomendado y tarjeta que se eleva al apuntarla. |
| Páginas legales | Encabezado con el ambiente de la marca, texto sobre una hoja con canto de oro y apartados numerados en Bodoni. |
| Acceso | Foto bajo un velo verde noche a la izquierda y el formulario a la derecha. El registro empieza por correo y contraseña; Google es la segunda opción. |
| Espacio de trabajo | Lienzo de menta a marfil, menú lateral de menta a salvia, bienvenida sobre una foto y cadena de custodia con canto de oro. |
| Correo | Una columna, franja esmeralda con filete de oro y logo de la lechuza. |
| Comprobante de pago | PDF A4 con Schibsted Grotesk, Bodoni Moda y Geist Mono incrustadas, la lechuza dibujada con trazos y los anillos del sello de fondo. |

## Verificación

- Recorrer con teclado la navegación, las acciones, los formularios y los diálogos.
- Revisar con Playwright y Microsoft Edge en escritorio (1440), tablet (834) y celular (390), en claro y en oscuro: contraste, controles sin nombre, desbordes, textos encimados y objetivos de menos de 24 px.
- Ejecutar `pnpm lint`, `pnpm test` y `pnpm build` en `frontend`. La carga inicial de JavaScript no pasa de 125 kB comprimidos y la de CSS de 36 kB.
