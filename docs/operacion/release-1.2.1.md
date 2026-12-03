# Aletheia 1.2.1

**Estado:** publicada en producción el 3 de diciembre de 2026 mediante la etiqueta firmada `v1.2.1`.

## Cambios

- Las exportaciones, solicitudes de soporte, cargas de evidencias y documentos del portal aceptan claves opcionales de idempotencia. Los reintentos con el mismo contenido recuperan el resultado existente; los cambios incompatibles en la solicitud generan conflicto.
- Los borradores de varios formularios se conservan durante fallos de red y reautenticación, aislados por cuenta, caso u organización según el flujo.
- Se ajustan contraste, foco y navegación en acceso, casos, calendario, pagos y portal. Las secciones `Reveal` aparecen al recibir foco y centran el control dentro del viewport.
- Se actualizan los contratos de API y cliente, el manejo de respuestas de pago y JSON, las cabeceras de caché y el flujo de conexión a KMS durante exportaciones.

## Migraciones al desplegar

Aplicar en orden, después de la versión 0072:

- **0073:** clave de idempotencia en exportaciones.
- **0074:** clave de idempotencia en solicitudes de soporte.
- **0075:** clave de idempotencia en cargas de evidencias.
- **0076:** clave de idempotencia en documentos del portal.

CI comprobó las migraciones de ida y vuelta para el commit de la candidata. No se han aplicado en producción.

## Verificación de la candidata

El commit `1892f218a452f772305dd974d53db5223418db7d` pasó CI y CodeQL en la PR #314. En `develop`, el merge `f983691a66fce637de4881b5aa05a3857a8a7034` volvió a pasar CI y CodeQL. La etiqueta firmada `v1.2.1` apunta a ese merge. Pasaron las pruebas backend y frontend, migraciones de ida y vuelta, auditorías de dependencias, formato, lint, tipos y construcción de las imágenes de producción.

En la compilación local, axe-core revisó 320 estados de 40 rutas públicas, dos temas y cuatro anchos (320, 390, 834 y 1.440 px); las secciones `Reveal` y los acordeones estaban abiertos. El barrido no encontró infracciones automáticas, desbordes horizontales ni objetivos accionables menores de 44 × 44 px; los enlaces dentro de texto se trataron conforme a la excepción de WCAG 2.5.5. Axe dejó 474 resultados incompletos de contraste (17.638 instancias de elementos distribuidas en 264 selectores). Son verificaciones que la herramienta no pudo resolver, no fallas confirmadas. La clasificación de los elementos incompletos encontró 183 pares únicos con fondo sólido; ninguno quedó por debajo de 7:1 y el mínimo fue 7,57:1. A 320 px, una revisión aislada midió 113 pares con fondo sólido; el mínimo fue 8,01:1. Los 12 pares sobre el degradado de las cabeceras legales usan texto y fondos de los mismos tokens, ahora cubiertos en ambos temas por pruebas del peor caso. La medición directa de 48 etiquetas de fecha y responsable en las cuatro políticas, tres anchos y ambos temas dio un mínimo de 7,199:1. La primera captura de página completa no se acepta como evidencia: en páginas largas alteró los fondos de secciones fuera del área visible. Los estados interactivos siguen pendientes; no se declara conformidad global AAA.

Con una sesión y respuestas de API simuladas según los contratos y fixtures del proyecto, axe revisó 21 rutas internas en 84 estados (dos temas, dos anchos). No encontró infracciones automáticas ni desbordes; las 21 rutas cargaron sus pantallas y encabezados. La medición complementaria encontró 43 pares únicos con fondo sólido; el mínimo fue 7,54:1. Una nueva prueba verifica el punto más claro del degradado de panel en ambos temas. La revisión de objetivos táctiles recorrió las 21 rutas en 126 estados (dos temas, tres anchos): no encontró objetivos accionables menores de 44 × 44 px. Para radios y casillas se midió el área de la etiqueta; se excluyeron enlaces en línea, contemplados como excepción en WCAG. Estas comprobaciones no validan datos reales ni los procesos autenticados completos.

En las 40 rutas prerenderizadas, una revisión semántica no encontró enlaces sin nombre, enlaces con texto genérico, saltos en la jerarquía de encabezados ni páginas con más o menos de un H1.

También se probaron nueve rutas públicas dinámicas en 54 estados, con tokens de muestra y respuestas de error simuladas para los servicios externos. Axe no encontró infracciones ni desbordes y todas mostraron un encabezado principal. Esto cubre los estados sin token válido; no sustituye los flujos con enlaces reales.

La prueba de tokens compara enlaces, estados y el texto de integridad con las superficies menta y salvia en ambos temas. Pasaron los pares definidos; el mínimo de enlaces y estados fue 7,151:1 en claro y 7,321:1 en oscuro. Esta comprobación protege la paleta y no reemplaza la medición de cada componente.

En Edge se recorrieron 3.200 pasos de Tab en 80 vistas de esas 40 rutas, en modo claro y oscuro a 390 × 844 px. No se encontraron controles enfocados sin indicador visible, dentro de `Reveal` ocultos o fuera del viewport, ni desbordes horizontales. Las 80 vistas respondieron HTTP 200. La API de desarrollo respondió `status=ok` y `database=ok`; la base local quedó en la migración `0076`. El JavaScript inicial midió 118,79 kB gzip, con un límite de 125 kB.

En el frontend conectado a la API local, axe-core revisó las pantallas iniciales de ingreso y registro en 12 estados (dos temas y tres anchos), sin infracciones ni desbordes. No hubo errores de consola. Quedaron 14 comprobaciones de contraste incompletas; no se enviaron formularios ni se probaron credenciales reales.

El flujo `Publicar` #90 desplegó la etiqueta firmada `v1.2.1` el 3 de diciembre. Terminaron correctamente la validación de etiqueta, la publicación de las imágenes, el despliegue por SSM y la prueba de humo externa; no fue necesaria la reversión. Después, la portada respondió HTTP 200, `/api/v1/health` devolvió `status=ok` y `database=ok`, y el nombre del bundle JavaScript coincidió con el build local del mismo commit. La prueba de humo comprobó cabeceras de seguridad, redirecciones, salud de API, contenido público prerenderizado, rutas de error, restricciones de origen, caché y compresión.

## Seguimiento posterior a la publicación

- Probar con una expiración real de sesión y reautenticación los borradores de los flujos afectados.
- Resolver mediante medición las comprobaciones de contraste que axe dejó incompletas y probar con tecnologías de asistencia. Las comprobaciones automáticas y de teclado no demuestran conformidad global con WCAG 2.2 AAA.
- Validar el checkout de Wompi y S3 en producción cuando haya credenciales y entorno aprobados.
- Completar las revisiones jurídica y de seguridad correspondientes.
- Sincronizar después la documentación de versión en Drive y la guía de sustentación.

La [PR #314](https://github.com/juand4cevedo-coder/ALETHEIA/pull/314) quedó integrada en `develop`.
