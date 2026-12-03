# Auditorías de ALETHEIA — 29 de noviembre de 2026

Esta revisión cubre el estado local de `develop` y sus cambios sin publicar. No es una declaración de conformidad WCAG AAA ni una certificación de seguridad.

| Auditoría                      | Evidencia obtenida                                                                                                                                        | Resultado y límite                                                                                                                                                                                               |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accesibilidad del frontend     | `axe-core` sobre la portada y el espacio de trabajo, sin filtrar fallos por severidad; 28 pruebas enfocadas pasaron.                                      | Las pruebas corren en jsdom, que no mide contraste, tamaño real ni comportamiento de lectores de pantalla.                                                                                                       |
| Contraste y controles táctiles | Edge y `axe` evaluaron 36 rutas en dos temas y tres tamaños.                                                                                              | Las 216 vistas quedaron sin infracciones automáticas ni desborde horizontal detectados. Todas conservaron comprobaciones manuales pendientes.                                                                    |
| Calidad de código              | Vitest pasó 810 pruebas en 105 archivos. También pasaron Oxlint, Prettier, Ruff y mypy.                                                                   | La compilación de producción generó 42 páginas dentro del presupuesto de tamaño. El último recorrido completo corrigió una prueba que comprobaba una redirección antes de que terminara.                         |
| Dependencias                   | `pnpm audit --audit-level high` y `uv audit --locked --preview-features audit-command`.                                                                   | No encontraron vulnerabilidades conocidas en las versiones revisadas. El resultado depende de las bases de avisos disponibles al ejecutarlos.                                                                    |
| Seguridad de sesiones y datos  | Pasaron las 1.024 pruebas del backend en PostgreSQL 18 con los roles de aplicación y migración, incluidas las pruebas de concurrencia del segundo factor. | El ingreso y la recuperación coordinan las operaciones del segundo factor. La revisión de permisos efectivos de producción sigue abierta.                                                                        |
| Integración y despliegue       | Revisión de CI, CodeQL, dependencias, migraciones y publicación.                                                                                          | El flujo local exige el resultado de CI para el commit etiquetado en `develop`. La consulta devolvió el resultado esperado para la versión ya publicada. Falta comprobar el flujo nuevo en una publicación real. |

## Riesgos abiertos

1. Ampliar las pruebas concurrentes de PostgreSQL a los cambios de credenciales y a los demás flujos que revocan sesiones.
2. Completar en claro y oscuro, escritorio, tablet y móvil las comprobaciones manuales de contraste, tamaño de objetivos, zoom, foco, teclado y contenido que aparece al desplazarse. En portada se comprobó que el primer Tab llega al enlace de salto y que Enter lleva el foco al contenido en las seis vistas. En móvil y tablet se comprobó que el menú mueve el foco al entrar en un grupo y lo devuelve al retroceder o cerrar con Escape.
3. Recorrer los procesos completos, incluidos ingreso, registro, caso, carga, exportación, pagos y recuperación, con lector de pantalla y usuarios de prueba.
4. Verificar los criterios WCAG 2.2 A, AA y AAA que correspondan a páginas, medios y documentos descargables; registrar cada criterio con evidencia y corrección.
5. Verificar en GitHub el nuevo bloqueo de publicación y comprobar que un respaldo reciente pueda restaurarse.

La matriz de decisiones de UX y estándares está en [criterios-ux-accesibilidad.md](criterios-ux-accesibilidad.md). Los hallazgos anteriores conservan su estado abierto hasta que una prueba correspondiente demuestre la corrección.

## Auditoría en navegador local

Compile con `pnpm build` y abra la vista previa con `pnpm exec vite preview --host 127.0.0.1`. Desde `frontend`, ejecute `node scripts/auditar-accesibilidad.mjs`. El script usa Edge y la instalación de Playwright que emplean los scripts de marca. Puede definir `PLAYWRIGHT_CORE`, `AUDIT_BROWSER` o `AUDIT_ORIGIN` para usar otra instalación o puerto local. La salida JSON registra infracciones y resultados que requieren revisión manual. Se pueden pasar rutas como argumentos para ampliar la muestra.

Las vistas públicas se revisaron con la API local apagada. El resultado incluye estados de respaldo o de error cuando una pantalla depende de la API. Quedan pendientes las mismas pantallas con respuestas reales y todos los pasos que requieren autenticación o servicios externos.

Además, se evaluaron el inicio del espacio de trabajo y el listado de casos con respuestas simuladas de la API, en ambos temas y los tres tamaños. Se corrigió el contraste de las iniciales en el menú de cuenta. La repetición de las 12 vistas quedó sin infracciones automáticas y mantuvo comprobaciones manuales pendientes.

## Comprobación con la API activa

Se levantó PostgreSQL 18 con una cuenta ficticia. El ingreso, el inicio del espacio de trabajo y el formulario de apertura de casos se recorrieron en los dos temas y los tres tamaños. En móvil claro se abrió un caso y se comprobó que su ficha mostrara el título guardado. Las 19 vistas de este flujo quedaron sin infracciones automáticas detectadas, con comprobaciones manuales pendientes. También se repitieron 36 vistas públicas de inicio, precios, estado, ingreso, registro y verificador con la API activa, sin infracciones automáticas ni desbordes detectados.

