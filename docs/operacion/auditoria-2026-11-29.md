# Auditoría de la versión 1.0.0 (29 de noviembre de 2026)

Revisión de la versión desplegada en https://aletheia.sbs y del código de `develop` (commit `97b1c58`): seguridad, base de datos, lógica, interfaz, accesibilidad e infraestructura. Cada hallazgo se comprobó con una prueba o una medición antes de corregirlo, y cada corrección lleva su prueba.

## Resumen

| Código | Área | Gravedad | Estado |
| --- | --- | --- | --- |
| A-01 | Pagos | Media | Corregido |
| A-02 | Validación de datos | Media | Corregido |
| A-03 | Base de datos | Baja | Corregido |
| A-04 | Interfaz | Baja | Corregido |
| A-05 | Accesibilidad | Baja | Corregido |
| A-06 | Accesibilidad | Baja | Corregido |
| A-07 | Rendimiento | Observación | Límite revisado |
| A-08 | Rendimiento | Observación | Medido; sin cambios |
| A-09 | Infraestructura | Observación | Corregido |

## Lo que se revisó y estaba bien

- Ruff, mypy estricto, Oxlint y Prettier sin un solo aviso. `uv audit` y `pnpm audit` sin vulnerabilidades conocidas.
- Pruebas: 990 del backend y 802 del frontend pasaban antes de empezar.
- Encabezados de producción: CSP sin `unsafe-inline`, HSTS, `frame-ancestors 'none'`, COOP, CORP, `Permissions-Policy` y `nosniff`. `security.txt` vigente, `robots.txt` excluye la aplicación y los enlaces de correo, HTTP redirige a HTTPS con 308. El contrato OpenAPI y la documentación interactiva no se publican en producción.
- Las 140 rutas de la API se recorrieron una por una: las 26 públicas son las esperadas (salud, planes, ingreso, enlaces con token, portal del cliente, webhook y medidas de rendimiento) y todas las demás exigen sesión.
- CSRF: cookie `SameSite=Strict`, encabezado propio, `Origin` y `Sec-Fetch-Site`. Cookies `Secure` y `HttpOnly`, la de renovación limitada a su ruta.
- RLS activa en las 26 tablas de un despacho. `aletheia_app` no es dueño de ninguna tabla, no tiene `BYPASSRLS` ni permiso `TEMP`. El usuario de soporte no tiene política en notas ni mensajes, así que no lee ninguno.
- Webhook de Wompi: la firma se verifica en tiempo constante y, aun con firma válida, la transacción se vuelve a consultar con la llave privada antes de activar nada.
- Exportaciones CSV con neutralización de fórmulas, nombres de descarga con `filename*` codificado, correos con todo el texto variable escapado.
- El motor de la aplicación usa `hide_parameters=True`: un error de SQL no deja correos ni hashes en los registros de producción.
- Caddy no confía en un `X-Forwarded-For` que llegue de fuera; uvicorn solo lo acepta de la red interna de Docker. Contenedores con sistema de archivos de solo lectura, sin capacidades y con `no-new-privileges`.
- Barrido de las 38 páginas públicas en 360 px y 1440 px, claro y oscuro, con axe-core (WCAG 2.2 AA): ninguna página desborda en horizontal, ninguna imagen está rota o sin `alt`, una sola `h1` por página y la consola sin errores.

## Hallazgos

### A-01. Notificaciones falsas de Wompi sin tope

`POST /api/v1/webhooks/wompi` es público porque Wompi lo llama desde su servidor. Cada notificación con firma inválida se guardaba en `payment_events` sin límite, y como su `processed_at` queda vacío, el resumen de la consola de la plataforma la contaba como pago pendiente: cualquiera podía llenar la tabla y la lista de lo que exige acción hoy. Además, el identificador de la transacción lo escribe quien envía la notificación, y uno de más de 45 caracteres rompía la restricción de 100 de `gateway_event_id` y la ruta respondía 500.

Corrección: tope de 20 notificaciones inválidas por IP cada 15 minutos (`rate_limit.WEBHOOK_INVALID_IP`); pasado el tope se responde 200 y no se guarda nada. El identificador se recorta a 40 caracteres en la clave de una inválida. El conteo de pendientes de la consola y del resumen solo cuenta notificaciones con firma válida. Pruebas en `backend/tests/test_payments.py`, incluida una que pasa por la ruta HTTP.

### A-02. Caracteres de control en nombres y títulos

Los campos de texto de una línea aceptaban cualquier carácter. Comprobado contra la API:

- Un nombre con el carácter nulo (`\u0000`) en el registro respondía 500, porque PostgreSQL no admite ese carácter en un texto.
- Un nombre de despacho con salto de línea se guardaba y después rompía el asunto de los correos que lo llevan: el envío por SMTP rechaza una cabecera con salto de línea.
- Los caracteres que invierten el sentido de lectura (U+202E y similares) dejaban mostrar un nombre distinto de lo que dice, por ejemplo en la auditoría.

Corrección: tipo `SingleLine` en `backend/app/schemas/common.py`, aplicado a los nombres de persona, despacho y cliente, los títulos de casos, tareas y plantillas, el radicado, el despacho judicial, la referencia interna, la nota de un enlace compartido y el asunto de una solicitud. Acepta tildes, eñes, apóstrofos y emojis. Como segunda barrera, un dato que PostgreSQL rechace (`DataError`) responde 422 en lugar de 500, sin repetir el valor. El contrato OpenAPI no cambia. Pruebas en `test_single_line.py`, `test_accounts.py`, `test_cases_api.py` y `test_errors.py`.

