# Aletheia 1.1.0

**Auditoría completa de la 1.0.0: seguridad, base de datos, imágenes y experiencia de usuario.**

- **Pagos.** El webhook de Wompi guarda las notificaciones con firma inválida con un tope de 20 por IP cada 15 minutos. Ninguna cuenta como pago pendiente en la consola de la plataforma, y un identificador de transacción largo ya no responde 500.
- **Datos de entrada.** Los nombres de persona, despacho y cliente, los títulos de casos, tareas y plantillas, el radicado, el despacho judicial, la referencia interna, la nota de un enlace compartido y el asunto de una solicitud son una sola línea. No admiten caracteres de control ni los que invierten el sentido de lectura. Un dato que PostgreSQL rechaza, como un carácter nulo, responde 422 en lugar de 500.
- **Base de datos.** `purge_old_notifications` termina su ruta de búsqueda en `pg_temp`, como las demás funciones `SECURITY DEFINER` (migración 0071). Una prueba lo exige en todas.
- **Inicio.** La acción principal va en la bienvenida, el aviso de correo sin verificar sube arriba y salen los accesos rápidos que repetían el menú. Una cuenta nueva ve «Primeros pasos», que se marcan solos y desaparecen al completarse. La seguridad de 7 días es una línea si no hay nada que revisar.
- **Caso.** Abre en Pruebas, que muestra cuántas hay; el historial de custodia va al final y conserva su ancla `#historial`. La API agrega `evidence_count` al detalle del caso.
- **Formularios.** Abrir un caso agrupa los datos del caso y los del proceso judicial, y sugiere los despachos ya usados. Una tarea nueva ofrece plazos de un toque.
- **Imágenes.** Ninguna foto corta una cara en ningún ancho, de 360 a 1920 px: cada una tiene su punto focal. Cada foto llega con la nitidez que pide la pantalla, y los dos fondos del ingreso y del registro tienen una versión de 3800 px.
- **Interfaz.** El título de Precios ya no monta sus dos líneas en el celular, los bloques de comandos reciben el foco del teclado y el enlace de Soporte tiene 44 px de alto.
- **Infraestructura.** La redirección de HTTP a HTTPS responde 308 sin la cabecera `Server`.
- **Rendimiento.** El presupuesto de JavaScript inicial sube de 120 a 125 kB; la carga actual es de 118,5 kB.
- **Repositorio.** Salen los documentos de trabajo que no hacen parte del producto; siguen en el historial de git.

## Al desplegar

Una migración nueva, la 0071, que solo cambia la ruta de búsqueda de una función. No toca datos y la API anterior sigue funcionando con ella.

Después del despliegue, confirme que la renovación del certificado de Let's Encrypt sigue funcionando: Caddy atiende ahora la redirección de HTTP con un bloque propio.
