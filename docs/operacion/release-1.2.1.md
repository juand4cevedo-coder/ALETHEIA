# Aletheia 1.2.1

**Estado:** candidata de release. La versión 1.2.1 no está publicada.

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

El commit `61f089e2c3514da33549a993e54c76a6a94668ce` pasó CI y CodeQL. GitHub ejecutó 1.045 pruebas del backend en PostgreSQL aislado y 939 pruebas frontend en 113 archivos. También pasaron dependencias, imágenes, formato, lint, tipos y compilación.

En la compilación local, axe-core revisó 240 estados de 40 rutas públicas, dos temas y tres anchos, sin infracciones automáticas ni desbordes horizontales. Dejó 476 comprobaciones de contraste como incompletas. La medición complementaria por píxeles no fue concluyente en fondos superpuestos; estos resultados no acreditan conformidad AAA.

En Edge se recorrieron 3.200 pasos de Tab en 80 vistas de esas 40 rutas, en modo claro y oscuro a 390 × 844 px. No se encontraron controles enfocados sin indicador visible, dentro de `Reveal` ocultos o fuera del viewport, ni desbordes horizontales. Las 80 vistas respondieron HTTP 200. La API de desarrollo respondió `status=ok` y `database=ok`; la base local quedó en la migración `0076`. El JavaScript inicial midió 118,79 kB gzip, con un límite de 125 kB.

En el frontend conectado a la API local, axe-core revisó las pantallas iniciales de ingreso y registro en 12 estados (dos temas y tres anchos), sin infracciones ni desbordes. No hubo errores de consola. Quedaron 14 comprobaciones de contraste incompletas; no se enviaron formularios ni se probaron credenciales reales.

Las comprobaciones de producción del 3 de diciembre fueron consultas GET: las ocho rutas públicas respondieron HTTP 200 con CSP y HSTS, y el endpoint de salud devolvió `status=ok`, `database=ok`. No identifican la revisión desplegada ni prueban 1.2.1.

## Pendiente antes de publicar

- Probar con una expiración real de sesión y reautenticación los borradores de los flujos afectados.
- Resolver mediante revisión manual las 476 comprobaciones de contraste incompletas y probar con tecnologías de asistencia. Las comprobaciones automáticas y de teclado no demuestran conformidad global con WCAG 2.2 AAA.
- Validar el checkout de Wompi y S3 en producción cuando haya credenciales y entorno aprobados.
- Completar las revisiones jurídica y de seguridad correspondientes.
- Obtener autorización explícita de despliegue, publicar y verificar la versión desplegada.
- Sincronizar después la documentación de versión en Drive y la guía de sustentación.

La [PR #314](https://github.com/juand4cevedo-coder/ALETHEIA/pull/314) sigue abierta en borrador.