### A-03. Ruta de búsqueda de `purge_old_notifications`

Era la única de las doce funciones `SECURITY DEFINER` que no terminaba su `search_path` en `pg_temp`. Sin eso, PostgreSQL busca las tablas primero en el esquema temporal de quien llama. No era explotable, porque `aletheia_app` no puede crear tablas temporales, pero quedaba distinta de las demás. La migración 0071 la iguala, y dos pruebas nuevas en `test_security_locks.py` exigen el `pg_temp` final en toda función de ese tipo y que la aplicación siga sin permiso `TEMP`.

### A-04. Título de Precios montado en celular

En pantallas de 640 px o menos, el título «Planes y precios» medía 56 px con un interlineado fijo de 40 px: las dos líneas se montaban y la «p» de «precios» tocaba el párrafo. Ahora el interlineado es proporcional (1,05). `frontend/src/pages/PricingPage.module.css`.

### A-05. Bloques de comandos sin acceso por teclado

En `/docs/revisar-un-sello-de-tiempo`, el bloque con el comando de OpenSSL se desplaza en horizontal en celular y no se podía alcanzar con el teclado (axe, `scrollable-region-focusable`, gravedad seria). Los bloques de comandos de la documentación, del verificador y del panel del sello de tiempo ahora reciben el foco.

### A-06. Enlace pequeño en Soporte

«Consultar la base de conocimiento» medía 22 px de alto, por debajo de los 24 px de WCAG 2.5.8. Ahora tiene 44 px, igual que el botón de al lado. `frontend/src/pages/EditorialPage.module.css`.

### A-07. Margen del presupuesto de JavaScript

El JavaScript inicial pesa 119,81 kB comprimido y el límite de `check-bundle-budget.mjs` es 120 kB. Quedan 0,19 kB: el próximo cambio de la portada probablemente rompa la construcción.

Según los mapas de fuente, la carga inicial es casi toda de dependencias: `react-dom` y `scheduler` suman unos 60 kB, `react-router` unos 32 kB y el código propio (enrutador, encabezado y pie públicos, portada) unos 10 kB. No hay un módulo propio grande que se pueda sacar de la carga inicial, así que ganar margen de verdad exige cambiar de enrutador o de biblioteca de interfaz. Se decidió subir el límite a 125 kB en `check-bundle-budget.mjs`, lo que deja unos 5 kB de margen para la portada.

### A-08. Entrada de la portada y LCP

La primera revisión supuso que el título retrasaba el LCP, porque aparece a los 620 ms y termina a los 1,92 s. La medición lo descartó. Con red de 1,6 Mbps y 150 ms de latencia, y la CPU frenada cuatro veces en celular, el elemento LCP es la foto de la portada, no el título:

| Pantalla | Foto descargada | LCP | Observación |
| --- | --- | --- | --- |
| Celular, 390 px | 1,5 a 2,4 s | 2,8 a 12 s | La foto de 640 px pesa 24 kB; el LCP varía mucho entre corridas |
| Escritorio, 1440 px | 3,1 a 5,3 s | 3,5 a 5,3 s | El LCP coincide con el fin de la descarga de la foto de 1920 px (100 kB) |

La foto ya se pide bien: está en el HTML prerenderizado, con `fetchPriority="high"` y un solo tamaño según la pantalla. En celular, la diferencia entre la descarga y el LCP no viene de la animación: con movimiento reducido (sin velo ni acercamiento) los tiempos varían igual. Coincide con el hilo principal ocupado por el JavaScript, las cuatro fuentes y el montaje de React, que reemplaza el HTML prerenderizado en lugar de hidratarlo (`main.tsx` explica por qué). Las cifras de laboratorio son ruidosas, así que no se cambió nada. Antes de tocar la portada conviene mirar el LCP de las visitas reales (percentil 75) en Rendimiento real de la consola; si pasa de 2,5 s en celular, lo primero que valdría la pena probar es cargar solo dos de las cuatro fuentes al inicio.

### A-09. Cabecera `Server` en la redirección a HTTPS

La redirección automática de HTTP a HTTPS que hace Caddy responde con `Server: Caddy`. El sitio en HTTPS ya la quita. Solo revela el servidor web, que no es secreto. Corregido en `infra/Caddyfile` con un bloque `http://` para los dos nombres del sitio que quita la cabecera y redirige con el mismo 308. Probado con la imagen `caddy:2.11.8-alpine`: el sitio y www responden 308 hacia HTTPS sin `Server`. Caddy sigue resolviendo en ese puerto los retos de Let's Encrypt; conviene revisar la renovación del certificado después del despliegue.

## Verificación final

- Backend: 1019 pruebas pasan (990 antes, 29 nuevas), Ruff, mypy, migraciones de ida y vuelta hasta la 0071 y `alembic check` sin diferencias.
- Frontend: 802 pruebas, Oxlint y Prettier en verde; la construcción y el prerenderizado pasan.
- El barrido visual y de accesibilidad se repitió sobre la construcción local en las páginas corregidas, sin hallazgos.
- Los cambios no están desplegados: llegan a producción con la siguiente versión.
