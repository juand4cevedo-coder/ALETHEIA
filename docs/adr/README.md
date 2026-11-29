# Registro de decisiones de arquitectura

Cada decisión de arquitectura de ALETHEIA queda en un archivo de esta carpeta con su contexto, las alternativas evaluadas y sus consecuencias. Un ADR aceptado no se edita: si la decisión cambia, se escribe uno nuevo que lo reemplaza y el anterior se marca como reemplazado.

| ADR | Título | Estado | Fecha |
| --- | --- | --- | --- |
| [ADR-001](adr-001.md) | Monolito modular por capas en un monorepo | Aceptado | 15/10/2026 |
| [ADR-002](adr-002.md) | Interfaz y API en el mismo origen detrás de Caddy | Aceptado | 15/10/2026 |
| [ADR-003](adr-003.md) | PostgreSQL como cola de tareas | Aceptado | 15/10/2026 |
| [ADR-004](adr-004.md) | Cadena de custodia de solo inserción con eliminación controlada | Aceptado | 23/10/2026 |
| [ADR-005](adr-005.md) | Cifrado por caso y eliminación por destrucción de llave | Aceptado | 15/10/2026 |
| [ADR-006](adr-006.md) | Aislamiento con filtro por organización y Row-Level Security | Aceptado | 15/10/2026 |
| [ADR-007](adr-007.md) | Sesiones con JWT corto, renovación rotativa en cookies y Argon2id | Aceptado | 15/10/2026 |
| [ADR-008](adr-008.md) | Contrato OpenAPI como fuente única y errores Problem Details | Aceptado | 15/10/2026 |
| [ADR-009](adr-009.md) | UUID versión 7 y paginación por cursor | Aceptado | 15/10/2026 |
| [ADR-010](adr-010.md) | Adaptadores para almacenamiento, sellado, pagos y correo | Aceptado | 15/10/2026 |
| [ADR-011](adr-011.md) | Producción en Azure con VM B1ms y servicios administrados | Reemplazado por ADR-016 | 20/10/2026 |
| [ADR-012](adr-012.md) | Verificación pública en el navegador | Aceptado | 15/10/2026 |
| [ADR-013](adr-013.md) | Herramientas de calidad y verificación continua | Aceptado | 22/10/2026 |
| [ADR-014](adr-014.md) | Biblioteca de cifrado por flujos | Aceptado | 26/10/2026 |
| [ADR-015](adr-015.md) | Sellado de tiempo RFC 3161 | Aceptado | 26/10/2026 |
| [ADR-016](adr-016.md) | Producción en Oracle Cloud con recursos Always Free | Reemplazado por ADR-017 | 27/10/2026 |
| [ADR-017](adr-017.md) | Producción en AWS con el plan gratuito | Aceptado | 29/10/2026 |
| [ADR-018](adr-018.md) | Publicación y despliegue a producción por SSM con etiquetas firmadas | Aceptado, en parte reemplazado por ADR-019 | 30/10/2026 |
| [ADR-019](adr-019.md) | Espera mínima antes de adoptar versiones nuevas | Aceptado | 31/10/2026 |
| [ADR-020](adr-020.md) | Contrato guardado en el repositorio y cliente generado con Hey API | Aceptado | 31/10/2026 |
| [ADR-021](adr-021.md) | Rutas con React Router, datos con TanStack Query y estilos con tokens propios | Aceptado | 31/10/2026 |
| [ADR-022](adr-022.md) | Pruebas del frontend con Vitest, Testing Library, jsdom y axe-core | Aceptado | 01/11/2026 |
| [ADR-023](adr-023.md) | Sitio público oscuro y continuo, con íconos de Lucide | Aceptado | 01/11/2026 |
| [ADR-024](adr-024.md) | Correo transaccional con Amazon SES | Aceptado | 03/11/2026 |
| [ADR-025](adr-025.md) | Límite de peticiones con ventana deslizante en PostgreSQL | Aceptado | 03/11/2026 |
| [ADR-026](adr-026.md) | Pantallas de acceso como acta, con la huella en vivo | Reemplazado por ADR-029 | 04/11/2026 |
| [ADR-027](adr-027.md) | Enlaces firmados de un solo uso | Aceptado | 05/11/2026 |
| [ADR-028](adr-028.md) | Sesiones comprobadas en cada petición y protección contra CSRF | Aceptado | 05/11/2026 |
| [ADR-029](adr-029.md) | Pantallas de acceso sobre la escena del alba | Aceptado | 05/11/2026 |
| [ADR-030](adr-030.md) | Pantallas descargadas por ruta, con descarga anticipada | Aceptado | 05/11/2026 |
| [ADR-031](adr-031.md) | Políticas legales con su fundamento, su huella y descarga verificable | Aceptado | 06/11/2026 |
| [ADR-032](adr-032.md) | Aceptación obligatoria de los textos legales nuevos, con prueba de solo inserción | Aceptado | 06/11/2026 |
| [ADR-033](adr-033.md) | Rotación del token de renovación sin periodo de gracia y cierre de sesiones | Aceptado | 06/11/2026 |
| [ADR-034](adr-034.md) | Recuperación de la contraseña con enlace firmado de una hora y cierre de sesiones | Aceptado | 06/11/2026 |
| [ADR-035](adr-035.md) | Invitaciones con token opaco guardado como hash | Aceptado | 07/11/2026 |
| [ADR-036](adr-036.md) | Aceptar una invitación sin contexto previo y entrar de una vez | Aceptado | 08/11/2026 |
| [ADR-037](adr-037.md) | Hash de custodia calculado por la base, verificador independiente y anclaje externo | Aceptado | 10/11/2026 |
| [ADR-038](adr-038.md) | Tareas sin transacciones abiertas durante la red, idempotencia por tipo y reservas extendibles | Aceptado | 10/11/2026 |
| [ADR-039](adr-039.md) | Alcance de Row-Level Security y autorización dentro de las funciones privilegiadas | Aceptado | 10/11/2026 |
| [ADR-040](adr-040.md) | Cambiar el rol y retirar miembros: reglas y efecto inmediato | Aceptado | 10/11/2026 |
| [ADR-041](adr-041.md) | Landing con voz editorial, hoja de expediente y entradas ligadas al desplazamiento | Aceptado | 10/11/2026 |
| [ADR-042](adr-042.md) | Abrir un caso: llave envuelta antes de la transacción, radicado único y datos procesales opcionales | Aceptado | 10/11/2026 |
| [ADR-043](adr-043.md) | Identidad grafito y sistema de diseño: color con significado, Geist, Phosphor y sin efectos decorativos | Reemplazado por ADR-049 | 11/11/2026 |
| [ADR-044](adr-044.md) | Formato del manifiesto de preservación versión 1 | Aceptado | 16/11/2026 |
| [ADR-045](adr-045.md) | SHA-256 incremental para la verificación local | Aceptado | 17/11/2026 |
| [ADR-046](adr-046.md) | Estructura del ZIP de preservación y custodia verificable | Aceptado | 17/11/2026 |
| [ADR-047](adr-047.md) | Informe PDF generado a partir del manifiesto exacto | Aceptado | 17/11/2026 |
| [ADR-048](adr-048.md) | Enlace de exportación válido 24 horas con firma de la aplicación | Aceptado | 17/11/2026 |
| [ADR-049](adr-049.md) | Identidad violeta, un solo conjunto de tokens y símbolo del ojo | Reemplazado por ADR-060 | 22/11/2026 |
| [ADR-050](adr-050.md) | Segundo factor con aplicación de autenticación y códigos de respaldo | Aceptado | 23/11/2026 |
| [ADR-051](adr-051.md) | Archivos estáticos por una red de distribución | Aceptado | 23/11/2026 |
| [ADR-052](adr-052.md) | Medición de rendimiento real con consentimiento y sin identificadores | Aceptado | 23/11/2026 |
| [ADR-053](adr-053.md) | Recuperación del segundo factor con espera de seguridad | Aceptado | 24/11/2026 |
| [ADR-054](adr-054.md) | Portal del cliente con acceso por correo y avisos que el despacho publica | Aceptado | 24/11/2026 |
| [ADR-055](adr-055.md) | Eliminación definitiva de un caso cerrado con la llave destruida primero | Aceptado | 25/11/2026 |
| [ADR-056](adr-056.md) | El administrador no abre casos y la plataforma puede eliminar cuentas de prueba | Aceptado | 25/11/2026 |
| [ADR-057](adr-057.md) | Cobro con tarjeta y PSE por el Checkout Web de Wompi | Aceptado | 25/11/2026 |
| [ADR-058](adr-058.md) | Renovación automática con una fuente de pago vinculada | Aceptado | 24/11/2026 |
| [ADR-059](adr-059.md) | Autoridades públicas de sellado de tiempo en producción | Aceptado | 25/11/2026 |
| [ADR-060](adr-060.md) | Identidad Tinta violeta, tipografía editorial y emblema del sello | Reemplazado por ADR-064 | 25/11/2026 |
| [ADR-061](adr-061.md) | La plataforma cierra despachos completos y conserva sus casos | Aceptado | 26/11/2026 |
| [ADR-062](adr-062.md) | En una firma el responsable dirige el despacho y los planes tienen tope de adicionales | Aceptado | 27/11/2026 |
| [ADR-063](adr-063.md) | Avisos dentro de la aplicación con campana y panel | Aceptado | 27/11/2026 |
| [ADR-064](adr-064.md) | Identidad esmeralda y oro, con la lechuza como símbolo | Aceptado | 28/11/2026 |
| [ADR-065](adr-065.md) | En el portal del cliente, el despacho es el responsable y ALETHEIA la encargada | Aceptado | 29/11/2026 |
