# Aletheia 1.2.0

**Portal del cliente: el despacho es el responsable de los datos de su cliente y ALETHEIA la encargada (ADR-065).**

- **Aviso al cliente.** El aviso que el cliente acepta al entrar dice que el despacho es el responsable del tratamiento y que ALETHEIA, como encargada, guarda y procesa sus datos por cuenta del despacho. Antes los llamaba corresponsables, lo que no coincidía con la política ni con los términos. Si el cliente escribe a ALETHEIA para ejercer sus derechos, la solicitud se lleva al despacho.
- **Versión del aviso.** Cada aceptación guarda la versión del texto. Quien aceptó el aviso anterior lo lee y lo acepta otra vez antes de volver a ver su caso.
- **Autorización del cliente.** Para invitar a un cliente, el despacho confirma que tiene su autorización para tratar sus datos y compartirlos por el portal. Sin esa confirmación la invitación no sale, y la auditoría la guarda.
- **Al quitar el acceso.** El enlace deja de servir en el acto. El nombre, el correo, las fechas y los mensajes del cliente se conservan con el caso, como parte del expediente, y se eliminan con él.

La API agrega el campo obligatorio `client_authorized` al invitar a un cliente. La única que usa esa ruta es la interfaz, que se publica junto con la API.

Los términos y la política de tratamiento no cambian: quienes tienen cuenta no deben aceptarlos de nuevo.

## Al desplegar

Una migración nueva, la 0072, que agrega una columna opcional a `client_portal_accesses`. La API anterior sigue funcionando con ella.
