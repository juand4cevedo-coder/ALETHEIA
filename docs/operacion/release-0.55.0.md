# Aletheia 0.55.0

**Endurecimiento de seguridad: sesiones que se cierran de verdad aunque se estén renovando, segundo factor también al aceptar una invitación, descargas del portal que se vuelven a autorizar al último momento y registros de acceso sin datos privados.**

- **Sesiones.** Si una persona cerraba su sesión, o todas sus sesiones (también al cambiar la contraseña), justo mientras otra copia de esa sesión se renovaba, el token recién emitido quedaba vivo y la sesión seguía abierta. Ahora la renovación y la revocación se coordinan con un bloqueo sobre la persona y la revocación siempre alcanza el token nuevo. Dos pruebas lo reproducen con conexiones reales.
- **Invitaciones con segundo factor.** Al aceptar una invitación con una cuenta existente bastaba la contraseña aunque la cuenta tuviera el segundo factor activo. Ahora lo pide y lo comprueba, y la página de la invitación solicita el código cuando hace falta.
- **Descargas del portal.** La descarga de un documento vuelve a comprobar el enlace justo antes de registrarse: un enlace revocado o renovado mientras se verificaba el archivo ya no descarga.
- **Registros del servidor.** El registro de accesos deja de guardar las consultas de la dirección y del Referer, que pueden traer códigos o búsquedas privadas. Los documentos del portal tienen su propio límite de tamaño.
- **Consola.** El despacho de quien administra la plataforma ya no muestra fecha de vencimiento ni aparece entre los que vencen pronto.
- **Revisión.** Historial y carpeta sin secretos; dependencias sin vulnerabilidades conocidas; aislamiento por organización activo en todas las tablas que lo necesitan, sin funciones privilegiadas sueltas; flujos de CI con acciones fijadas y permisos mínimos; 54 cortes del espacio de trabajo sin fallas de contraste ni controles sin nombre.

## Al desplegar

Sin migraciones nuevas.
