# Versión 0.1.0

31 de octubre de 2026. Primera versión desplegada en producción.

## Cambio

- **Base de datos.** Tablas de identidad, organizaciones, evidencias, cadena de custodia de solo inserción, tablas comerciales y cola de tareas, con migraciones de Alembic. Los datos de cada organización quedan aislados con Row-Level Security, y la base usa usuarios separados por responsabilidad.
- **API.** Estado de la API y de la base en `/api/v1/health`, registro de cada petición en JSON con su identificador, errores con `request_id`, clave de la base leída desde Parameter Store y documentación interactiva oculta en producción.
- **Producción en AWS.** PostgreSQL, la API y la interfaz detrás de Caddy; imagen de la API con usuario sin privilegios; despliegue por SSM con etiqueta firmada, aprobación manual, prueba de humo y vuelta atrás (ADR-016 a ADR-018).
- **Decisiones.** ADR-014 y ADR-015 aceptados con los resultados de la prueba de cifrado y sellado TT-006; diagramas de arquitectura y bocetos de pantallas en SVG.

Estas notas se escribieron el 29 de noviembre de 2026 a partir del historial de la etiqueta `v0.1.0`, que se publicó sin archivo de notas.