El informe de preservación y el comprobante de pago declaran español de Colombia y solicitan al visor mostrar el título del documento. Quedan por validar el etiquetado estructural, el orden de lectura y el uso de estos PDF con lectores de pantalla.

Los paquetes nuevos incluyen una versión HTML del informe de preservación. Se abrió desde un archivo local en Edge, en claro y oscuro y a 320, 834 y 1440 px. `axe` no detectó infracciones en esas seis vistas. También se comprobó que el texto al 200 % no desbordara y que el primer enlace recibiera foco con Tab. El PDF conserva su presentación y se revisó una muestra renderizada.

## Comprobante de pago en el navegador

Desde Facturación se puede abrir el comprobante en HTML o descargarlo en PDF. Las dos versiones consultan el mismo registro y requieren permiso para administrar la facturación del despacho. La versión HTML tiene encabezados para el resumen, las partes, el detalle y los datos del pago. La respuesta evita la caché y no envía el origen del comprobante al seguir enlaces.

Se revisó un comprobante ficticio en Edge a 320, 834 y 1440 px, en claro y oscuro. `axe` no detectó infracciones. También pasaron las comprobaciones de foco con Tab y de texto al 200 % sin desborde horizontal. La prueba en Edge usó el HTML del generador y la hoja de estilos del repositorio. Queda pendiente el recorrido con lectores de pantalla.

## Carga y descarga de evidencia

En Edge se conservó y descargó un archivo de prueba con la API, el almacenamiento local y PostgreSQL 18 activos. Se confirmó que la huella SHA-256 informada por la API coincidiera con la del archivo original y con la del archivo descargado en móvil, tablet y escritorio, en claro y oscuro. Tras ajustar el contraste del filtro activo de evidencias, `axe` no detectó infracciones en las seis vistas del formulario tras el envío. Quedaron comprobaciones manuales pendientes.

El selector conserva su nombre accesible al cambiar de archivo. El formulario anuncia el envío, la espera y la confirmación desde una sola región de estado. Al enviar con teclado, el foco permanece en el botón. Pasaron 46 pruebas de componentes y casos, incluidas las de envío duplicado, rechazo y recuperación del foco al quitar un archivo.

## Controles de formulario y avisos, 30 de noviembre

Los campos, selectores, casillas, opciones y botones de cierre muestran un contorno de foco de 2 px. Las opciones segmentadas pasan a otra fila cuando falta espacio. La casilla se activa desde su etiqueta completa y conserva el control nativo cuando el sistema fuerza sus propios colores. Las tarjetas de opción también conservan la marca nativa en ese modo.

