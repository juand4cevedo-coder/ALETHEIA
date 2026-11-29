# Aletheia 1.0.0

**Primera versión estable. El código es el mismo de la 0.56.0; la 1.0.0 se publica después de borrar la copia sin cifrar del servidor y de rotar la llave de despliegue.**

- **Producto.** Custodia de evidencias con huella SHA-256, sello de tiempo RFC 3161 por evidencia y sello de la cabeza de la cadena; casos, tareas, plazos, portal del cliente, paquetes de preservación verificables, cobro con Wompi, segundo factor, acceso con Google, consola de la plataforma y aislamiento por organización con Row-Level Security en PostgreSQL.
- **Operación.** La copia sin cifrar del disco raíz, que se guardó para poder volver atrás al cifrar el servidor el 23 de noviembre, se borró el 29 de noviembre junto con sus cinco instantáneas sin cifrar; la cuenta ya no tiene ningún volumen ni instantánea sin cifrar (issue #236). La llave de despliegue de IAM es nueva desde el 29 de noviembre; la anterior se desactivó antes de publicar y se borró después del despliegue correcto de esta versión, que ya usó la nueva (ADR-018). La próxima rotación es a más tardar el 27 de febrero de 2027.
- **Procedimiento.** Los pasos seguidos están en `docs/operacion/publicar-1.0.0.md`, para repetir la rotación cuando toque.

A partir de esta versión, un cambio que rompa la API o los datos de un despacho sube el número mayor; las funciones nuevas suben el menor y las correcciones el último.

## Al desplegar

Sin migraciones nuevas.
