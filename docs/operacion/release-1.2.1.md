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

El commit `444fea35be0410e0bbb9b2236b1f8b2cade505e5` pasó CI y CodeQL. GitHub ejecutó 1.045 pruebas del backend en PostgreSQL aislado y 939 pruebas frontend en 113 archivos. También pasaron formato, lint, tipos y compilación.

En la compilación local, axe-core revisó 60 estados de 10 rutas públicas, dos temas y tres anchos, sin infracciones ni desbordes detectados. En Edge se recorrieron 800 pasos de Tab en esas rutas, en modo claro y oscuro a 390 × 844 px; ningún control enfocado dentro de `Reveal` quedó oculto o fuera del viewport. El JavaScript inicial midió 118,79 kB gzip, con un límite de 125 kB.

Las comprobaciones de producción del 3 de diciembre fueron consultas GET: las ocho rutas públicas respondieron HTTP 200 con CSP y HSTS, y el endpoint de salud devolvió `status=ok`, `database=ok`. No identifican la revisión desplegada ni prueban 1.2.1.

## Pendiente antes de publicar

- Probar con una expiración real de sesión y reautenticación los borradores de los flujos afectados.
- Completar la revisión manual con tecnologías de asistencia. Las comprobaciones automáticas y de teclado no demuestran conformidad global con WCAG 2.2 AAA.
- Validar el checkout de Wompi y S3 en producción cuando haya credenciales y entorno aprobados.
- Completar las revisiones jurídica y de seguridad correspondientes.
- Obtener autorización explícita de despliegue, publicar y verificar la versión desplegada.
- Sincronizar después la documentación de versión en Drive y la guía de sustentación.

La [PR #314](https://github.com/juand4cevedo-coder/ALETHEIA/pull/314) sigue abierta en borrador.