Se probaron los componentes en Edge a 320, 834 y 1440 px, en claro y oscuro. Cada combinación se comprobó con texto normal, texto al 200 % y colores forzados, en 18 vistas. El contorno de foco obtuvo un contraste mínimo medido de 6,34:1 en los dos temas con los colores de la aplicación. Las áreas de las casillas, tarjetas de opción, opciones segmentadas y botones de cierre midieron al menos 44 × 44 px. Se verificaron Tab, flechas, Espacio y Enter según el control. `axe` no reportó infracciones en estas vistas. Los criterios de referencia son [2.4.13 Apariencia del foco](https://www.w3.org/TR/WCAG22/#focus-appearance), [2.5.5 Tamaño del objetivo mejorado](https://www.w3.org/TR/WCAG22/#target-size-enhanced) y el [patrón de grupos de opciones de WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/radio/).

Se repitió la revisión automática en ingreso, registro, precios y soporte, en los dos temas y los tres tamaños. Las 24 vistas quedaron sin infracciones automáticas ni desbordes horizontales detectados. `axe` marcó textos cuyo contraste requiere revisión manual, entre ellos algunos del pie de página y la tarjeta de precios recomendada. La verificación de componentes se hizo en una página de prueba y queda pendiente comprobar su comportamiento con lectores de pantalla dentro de los recorridos completos.

## Contraste sobre fotografías y foco al cerrar avisos

El fondo fotográfico aclaraba demasiado zonas del pie de página y los paneles de ingreso y registro. Se redujo la opacidad de las fotografías y se volvió a medir el contraste en Edge a 320, 834 y 1440 px, en claro y oscuro. Para cada fragmento se comparó el color CSS del texto con el fondo renderizado bajo su área. En precios se abrieron las preguntas frecuentes. La medición se hizo después de rechazar las cookies opcionales para que el panel fijo no cubriera la muestra.

Se midieron 1.606 fragmentos en 24 vistas de ingreso, registro, precios y soporte. El mínimo fue 7,65:1 en el pie público, 7,68:1 en las muestras de ingreso y registro y 7,79:1 en la tarjeta de plan recomendada. Ningún fragmento de la muestra quedó por debajo del umbral aplicable del [criterio 1.4.6](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html). La muestra cubre texto HTML visible por defecto y las respuestas expandidas de precios. Los textos de SVG y los estados al pasar el puntero quedan fuera de esta medición. La nueva pasada de `axe` registró cero infracciones y cero desbordes horizontales, con comprobaciones manuales pendientes en las 24 vistas.

En soporte se verificaron las áreas de 44 × 44 px del pie público, el cambio de tema con flechas, el foco y la selección con colores forzados en las seis combinaciones. Al cerrar por teclado un aviso de cuenta, facturación, notas o portal del cliente, el foco pasa al encabezado de la sección. La comprobación de facturación se hizo en Edge con datos de prueba en las seis combinaciones. La prueba del componente comprueba que Tab continúa desde el encabezado y que se conserva el cierre al volver a abrir la pantalla.

## Contraste al pasar el puntero y documentos descargables

En ingreso y registro a 320 px, la sombra del botón principal oscurecía el fondo de textos cercanos al pasar el puntero. El contraste más bajo fue de 5,83:1. Se eliminó esa sombra del estado bajo el puntero. Al repetir la medición sobre 1.606 fragmentos de texto en 24 vistas de ingreso, registro, precios y soporte, el mínimo subió a 7,10:1. Se forzó el estado `:hover` en los controles de la muestra e inspeccionó el fondo renderizado. El emblema decorativo de ingreso ahora cabe completo en su panel sin repetir el nombre de la marca. Se comprobó su encuadre en las seis combinaciones de tamaño y tema.

El comprobante PDF usa colores de texto con un contraste calculado de al menos 7:1. Los nombres, correos y referencias largos se dividen entre líneas. Si el contenido necesita más espacio, el documento añade otra página y reserva sitio para el pie. Se comprobó que un ejemplo corto sigue ocupando una página y que un ejemplo con datos largos conserva sus valores completos en dos. El informe de preservación conserva sus destinos impresos y añade enlaces al comprobador y a la guía de sellos de tiempo.

Se revisaron los encabezados y enlaces de las versiones HTML en el árbol de accesibilidad de Edge, en 12 vistas. En cada una se comprobó el foco del primer enlace y la ausencia de desborde horizontal con el texto al 200 %. Queda por comprobar el orden de lectura con lectores de pantalla, añadir estructura etiquetada a los PDF y validar los medios y procesos completos. El [orden de lectura de PDF etiquetados](https://www.w3.org/WAI/WCAG22/Techniques/pdf/PDF3) requiere una comprobación independiente.

## Acabado del botón principal y estructura de los PDF

El botón principal recuperó el relieve al pasar el puntero con un borde interior iluminado y una sombra exterior corta. En las superficies oscuras, el fondo claro conserva el contraste con la etiqueta cuando se activa ese estado. Se revisó el botón de ingreso con el puntero en Edge en claro y oscuro. En las 24 vistas de ingreso, registro, precios y soporte se repitieron las 1.606 mediciones de contraste con `:hover`. El mínimo fue 7,10:1.

El informe de preservación distingue los encabezados con el verde de la marca y presenta la huella en una fuente monoespaciada sobre un fondo claro. Sus etiquetas identifican los encabezados, los pasos y los enlaces. El comprobante etiqueta el detalle como tabla y asocia los encabezados con sus columnas. El contenido de quien emite el comprobante precede al de quien lo recibe en el árbol de lectura. Las pruebas con `pypdf` verificaron la estructura, el contenido marcado, las referencias de enlaces y la paginación. PDFium reconoció ambos archivos como PDF etiquetados. También se revisaron los renderizados de una página y del comprobante de dos páginas con datos largos. Queda pendiente comprobar el orden de lectura y los enlaces con lectores de pantalla y validar los demás criterios aplicables. [Técnica de orden de lectura en PDF](https://www.w3.org/WAI/WCAG22/Techniques/pdf/PDF3)

## Acceso, recuperación y mensajes del portal

Los botones de acceso conservan el foco mientras esperan una respuesta y rechazan los envíos repetidos. La verificación de persona se resuelve en el navegador y reserva una solución por envío. Si falla y se reintenta, el foco pasa al mensaje de estado. Al llegar al segundo paso de ingreso, el foco pasa al título. El campo acepta el código de la aplicación y el código alfanumérico de respaldo por teclado o pegado. Al rechazar el código, el foco vuelve al campo con el error asociado. Al reenviar un enlace de verificación, el foco pasa a la confirmación. [Autenticación accesible reforzada](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-enhanced.html)

En Edge se ejecutaron seis recorridos con respuestas simuladas de la API en cada combinación de 320, 834 y 1440 px, claro y oscuro. Se comprobó el foco visible durante el ingreso, el segundo factor, la solicitud del enlace de recuperación, el cambio de contraseña, el registro y la solicitud de recuperación del segundo factor. Se pegó un código de respaldo de prueba y se confirmó que repetir Enter durante el envío no generara otra solicitud. En una revisión independiente de 36 vistas de acceso, `axe` no detectó infracciones automáticas ni desborde horizontal. Las 36 vistas conservaron comprobaciones manuales pendientes.

Con el aviso de cookies abierto se detectó un solapamiento en el borde del campo de contraseña del registro a 834 px. El espacio reservado para desplazar el documento ahora incluye la separación entre el aviso y el borde de la pantalla, además del contorno de foco. Al repetir la navegación con Tab en 18 vistas de ingreso, registro y recuperación, el aviso quedó fuera del contorno de los controles enfocados. [Foco no oculto, nivel AAA](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-enhanced.html)

Se agregó separación entre el botón principal y el mensaje de verificación para mantener el contraste al pasar el puntero. Al medir el color del texto sobre el fondo renderizado en 36 vistas con `:hover`, el mínimo en los 752 fragmentos fue 7,68:1. La prueba se hizo después de cerrar el aviso de cookies.

En el portal del cliente, cada confirmación de invitación y de publicación aparece en una sola región de estado. Los botones conservan el foco mientras se envía la solicitud y después de completar la acción. Las pruebas comprueban el foco, el mensaje y la solicitud enviada. La prueba con lector de pantalla quedó pendiente. El inventario del frontend revisado no encontró reproductores ni archivos publicados de audio o video.

## Casos y Banco de datos

La búsqueda pasó por delante del resumen de custodia y las cifras del archivo. Ambos campos comparten etiqueta, ayuda y control para borrar lo escrito. Los filtros secundarios se agrupan bajo un control que indica cuántos están activos. Al volver a la dirección se conservan los criterios. Las pruebas comprueban que se pueda corregir un rango de fechas invertido, que una búsqueda demasiado larga quede fuera de la exportación y que el CSV use los criterios que aparecen en pantalla.

Se recorrieron ambas vistas en Edge a 320, 834 y 1440 px, en claro y oscuro, con respuestas simuladas de la API. Se midieron el campo, el botón de borrar, el despliegue de filtros y los segmentos de estado. Alcanzaron 44 × 44 px o más. Se comprobó que el foco vuelva al campo al borrar el texto y que, al desaparecer el botón de paginación, pase al primer expediente nuevo. En la última pasada de las doce vistas, el mensaje de búsqueda apareció entre 58 y 127 ms desde la entrada. Esa medición cubre la respuesta visible de la interfaz. [Tamaño reforzado del área de interacción](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)

La primera revisión de contraste detectó cinco encabezados de tabla con contraste insuficiente en modo oscuro. Se reforzó su color y se conservó el fondo tintado. El contraste calculado es de 8,11:1 en claro y 8,97:1 en oscuro. La repetición de las 12 vistas no detectó infracciones automáticas ni desborde horizontal. Quedó por revisar de forma manual el contraste que la herramienta no pudo resolver y el anuncio de los estados con lectores de pantalla. [Contraste reforzado](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html)

A 320 px se duplicó el tamaño base del texto y los controles medidos quedaron dentro de la pantalla. En las dos paletas de colores forzados de Edge, el campo siguió mostrando un contorno sólido al recibir el foco. Las iniciales del menú de cuenta adoptan los colores de texto y fondo de los botones del sistema. En las cuatro vistas móviles, el contraste mínimo calculado de la muestra de controles y del menú fue de 13,99:1. [Comprensión del criterio de cambio de tamaño del texto](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)

Al aumentar el interlineado y el espacio de letras, palabras y párrafos, la fila del formulario de Banco de datos se ensanchaba de 288 a 332 px. Se ajustaron las rejillas para que el contenido de una columna se adapte al ancho disponible. Después de la corrección, el buscador, el control de despliegue y los campos de filtro quedaron dentro de la pantalla en las cuatro vistas móviles. También se comprobó que la flecha derecha seleccionara Archivo desde el segmento Abiertos. [Espaciado del texto](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html)

Se repitió la auditoría automática de Inicio, Ingresar, Registro y la introducción de la documentación a 390, 834 y 1440 px, en claro y oscuro. Las 24 vistas quedaron sin infracciones automáticas ni desborde horizontal. En las 24 quedaron comprobaciones manuales.

Pasaron 816 pruebas del frontend y, tras los últimos ajustes de entrada, 61 pruebas dirigidas de Casos, Banco de datos y del espacio de trabajo. La compilación final generó 42 páginas y quedó dentro del presupuesto de tamaño. En PostgreSQL local pasaron 1.027 pruebas del backend, incluidas las de sesiones, permisos, concurrencia y exportación del archivo. Sigue abierta la revisión de permisos efectivos en producción.

## Apertura, ficha y tareas del caso

Antes de enviar el formulario, la persona puede ir al registro de apertura y volver al botón de envío con el teclado. Mientras se procesa la solicitud, el foco permanece en el botón y se bloquean los envíos repetidos. Si la API rechaza un radicado, el formulario conserva los datos y vuelve al campo cuando el error ya está asociado. En móvil, Cancelar y Abrir el caso tienen el mismo orden visual y de teclado. [Prevención de errores en formularios](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-all.html)

Al llegar a una sección restringida de la ficha mediante un enlace, la pestaña Pruebas sigue activa y el teclado puede recorrer las secciones permitidas. La barra horizontal conserva la etiqueta y el contorno de las pestañas hasta el borde. En colores forzados, la selección conserva su indicador. Al cerrar un caso, desaparece el aviso que invitaba a cargar la primera prueba y se anuncia el traslado al archivo. El contraste del mensaje de cierre en modo oscuro pasó de 6,78:1 a 8,97:1 sobre el fondo tintado. [Patrón de pestañas](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)

El buscador de tareas distingue la consulta en curso de una búsqueda sin coincidencias. Al borrar lo escrito, el foco vuelve al campo. En Nueva tarea, los botones de plazos rápidos midieron al menos 44 × 44 px. Con movimiento reducido, el diálogo abre sin pasar por un cuadro de animación escalado. En móvil, la opción de cancelar precede a la de confirmar tanto en pantalla como con el teclado. [Patrón de diálogo modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

En Edge se revisaron 24 vistas de apertura y ficha con respuestas simuladas para abogado, asistente, administrador y propietario de firma. Para abogado se probaron los anchos de 320, 834 y 1440 px en claro y oscuro. Los otros perfiles se comprobaron a 320 px en ambos temas. Se auditaron también seis vistas de Nueva tarea en los tres tamaños y los dos temas. El análisis automático no detectó infracciones ni desbordes en esas muestras. La validación de los anuncios con lectores de pantalla sigue pendiente.

Los plazos manuales y los predefinidos se interpretan en hora de Colombia. Antes, la fecha dependía de la zona del navegador. Se probó el atajo Mañana cuando en Bogotá aún era domingo y en Tokio ya era lunes. En ambas configuraciones, el formulario mostró el lunes a las 17:00 y envió el mismo instante a la API.

Pasaron 819 pruebas del frontend en la revisión general y 94 pruebas dirigidas después de los últimos cambios. La compilación final pasó. En PostgreSQL local pasaron 37 pruebas dirigidas de expedientes, tareas y miembros de caso.

## Selección, consulta y descarga de evidencias

Un archivo vacío se rechaza antes de enviarlo. El foco vuelve al selector cuando el mensaje ya forma parte de su descripción accesible. Si la API devuelve un error de tamaño, el formulario conserva el archivo y su origen para que la persona pueda corregirlos o volver a intentar. Tras la confirmación, el enlace lleva al detalle del archivo recién conservado.

El selector muestra el nombre completo, incluida la extensión. Los nombres largos de la ficha usan una tipografía que deja más espacio a las acciones en móvil. Los enlaces de la lista identifican el archivo al que llevan. El buscador indica cuándo solo consulta los archivos que ya se cargaron y devuelve el foco al campo al borrar el texto. [Propósito del enlace por su texto](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-link-only.html)

El botón de descarga conserva el foco mientras se verifica la sesión. Si falla la verificación, aparece un aviso con acceso al ingreso. Al cargar la última página de eventos, el foco pasa al primer evento nuevo. Se probó también una falla de esa página y su reintento. [Mensajes de estado](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)

Las instrucciones de verificación del sello usan nombres locales fijos para el original, el sello y el certificado. El nombre cargado por otra persona queda fuera del comando de OpenSSL que se puede copiar. El control para abrir estas instrucciones mide al menos 44 px de alto y el comando se adapta al ancho de la pantalla. Al volver a pedir un sello, el foco queda en el botón durante el envío y pasa al estado del sello al aceptar la solicitud.

Al crear un enlace para compartir, el diálogo conserva el foco y bloquea un segundo envío. Cuando se crea, el foco pasa a Copiar el enlace. Si el portapapeles falla, el diálogo indica cómo copiar el enlace de forma manual. Si falla una revocación, la confirmación permanece abierta con el motivo y permite volver a intentarlo.

En modo oscuro, el texto del botón de revocación medía 5,97:1 con el puntero encima. Se aclaró el texto rojo y se reforzó el contorno, conservando el fondo tintado. Sobre ese fondo, el contraste calculado subió a 7,67:1. [Contraste reforzado](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html)

Se revisaron 38 vistas y estados en Edge con respuestas simuladas, a 320, 834 y 1440 px en claro y oscuro. Se probó el acceso de asistente al detalle en móvil y se comprobó que la acción de descargar el original no apareciera. En los seis recorridos de abogado se comparó el SHA-256 de la descarga de prueba con el del archivo seleccionado. Tras las correcciones, la auditoría no detectó infracciones automáticas ni desbordes en esa muestra. Quedan revisiones manuales con tecnologías de asistencia.

Pasaron 821 pruebas en la ejecución general del frontend, 90 dirigidas tras los cambios de sellos, enlaces y contraste, y 37 del backend local sobre carga, almacenamiento, sellos y enlaces de descarga. La compilación final pasó.

## Portal del cliente y enlaces de descarga

El portal abre en una columna dedicada al expediente. El encabezado de marca conserva la entrada al sitio y el contenido del caso ocupa el primer plano. El campo de mensaje es rectangular y los documentos pequeños muestran su peso en bytes o KB. Los nombres largos se dividen entre líneas.

El botón de aceptación conserva el foco hasta que llega la vista del caso. Si falla el envío de un mensaje, quedan visibles el expediente y el borrador. La confirmación usa el mensaje que devolvió la API, de modo que no depende de una segunda consulta. Al abrir otro enlace en la misma pestaña se carga su propio expediente y se descarta el borrador anterior.

Los enlaces de evidencia y de paquetes se pueden volver a comprobar desde la pantalla después de un fallo transitorio. El token permanece en memoria y se envía en el cuerpo de la solicitud. Al cambiar de enlace se retiran los datos del archivo anterior. Las páginas de descarga usan la región principal del sitio para que el enlace de salto y la navegación por regiones lleven al mismo lugar. [Mensajes de estado](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)

El aviso de cookies permanece visible desde su entrada y deja de desplazarse al recibir foco. Con movimiento reducido aparece sin animación. El interruptor de analítica conserva su pista visual y ofrece un objetivo de 48 × 44 px. En Edge se comprobó su uso con Espacio, un contorno visible de 2 px y los estados activado y desactivado en colores forzados, a 320, 834 y 1440 px y en ambos temas. [Tamaño reforzado del área de interacción](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)

Se recorrieron 24 vistas en Edge con respuestas simuladas, en claro y oscuro y en escritorio, tablet y móvil. Se comprobó el foco con el aviso de cookies abierto, el tamaño base de texto al 200 % en móvil y la descarga de los archivos de prueba. La última pasada quedó sin infracciones automáticas ni desbordes. Las 24 vistas conservan comprobaciones manuales.

Pasaron 825 pruebas del frontend y 35 dirigidas tras el último ajuste de cookies. También pasaron la compilación final y 34 pruebas del backend local sobre el portal, sus documentos y los enlaces de evidencia. Los registros consultados por los auditores de dependencias del frontend y backend no devolvieron vulnerabilidades conocidas.

La publicación de `v1.2.0` figura como exitosa en GitHub. La comprobación de solo lectura obtuvo HTTP 200 en el portal y estado `ok` en la API. El portal devolvió las cabeceras CSP y HSTS. Estas comprobaciones corresponden a la versión publicada en GitHub y al servicio consultado en producción. Los cambios locales de esta auditoría siguen pendientes de publicación. [Publicación de v1.2.0](https://github.com/juand4cevedo-coder/ALETHEIA/actions/runs/46318228572)

## Reautenticación y borradores

El criterio [2.2.5 de WCAG 2.2, nivel AAA](https://www.w3.org/WAI/WCAG22/Understanding/re-authenticating.html), exige que la persona pueda continuar sin perder datos después de volver a ingresar. La revisión del código muestra una brecha pendiente: cuando la consulta del perfil confirma que terminó la sesión, el espacio de trabajo se desmonta y redirige al ingreso. Formularios como el de soporte mantienen sus datos en el estado de la página, por lo que no hay un mecanismo que los restaure después de la redirección. Volver a la misma ruta no demuestra que se conserve el borrador.

La corrección debe preservar la actividad sin entregar datos de una cuenta a otra ni guardar contraseñas o archivos de evidencia de forma insegura. Quedan pendientes la solución, las pruebas de expiración y reingreso para cada flujo afectado, y su verificación con tecnologías de asistencia. Esta revisión del código no cubre todos los formularios ni demuestra la conformidad del criterio en otras pantallas.

Una falla de red o una respuesta distinta de 401 al renovar la sesión ya no se interpreta como una sesión vencida. Si falla temporalmente la consulta del perfil, el contenido se oculta mientras se ofrece el reintento y el formulario conserva su estado en memoria. Una prueba de soporte comprueba la recuperación del borrador tras ese fallo; otra conserva la redirección cuando la expiración está confirmada. Este cambio no conserva los borradores después de una expiración real y no cierra el criterio 2.2.5.

El formulario de soporte conserva ahora su borrador en la memoria de la pestaña durante la reautenticación. Se restaura únicamente para la misma cuenta; al ingresar con otra cuenta, cerrar sesión o cerrar la cuenta se descarta. Las pruebas simulan el vencimiento y el reingreso con la misma cuenta y con otra, además del cierre voluntario. Cerrar o recargar la pestaña descarta el borrador. Los demás formularios y las pruebas con tecnologías de asistencia siguen pendientes, por lo que el criterio aún no se considera cumplido en toda la plataforma.

La apertura de casos conserva en memoria el título, el radicado, la especialidad, la referencia y el despacho. El borrador se limita a la cuenta y la organización; se descarta al cambiar de cuenta u organización, cerrar sesión, cerrar la cuenta o abrir el caso. Las pruebas simulan el vencimiento y el reingreso con la misma cuenta y con otra, y verifican el aislamiento entre organizaciones y la limpieza al crear el caso. La recarga o el cierre de la pestaña también lo descartan. Falta comprobar el flujo con una expiración real y tecnologías de asistencia, y revisar los formularios restantes.

La creación de tareas conserva su borrador en memoria por cuenta y caso. Al volver al caso se puede abrir de nuevo el formulario; si la persona asignada ya no pertenece al equipo, no permite enviar hasta elegir una persona válida. La invitación y el aviso del portal también conservan sus textos por cuenta y caso. La casilla de autorización del cliente debe confirmarse de nuevo al volver a abrir el portal. Los borradores se descartan al cerrar sesión o cerrar la cuenta, y los textos enviados se limpian al confirmarse la operación. Las pruebas simulan el vencimiento y el reingreso con la misma cuenta y con otra. No se ha comprobado una expiración real ni el recorrido con lectores de pantalla.

Las plantillas de tareas conservan los cambios de creación y edición en memoria por cuenta y organización. Para recuperar una edición hay que volver a abrirla. Cancelar la edición descarta ese borrador. Las pruebas simulan el vencimiento durante la creación y el reingreso con la misma cuenta y con otra; también comprueban el reingreso durante la edición y la cancelación. Falta probar una sesión vencida real y el uso con lectores de pantalla.

La carga de evidencias conserva el tipo, el origen y la referencia al archivo seleccionado en la memoria de la pestaña, por cuenta y caso. Cerrar sesión, cerrar la cuenta, recargar o cerrar la pestaña descarta esa referencia. En Edge se montó el selector con un archivo ficticio y se comprobó que restaurara su nombre y contenido. Si el navegador no permite restaurar la selección, el selector queda vacío y hay que elegir el archivo otra vez. Las pruebas simulan la expiración y el cambio de cuenta; queda pendiente recorrer la carga completa con una sesión vencida real y lectores de pantalla.

La selección del documento para el portal también se conserva en memoria por cuenta y caso. Ante un fallo de red o una respuesta 5xx en cualquiera de las dos cargas, se recomienda revisar la lista correspondiente antes de reintentar. El aviso se conserva mientras esté disponible el borrador y puede aparecer en el formulario abierto si la respuesta anterior se pierde después de volver. Las pruebas usan respuestas simuladas. El aviso no impide por sí solo una carga duplicada.

La revisión del servidor confirmó que cada intento de carga genera un identificador nuevo, cifra el archivo hacia un objeto nuevo y registra sus metadatos después. Una solución de idempotencia debe coordinar intentos concurrentes, fallos y limpieza del almacenamiento sin borrar objetos de una operación confirmada.

La carga de evidencias acepta ahora una clave opcional de idempotencia por persona y caso. El formulario conserva la clave al reintentar el mismo archivo con el mismo tipo y origen. La API compara la huella y los datos declarados bajo el bloqueo del caso: devuelve el identificador anterior cuando coinciden y responde con conflicto si cambian. El objeto cifrado creado por un reintento se elimina sin tocar el original. Las pruebas en PostgreSQL aislado comprueban reintentos simultáneos, contenido y origen diferentes, personas distintas y un reintento con el cupo agotado. La carga de documentos del portal aún no tiene esta protección.

Después de incorporar esta protección pasaron 1.043 pruebas del backend en PostgreSQL aislado y 937 del frontend. También pasaron la comprobación de tipos, el análisis de código, las pruebas de migraciones y la compilación del frontend. Las pruebas no cubren un despliegue real ni una respuesta perdida de S3 en producción.

Con este ajuste pasaron 927 pruebas del frontend, la compilación y el análisis de código. El JavaScript inicial midió 118,78 kB comprimidos, por debajo del límite de 125 kB.

La invitación de integrantes conserva el correo y el rol en memoria por cuenta y organización. Después del reingreso es necesario abrir el diálogo de nuevo; cancelar descarta el borrador. Mientras se envía una invitación, sus campos quedan bloqueados y el botón conserva el foco. Si la API rechaza el correo, el foco vuelve al campo cuando termina el envío. Las pruebas simulan el vencimiento y el reingreso con la misma cuenta y con otra; también comprueban el foco y que no se repita el envío mientras está en curso. Faltan el recorrido con una expiración real y la revisión con lectores de pantalla.

Tras estos cambios pasaron 923 pruebas del frontend. La compilación generó 42 páginas y el JavaScript inicial quedó en 118,78 kB comprimidos, por debajo del límite de 125 kB. También pasó el análisis de código. Las pruebas de reingreso usaron respuestas simuladas y no sustituyen los recorridos reales ni la revisión manual de accesibilidad.

## Enlace de inicio en acceso

En la pantalla de ingreso, el área del enlace «Inicio» medía 38 × 44 píxeles CSS a 390 píxeles de ancho. Se amplió a 44 × 44 píxeles y se mantuvo la alineación del texto. La medición posterior en la compilación local dio 44 × 44 a 390, 834 y 1440 píxeles de ancho, sin desborde horizontal en esas tres vistas. La API local no estaba conectada durante la revisión. El ajuste atiende el tamaño reforzado del objetivo de interacción; no acredita la conformidad de la pantalla completa. [WCAG 2.2, criterio 2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)

En una revisión posterior se conectó la interfaz de desarrollo a una API de prueba y a PostgreSQL aislado. Al enviar el ingreso con los campos vacíos, el foco pasó al correo y ambos campos quedaron asociados a sus mensajes de error. En 390, 834 y 1440 píxeles no se observó desborde horizontal en ese estado. No se comprobó el ingreso autenticado ni se usaron tecnologías de asistencia en esa visita.

## Actualización del 3 de diciembre de 2026

Las cargas de documentos del portal aceptan ahora `Idempotency-Key`. La clave se conserva al reintentar el mismo archivo en la pestaña. La API compara huella, tamaño y nombre bajo el bloqueo del caso; si coinciden, devuelve el documento existente y elimina el objeto temporal. Si el contenido no coincide o el documento se retiró, responde con conflicto. Las pruebas del módulo verifican el reintento, el conflicto y que no se dupliquen el objeto, la auditoría ni el aviso al cliente. La clave es opcional para mantener compatibilidad con clientes anteriores.

En PostgreSQL aislado pasaron las 11 pruebas del módulo de documentos del portal. Después de regenerar `openapi.json` y el cliente TypeScript, pasaron las 1.045 pruebas del backend. La batería frontend completa pasó 938 pruebas en 113 archivos; las 26 pruebas dirigidas del portal y del borrador también pasaron.

Siguen pendientes las pruebas de extremo a extremo con vencimiento real de sesión, la revisión manual con tecnologías de asistencia y la validación global de WCAG 2.2 AAA. No se probó S3 en producción ni se publicó esta versión. La consulta de servicios en producción que consta más arriba corresponde a la v1.2.0 y no verifica estos cambios locales.

En Edge se inspeccionó visualmente la portada local en modo oscuro y claro, a un ancho de ventana de aproximadamente 1047 px. Se comprobó el encabezado, los llamados a la acción, el contenido principal, los planes, las preguntas frecuentes y el pie. La API local en `127.0.0.1:8000` no estaba activa, por lo que no se recorrieron estados que dependen de sus respuestas. Esta visita no cubre otras rutas, anchos móviles o de tableta, ni acredita accesibilidad completa.

La comprobación pública de producción del 3 de diciembre obtuvo HTTP 200 en Inicio, Seguridad, Precios, Verificador y las cuatro páginas legales. Esas respuestas incluyeron CSP y HSTS. `/api/v1/health` devolvió `status=ok` y `database=ok`; el estado público de Google devolvió `enabled=true`. Estas consultas GET no identifican la revisión desplegada ni prueban la versión 1.2.1.

La matriz automatizada con axe-core revisó 10 rutas públicas en 390, 834 y 1.440 px, en modo claro y oscuro: 60 estados, sin infracciones detectadas ni desbordes horizontales. En el recorrido móvil con Tab, el foco llegó a «Su despacho de un vistazo» cuando la sección estaba bajo el pliegue. Se corrigió Reveal para mostrarla, detener la observación y desplazar el control enfocado; Edge confirmó que quedó visible dentro del viewport de 390 × 844 px. Pasaron 939 pruebas frontend en 113 archivos y la compilación mantuvo 118,80 kB gzip de JavaScript inicial, por debajo del límite de 125 kB. La revisión automatizada cubre las rutas públicas prerenderizadas. La API local seguía apagada; faltan los estados autenticados y de sesión, la revisión con tecnologías de asistencia y el dictamen manual de conformidad AAA.

La repetición en Edge recorrió 40 pasos de Tab por cada una de las 10 rutas públicas, en móvil de 390 × 844 px y en ambos temas: 800 pasos. No encontró controles enfocados dentro de componentes `Reveal` ocultos o fuera del viewport. En la compilación actual, axe-core volvió a revisar 60 combinaciones sin infracciones ni desbordes; Prettier, Oxlint, las nueve pruebas de `Reveal` y la compilación también pasaron. El JavaScript inicial quedó en 118,79 kB gzip.

La pasada siguiente amplió axe-core a las 40 rutas públicas prerenderizadas. En Edge se revisaron 240 combinaciones de ruta, ancho (390, 834 y 1.440 px) y tema. No se detectaron infracciones automáticas ni desbordes horizontales. Axe dejó 476 comprobaciones de contraste como incompletas, por lo que el resultado no confirma el cumplimiento AAA. La medición por captura de página completa se descartó: en páginas largas alteró los fondos de las secciones fuera del área visible. Siguen pendientes la revisión manual con tecnologías de asistencia, las vistas autenticadas y los estados conectados a la API.

La nueva pasada midió cada elemento directamente en una captura del navegador. Las 48 etiquetas de fecha y responsable de las cuatro políticas legales superaron 7:1 en ambos temas y a 390, 834 y 1.440 px; el mínimo fue 7,199:1. Para lograrlo, `--text-3` cambió a `#36433C` en claro y `#BFD0C8` en oscuro. Este resultado cubre esas etiquetas y no resuelve las otras comprobaciones incompletas de contraste.

La matriz de tokens también detectó enlaces y estados que no alcanzaban 7:1 sobre superficies menta y salvia. Se ajustaron sus colores para ambos temas y se agregaron 21 comprobaciones por tema. El mínimo de la matriz es 7,151:1 en claro y 7,321:1 en oscuro. La verificación visual de las demás rutas y componentes sigue pendiente.

En Edge se revisaron por teclado las 40 rutas prerenderizadas, a 390 × 844 px en ambos temas: 80 vistas y 3.200 pasos de Tab. No hubo controles activos sin indicador `:focus-visible`, controles enfocados dentro de `Reveal` ocultos o fuera del viewport, ni desbordes horizontales. Las 80 rutas respondieron HTTP 200. En la API de desarrollo, `/api/v1/health` devolvió `status=ok` y `database=ok`; la base quedó en la migración `0076`. Esta pasada no incluye lectores de pantalla ni estados autenticados.

Con la API de desarrollo conectada, se revisaron las pantallas iniciales de ingreso y registro en 12 estados: dos temas y tres anchos por ruta. axe-core no encontró infracciones automáticas ni desbordes; tampoco hubo errores de consola. Dejó 14 comprobaciones de contraste incompletas. No se enviaron formularios ni se validaron credenciales en esta pasada.

El 3 de diciembre se publicó `v1.2.1` mediante el flujo oficial. La etiqueta firmada pasó validación de versión, firma, pertenencia a `develop` y CI. Terminaron correctamente SSM y la prueba de humo externa; no se ejecutó reversión. La portada devolvió HTTP 200, `/api/v1/health` respondió `status=ok` y `database=ok`, y el bundle servido (`index-BMUqTdRX.js`) coincidió con la compilación local de la versión publicada. Esto confirma el despliegue; no constituye certificación global WCAG 2.2 AAA.
