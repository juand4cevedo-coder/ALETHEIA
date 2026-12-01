# ALETHEIA

Plataforma web para que abogados en Colombia preserven evidencia digital y documenten su integridad y trazabilidad. La versión publicada conserva el archivo original, calcula su huella SHA-256 y registra las acciones en una cadena de custodia cuya integridad se puede verificar. Desde el detalle de un caso se puede solicitar un paquete de preservación con los originales, el manifiesto, los eventos de custodia y un informe PDF.

ALETHEIA preserva y documenta. No determina la autenticidad, la veracidad, la admisibilidad ni el valor probatorio de una evidencia, y no emite certificados.

## Contenido

- [Estado](#estado)
- [Qué hace cada rol](#qué-hace-cada-rol)
- [Cumplimiento legal](#cumplimiento-legal)
- [Diseño, accesibilidad y modos de color](#diseño-accesibilidad-y-modos-de-color)
- [Tecnologías](#tecnologías)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Desarrollo](#desarrollo)
- [Pruebas](#pruebas)
- [Producción](#producción)
- [Derechos de autor](#derechos-de-autor)

## Estado

En producción en https://aletheia.sbs. `develop` reúne el trabajo integrado; cada versión se publica desde `develop` con una etiqueta firmada y después `main` se sincroniza con lo desplegado (sección Producción). El trabajador pide un sello RFC 3161 por evidencia a DigiCert, con Sectigo de respaldo, y sella también la cabeza de la cadena de custodia. El acceso con Google está activo. La validación de las dos integraciones está en [Integraciones externas](docs/operacion/integraciones-externas.md).

## Qué hace cada rol

| Rol | Qué ve y qué puede hacer |
| --- | --- |
| Responsable del despacho | Todo lo del despacho: casos, calendario, banco de datos, plantillas de tareas, equipo, organización y sus políticas, plan y facturación, auditoría de seguridad. Paga y cambia el plan. |
| Administrador | Gestiona el equipo y la organización; no abre casos. |
| Abogado | Abre casos, asigna a su equipo y trabaja en los que le asignen. |
| Asistente | Trabaja en los casos que le asignen. |
| Cliente del despacho | Entra sin cuenta, con un enlace personal, al portal de su caso: avisos, mensajes y documentos que el despacho decide compartir. |
| Dueño de la plataforma | Una sola cuenta, sin acceso a expedientes. Su consola tiene: Resumen (lo que exige acción hoy, cifras del negocio, crecimiento, vencimientos), Solicitudes y PQR (con radicado y fecha límite legal), Despachos (directorio con plan, consumo y vencimiento, separado entre cuentas independientes y firmas, exportable a CSV, y cierre de un despacho completo con sus cuentas; los casos se conservan hasta cumplir su plazo, ADR-061), Cuentas (bloquear, desbloquear, eliminar cuentas de prueba), Planes y cortesías, Ingresos (frente al tope de facturación electrónica), Tareas y pagos (cola del trabajador, con reintento de tareas fallidas), Rendimiento real y Auditoría. |

El menú lateral (`frontend/src/features/workspace/sections.ts`) agrupa las secciones en Trabajo, Despacho, Plataforma, Clientes, Comercial, Operación y Cuenta. Cada persona ve solo los grupos de su rol, y la API vuelve a exigir el permiso en cada petición.

## Cumplimiento legal

Los textos legales viven en `frontend/src/features/legal` y su fecha de vigencia en `frontend/src/config/legal.ts` y `backend/app/core/legal.py`. Un cambio que altera derechos u obligaciones lleva una fecha nueva, su resumen en `changes.ts`, y cada persona debe aceptarlo al ingresar.

| Obligación | Dónde se cumple |
| --- | --- |
| Identificación del responsable y del vendedor (Decreto 1377 de 2013, art. 13; Ley 1480 de 2011, art. 50) | `config/legal.ts`, pie de todas las páginas, también dentro del espacio de trabajo |
| Enlace a la Superintendencia de Industria y Comercio donde se contrata (Ley 1480, art. 50) | Pie del sitio público y del espacio de trabajo |
| Consultas en 10 días hábiles y reclamos en 15 (Ley 1581 de 2012, arts. 14 y 15) | Pedir soporte: cada solicitud recibe radicado y fecha límite calculada con los festivos de Colombia (`backend/app/core/business_days.py`) |
| Reembolso en máximo 15 días calendario | Tipo «Reembolso» de las solicitudes |
| IP y navegador anonimizados a los 90 días | Mantenimiento del trabajador (migración 0058) |
| Prueba de las respuestas a titulares y consumidores | Las solicitudes de datos personales, consumidor y reembolso se conservan tres años desde su cierre; la base impide borrarlas antes (migración 0059) |
| Conservación de casos archivados | Diez años desde el cierre, igual para todos los despachos (migración 0060) |
| Consentimiento de la medición opcional | Panel de cookies; la política lista cada dato que se guarda en el navegador (`config/browserStorage.ts`) |

## Diseño, accesibilidad y modos de color

- Un solo sistema de tokens en `frontend/src/styles/tokens.css`, con su paleta clara y su paleta oscura. Ningún componente escribe un color a mano.
- El modo se elige con el interruptor del encabezado o con el selector de tres posiciones (claro, oscuro, sistema) del menú de la cuenta y del pie. `frontend/public/theme.js` lo fija antes de pintar, sin destello; el cambio se anima como un círculo que crece desde el botón.
- El símbolo es la lechuza de Atenea (ADR-064), con el sello de 64 marcas para piezas grandes y el ícono sobre esmeralda para la pestaña y el teléfono. Todo sale de `src/brand/geometria.ts` y lo genera `scripts/marca.mjs`; el logotipo es Bodoni Moda en contornos (`scripts/logotipo.py`). El detalle está en [Identidad y sistema de diseño](docs/diseno/identidad-y-sistema-de-diseno.md).
- La paleta es esmeralda y oro sobre marfil claro; el modo oscuro es un verde bosque en capas que no llega al negro, y cada sección de la portada toma su ambiente de color. Las imágenes son fotos editoriales de abogados y capturas reales del producto ([Imágenes del producto](docs/diseno/imagenes.md)).
- El objetivo de accesibilidad es WCAG 2.2 AAA. Las pruebas de la paleta comprueban combinaciones de texto y superficie en ambos temas. La auditoría registra qué vistas se comprobaron con axe-core, teclado y mediciones directas, y qué queda por verificar. [Criterios y alcance](docs/diseno/criterios-ux-accesibilidad.md)
- Responsive desde 360 px. En celular el menú del espacio de trabajo es un cajón lateral; en escritorio, una columna que se puede compactar a íconos y cuyos grupos se pliegan.
- Movimiento con propósito: transiciones entre pantallas con View Transitions, indicador del menú que se desliza, diálogos y menús que crecen desde su origen. Todo respeta `prefers-reduced-motion`.
- Cada pantalla se ordena por lo que más se usa. El inicio pone arriba la acción principal y lo que la bloquea, y una cuenta nueva ve «Primeros pasos», que se marcan solos. El caso abre en sus pruebas, el formulario agrupa los datos del caso y los del proceso, y las tareas tienen plazos de un toque.
- Las fotos no cortan caras en ningún ancho de pantalla: cada una tiene su punto focal en `src/config/fotos.ts` ([Imágenes del producto](docs/diseno/imagenes.md)).

## Tecnologías

- Backend: Python, FastAPI, SQLAlchemy y Alembic.
- Frontend: React, TypeScript y Vite.
- Base de datos: PostgreSQL.
- Contenedores: Docker y Docker Compose.

## Estructura del repositorio

| Carpeta | Contenido |
| --- | --- |
| `backend/app` | API FastAPI y trabajador: `api` (rutas), `services` (reglas), `models`, `schemas`, `adapters` (correo, almacenamiento, llaves, sellado), `worker` |
| `backend/migrations` | Migraciones de Alembic, una por cambio de esquema |
| `backend/tests` | Pruebas del backend; `fixtures/sellos` guarda sellos RFC 3161 reales |
| `frontend/src` | Interfaz React (detalle en la sección Frontend) |
| `frontend/public` | Archivos publicados tal cual: marca, fotografías, íconos y `theme.js` |
| `infra` | Compose de desarrollo y producción, Caddy, AWS y PostgreSQL |
| `docs/adr` | Decisiones de arquitectura, una por archivo |
| `docs/diseno` | Identidad, sistema de diseño e imágenes |
| `docs/operacion` | Producción, observabilidad, integraciones, credenciales y notas de cada versión |

## Desarrollo

### Requisitos

- Python 3.14 con uv 0.13.7 o posterior. La versión exacta de Python está fijada en `backend/.python-version` y la de uv en la CI y en `backend/Dockerfile`.
- Node.js 26 con pnpm 12.
- Docker Engine 29 con Docker Compose 5. En Windows se ejecuta dentro de WSL 2.
- Visual Studio Code con las extensiones que recomienda el repositorio.

### Servicios locales

PostgreSQL y Mailpit (captura de correos) corren en contenedores. Sus puertos solo escuchan en 127.0.0.1 y sus datos se guardan en volúmenes de Docker. En desarrollo los archivos cifrados de las evidencias se guardan en una carpeta local, así que no hace falta emular el almacenamiento de producción.

1. Copia `infra/.env.example` como `infra/.env` y define las cuatro claves, cada una distinta. Ese archivo nunca entra al repositorio.
2. Desde la raíz del repositorio:

```powershell
docker compose -f infra/compose.dev.yaml up -d   # levantar los servicios
docker compose -f infra/compose.dev.yaml ps      # revisar su estado
docker compose -f infra/compose.dev.yaml down    # apagarlos sin borrar los datos
```

| Servicio | Dirección |
| --- | --- |
| PostgreSQL | 127.0.0.1:5432 |
| Mailpit, SMTP | 127.0.0.1:1025 |
| Mailpit, bandeja web | http://127.0.0.1:8025 |

En su primer arranque, con el volumen vacío, PostgreSQL ejecuta `infra/postgres/bootstrap.sql`: crea los tres usuarios de ALETHEIA y una segunda base, `aletheia_test`, para las pruebas del backend. Si cambias alguna clave de `infra/.env`, recrea el volumen con `docker compose -f infra/compose.dev.yaml down -v`; ese comando borra los datos locales.

| Usuario | Quién lo usa | Puede |
| --- | --- | --- |
| `aletheia` | Administración manual | Todo; la aplicación nunca se conecta con él |
| `aletheia_owner` | Migraciones de Alembic | Crear y modificar el esquema |
| `aletheia_app` | API y trabajador | Leer y escribir datos, sin cambiar el esquema |
| `aletheia_support` | Consultas de soporte | Solo leer |

### Backend

```powershell
cd backend
uv sync
Copy-Item .env.example .env
```

Abre `backend/.env` y reemplaza cada `CLAVE` por la del usuario correspondiente en `infra/.env`. Ese archivo nunca entra al repositorio.

| Variable | Obligatoria | Valor en desarrollo |
| --- | --- | --- |
| `ALETHEIA_DATABASE_URL` | Sí | `postgresql+psycopg://aletheia_app:CLAVE@127.0.0.1:5432/aletheia` |
| `ALETHEIA_ENVIRONMENT` | No | `development`; los otros valores son `test` y `production` |
| `ALETHEIA_LOG_LEVEL` | No | `DEBUG`; fuera de `development` solo se aceptan `INFO`, `WARNING` y `ERROR` |
| `ALETHEIA_MIGRATION_DATABASE_URL` | Solo para migraciones | `postgresql+psycopg://aletheia_owner:CLAVE@127.0.0.1:5432/aletheia` |
| `ALETHEIA_DATABASE_PASSWORD_PARAMETER` y `ALETHEIA_MIGRATION_DATABASE_PASSWORD_PARAMETER` | Solo en producción | No se definen: fuera de producción la API las rechaza |
| `ALETHEIA_SMTP_HOST` y `ALETHEIA_SMTP_PORT` | No | `127.0.0.1` y `1025`, el Mailpit de Compose |
| `ALETHEIA_TOKEN_SIGNING_KEY` | Sí, para los enlaces de los correos y las sesiones | Al menos 32 caracteres aleatorios: `uv run python -c "import secrets; print(secrets.token_urlsafe(48))"`. En producción se lee de Parameter Store |
| `ALETHEIA_GOOGLE_CLIENT_ID` y `ALETHEIA_GOOGLE_CLIENT_SECRET` | Solo para activar Google | Credenciales de un cliente web; retorno exacto `http://localhost:5173/api/v1/auth/google/callback`. El secreto de producción se lee de Parameter Store |
| `ALETHEIA_DEV_PUBLIC_URL` | No | `http://localhost:5173`, la dirección de los enlaces fuera de producción |
| `ALETHEIA_LOCAL_KEY_PATH` | Sí, fuera de producción | `../infra/dev-key.pem`, la llave con la que se envuelven las llaves de los casos. En producción no se define: la maestra vive en AWS KMS y la API rechaza la variable |

La llave local se genera una sola vez, desde `backend/`. `*.pem` está en `.gitignore`, así que `infra/dev-key.pem` nunca entra al repositorio:

```powershell
uv run python -c "from cryptography.hazmat.primitives import serialization as s; from cryptography.hazmat.primitives.asymmetric import rsa; k = rsa.generate_private_key(public_exponent=65537, key_size=3072); open('../infra/dev-key.pem', 'wb').write(k.private_bytes(s.Encoding.PEM, s.PrivateFormat.PKCS8, s.NoEncryption()))"
```

Si se pierde o se reemplaza esa llave, los casos creados con ella dejan de poder abrirse en ese equipo: solo sirve para desarrollo.

Con los servicios de Compose encendidos:

```powershell
uv run python -m uvicorn app.main:create_app --factory
```

| Dirección | Contenido |
| --- | --- |
| http://127.0.0.1:8000/api/v1/health | Estado de la API y de la base de datos: 200 o 503 |
| http://127.0.0.1:8000/api/v1/docs | Documentación interactiva de la API |

Los correos y las demás tareas en segundo plano los ejecuta el trabajador, en otra terminal y desde `backend/`:

```powershell
uv run python -m app.worker
```

Toma las tareas de la tabla `jobs` y reintenta las que fallan con espera creciente. Fuera de producción todo correo va a Mailpit, así que se lee en http://127.0.0.1:8025 y nunca sale a internet. Con Ctrl+C termina la tarea en curso antes de salir.

Si falta una variable obligatoria o tiene un valor inválido, la API no arranca e indica el campo sin mostrar su valor. Los registros salen en JSON por la salida estándar; cada petición lleva un `request_id`, que también viaja en la cabecera `X-Request-ID` y en cada respuesta de error.

### Migraciones de la base de datos

El esquema se construye con migraciones de Alembic guardadas en `backend/migrations`. Desde `backend/` y con los servicios de Compose encendidos:

```powershell
uv run alembic upgrade head
uv run alembic current
```

El primer comando aplica las migraciones pendientes y el segundo muestra en qué versión está la base. Para revisar el SQL de una migración sin tocar la base, agrega `--sql` al primero.

Alembic se conecta con `ALETHEIA_MIGRATION_DATABASE_URL`, es decir, con `aletheia_owner`, y se niega a correr como superusuario: si lo hiciera, las tablas quedarían a nombre del administrador y los permisos de la aplicación no se aplicarían. Las migraciones nuevas se crean con `uv run alembic revision -m "descripción"`, y Ruff las corrige y formatea al generarlas.

### Aislamiento por organización

Las tablas que pertenecen a una organización tienen Row-Level Security: PostgreSQL solo entrega y acepta filas de la organización fijada en la transacción. Todo código que use una sesión de SQLAlchemy sobre esas tablas fija antes el contexto:

```python
from app.db.tenancy import TenantContext, set_tenant

set_tenant(session, TenantContext(organization_id=organizacion, user_id=persona))
```

Sin contexto, las consultas no devuelven filas y las escrituras se rechazan. Es aislamiento lógico contra consultas mal escritas o filtros olvidados, no una barrera frente a quien tenga las credenciales de `aletheia_app`, que puede fijar cualquier contexto (ADR-039). La cadena de custodia solo admite inserciones y la base calcula el hash de cada evento; `app.services.custody_chain` lo verifica por su cuenta, sin funciones de la base (ADR-037). Un caso se elimina únicamente con la función `purge_case`, que comprueba que lo pida la persona de la sesión con rol de propietario o administrador y primero deja la constancia de eliminación.

### Sesiones y protección contra CSRF

Al ingresar, la API entrega dos cookies HttpOnly, Secure y SameSite=Strict: la de acceso, de 10 minutos, y la de renovación, que solo viaja a `/api/v1/auth` (ADR-007 y ADR-028). Una ruta que exige sesión declara la dependencia `get_principal`:

```python
from app.api.deps import get_principal
from app.services.sessions import Principal

def ruta(principal: Annotated[Principal, Depends(get_principal)]) -> ...:
```

La dependencia comprueba en cada petición que la sesión siga viva, responde 401 si no, y deja fijado el contexto de la organización de la persona. `Principal` trae la persona, su sesión, su organización y su rol.

Las rutas que gestionan el equipo, como las de `/api/v1/organization`, declaran `get_manager` en su lugar: además de la sesión exige que la persona sea propietaria o administradora (RN-008) y responde 403 con MSG-010 a los demás roles. Los servicios vuelven a comprobar el rol, así que la autorización no depende de que una ruta recuerde pedir la dependencia.

Toda petición que cambia algo (POST, PUT, PATCH o DELETE) debe llevar el encabezado `X-Aletheia-Request: 1`; sin él, o si viene de otro sitio, la API responde 403. La interfaz lo envía siempre. Para probar la API desde PowerShell 7 hay que agregarlo:

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/auth/login `
    -Headers @{ "X-Aletheia-Request" = "1" } -ContentType "application/json" `
    -Body '{"email": "ana@example.com", "password": "su contraseña"}'
```

Las cookies son Secure, así que en desarrollo el navegador solo las guarda en `http://localhost:5173`, que trata como origen seguro; con `127.0.0.1` no las guarda.

### Verificación de persona

Ingresar, crear una cuenta, recuperar la contraseña y reenviar la verificación del correo exigen el encabezado `X-Aletheia-Captcha` con la solución de un reto de prueba de trabajo (`backend/app/services/captcha.py`). `GET /api/v1/auth/captcha` entrega el reto firmado con HMAC; el navegador busca el número que produce su SHA-256 en un hilo aparte (`frontend/src/features/captcha`) y lo envía. Cada solución sirve una vez y vence a los 10 minutos; las usadas se guardan en `captcha_solutions` hasta que vencen. No hay servicios de terceros ni cookies.

`ALETHEIA_CAPTCHA_MAXNUMBER` ajusta la dificultad (60 000 por omisión, menos de un segundo en un equipo corriente). La suite del backend la apaga con `captcha_required` y la prueba aparte en `tests/test_captcha.py`; en producción la configuración rechaza apagarla. En el frontend, `src/test/setup.ts` reemplaza el cálculo por una solución fija y `features/captcha/captcha.test.tsx` prueba el real.

### Contrato de la API

El backend guarda su contrato OpenAPI en `backend/openapi.json`, y el frontend genera desde ese archivo sus tipos y su cliente HTTP en `frontend/src/api/generated` (ADR-008 y ADR-020). Ninguno de los dos se edita a mano. Cada vez que cambie una ruta, un esquema o la versión de la API, se regeneran ambos y se guardan en el mismo commit que el cambio:

```powershell
cd backend
uv run python -m app.contract
cd ../frontend
pnpm api:generate
```

La prueba `tests/test_contract.py` falla si el contrato guardado no coincide con la API o si su versión no es la de `pyproject.toml`, y la CI falla si el cliente generado no coincide con el contrato. Los errores se documentan como Problem Details: `Problem` para cualquier 4xx o 5xx y `ValidationProblem` para los 422.

### Frontend

```powershell
cd frontend
pnpm install
pnpm dev
```

En desarrollo, Vite reenvía `/api` a la API local en el puerto 8000, así que la interfaz llama al mismo origen, igual que en producción detrás de Caddy.

El código del frontend se organiza así (ADR-021):

| Carpeta | Contenido |
| --- | --- |
| `src/routes` | Las rutas del sitio con React Router y `QueryRoot`, el proveedor de TanStack Query del acceso y del espacio de trabajo |
| `src/layouts` | Los marcos que comparten varias páginas, como el encabezado y el pie del sitio público |
| `src/pages` | Una página por ruta |
| `src/features/<dominio>` | Componentes y funciones de un dominio, por ejemplo `billing` para planes y precios |
| `src/components/ui` | Componentes del sistema de diseño que usan varias páginas: botón, campo, huella, número de radicado, insignia de estado e íconos (`icons.tsx`) |
| `src/features/landing` | Las secciones de la página de inicio, una por archivo |
| `src/features/legal` | El texto de las cuatro políticas legales, uno por archivo, que muestra la página `/legal/<política>` |
| `src/features/consent` | El panel de cookies y la elección del visitante, que se guarda en el almacenamiento local del navegador |
| `src/styles` | Los tokens del sistema de diseño y los estilos globales |
| `src/config` | Datos del sitio que se repiten: el correo de contacto, las rutas públicas y, en `legal.ts`, la versión vigente de las políticas y los datos del responsable |
| `src/test` | Lo que comparten las pruebas: configuración, catálogo de ejemplo y revisión con axe |
| `public` | Archivos que se publican tal cual: íconos, imagen para redes y `robots.txt` |
| `src/seo` | Título, descripción y dirección canónica de cada página pública (`paginas.ts`, `fichas.ts` y `contenidos.ts`), los datos estructurados y la entrada del prerender que usa `scripts/prerender.mjs` al construir para escribir el HTML de cada página, `404.html`, `sitemap.xml` y las rutas de la aplicación para Caddy |
| `src/api/generated` | El cliente generado desde el contrato; no se edita a mano |
| `src/api/runtimeConfig.ts` | La configuración con que nace el cliente generado: el encabezado propio que la API exige contra CSRF |

El acceso y el espacio de trabajo piden los datos de la API con TanStack Query y las opciones que genera Hey API, por ejemplo `useQuery(readMeOptions())`. El proveedor lo monta `src/routes/QueryRoot.tsx`, que se descarga con esas pantallas. El sitio público no usa TanStack Query: el inicio y la página de precios leen el catálogo de planes con `usePlanCatalog()` (`src/features/billing/catalog.tsx`), un `fetch` pequeño que la landing carga sin el resto del cliente.

Los estilos de cada componente van en su archivo `.module.css` y usan solo las variables de `src/styles/tokens.css` (ADR-060). Una prueba falla si algún archivo usa los nombres del sistema anterior, como `--color-ink-900`. Al imprimir, `tokens.css` cambia los tonos de texto, enlaces y estados a tinta oscura sobre blanco.

Los íconos se importan solo de `src/components/ui/icons.tsx`: Phosphor en peso regular, copiado en `src/components/ui/icons/` con un archivo por ícono, más los propios dibujados con `crearPropio` (sello, cadena, paquete, sol, luna, pantalla, panel lateral, pulso y etiqueta). Para agregar uno, se copia su trazado regular de Phosphor en un archivo nuevo de esa carpeta, igual a los demás, y se exporta desde `icons.tsx`. Como cada ícono vive en su archivo, cada pantalla descarga solo los que dibuja.

Las fuentes son Schibsted Grotesk para la interfaz, Bodoni Moda para los títulos y las cifras, y Geist Mono para el código, alojadas en el propio sitio con subconjunto latino (`src/styles/fonts.css`). Mientras cargan se ve un respaldo del sistema con sus métricas, y Schibsted Grotesk se precarga en `index.html`. El comprobante en PDF usa las mismas fuentes en TTF estático, generadas con `backend/scripts/fuentes_pdf.py`.

La landing tiene un presupuesto de carga (especificación de identidad, sección 8): menos de 120 KB de JavaScript inicial comprimido y menos de 36 KB de CSS. El script `frontend/scripts/check-bundle-budget.mjs` mide la entrada y sus dependencias estáticas al ejecutar `pnpm build`; las secciones debajo del primer pantallazo llegan aparte (`src/features/landing/BelowFold.tsx`). Todo el movimiento de la portada es CSS, sin JavaScript adicional.

Las políticas legales comparten una sola versión y fecha de vigencia, definidas en `src/config/legal.ts`. Si un cambio de texto altera derechos u obligaciones, se sube la versión ahí y en ningún otro lugar: el registro guarda qué versión aceptó cada persona.

El sitio solo usa las cookies de sesión. La medición de rendimiento es la única herramienta opcional y se carga únicamente si `hasCookieConsent("analytics")` devuelve `true`; una herramienta nueva sube `CONSENT_VERSION` en `src/features/consent/cookieConsent.ts` para que el panel vuelva a preguntar. Lo que se guarda en el almacenamiento local se declara en `src/config/browserStorage.ts`, y la política de cookies lo lista solo.

Las pantallas bajo `/app` exigen sesión. Su marco, `AppShell`, consulta `GET /api/v1/me` antes de mostrar nada: sin sesión lleva a `/ingresar` (si la sesión venció, con el aviso MSG-012) y, al entrar, la persona vuelve a la pantalla que intentaba abrir. El menú lateral (`WorkspaceNav`) lista las secciones que ya existen, en grupos plegables, y cada persona ve solo las de su rol (sección Qué hace cada rol). Las preferencias del menú se recuerdan en el navegador. Cualquier cuenta puede abrir y consultar sus propias solicitudes de soporte. En el equipo de un caso, un propietario, administrador o abogado asignado puede agregar a personas de su despacho o retirarlas solo de ese caso; cada cambio queda en su cadena de custodia. Una sección nueva se agrega en `GROUPS`, con su regla de visibilidad si la tiene.

Las pruebas de componentes usan Vitest, Testing Library y axe-core (ADR-022). Cada prueba vive junto al archivo que prueba, con el sufijo `.test.tsx`. `pnpm test` las ejecuta una vez y `pnpm test:watch` las repite cada vez que se guarda un archivo.

La consola de la plataforma vive en `src/pages/platform`, una pantalla por archivo, con sus utilidades compartidas (`shared.tsx`, `labels.ts`, `pager.ts`, `csv.ts`).

### Revisiones antes de cada commit

El repositorio usa pre-commit para revisar cada commit antes de crearlo. Bloquea secretos con Gitleaks, llaves privadas, archivos de más de 500 KB y marcas de conflicto sin resolver, y normaliza los saltos de línea a LF.

Después de clonar el repositorio, en PowerShell:

```powershell
winget install --id Gitleaks.Gitleaks --exact
uv tool install pre-commit
pre-commit install
```

Gitleaks se instala aparte porque el gancho usa la copia del sistema: la que compila pre-commit queda bloqueada por el control de aplicaciones de Windows.

### Revisiones antes de abrir un pull request

Cada pull request pasa por la integración continua, que ejecuta las mismas revisiones de esta sección. Correrlas antes en el equipo evita esperar a que GitHub encuentre el error.

Backend, desde `backend/` y con los servicios de Compose encendidos:

```powershell
uv run ruff check
uv run ruff format --check
uv run mypy
$env:ALETHEIA_TEST_DATABASE_URL = ((Get-Content .env | Where-Object { $_ -like 'ALETHEIA_DATABASE_URL=*' }) -split '=', 2)[1].Trim() -replace '/aletheia$', '/aletheia_test'
$env:ALETHEIA_TEST_MIGRATION_DATABASE_URL = ((Get-Content .env | Where-Object { $_ -like 'ALETHEIA_MIGRATION_DATABASE_URL=*' }) -split '=', 2)[1].Trim() -replace '/aletheia$', '/aletheia_test'
uv run pytest
```

Las pruebas del correo envían a Mailpit y leen lo que llegó en http://127.0.0.1:8025; si Mailpit está en otra dirección, se indica en `ALETHEIA_TEST_MAILPIT_URL`. Las pruebas usan la base `aletheia_test`, nunca la de desarrollo. Al empezar reconstruyen su esquema con las migraciones, y cada prueba corre dentro de una transacción que se deshace al terminar, así que no dejan datos. Las dos variables toman las URL de `backend/.env` y solo cambian el nombre de la base, de modo que la clave no aparece en pantalla ni en el historial de PowerShell. pytest muestra los fallos en formato corto, sin los argumentos de las pruebas, para que la URL tampoco aparezca en su salida.

Frontend, desde `frontend/`:

```powershell
pnpm api:generate
git status --short src/api/generated
pnpm lint
pnpm format:check
pnpm test
pnpm build
```

El segundo comando no debe listar nada: si lista archivos, el cliente generado no estaba al día.

## Pruebas

| Capa | Qué cubre | Cómo se corre |
| --- | --- | --- |
| Backend | Cerca de mil pruebas con pytest contra PostgreSQL real: reglas, permisos y Row-Level Security, migraciones de ida y vuelta, plazos legales, trabajador | Sección Revisiones antes de abrir un pull request |
| Frontend | Unas 800 pruebas con Vitest: componentes, pantallas con la API simulada, axe-core, contraste de la paleta en los dos modos, contratos de CSS | `pnpm test` desde `frontend/` |
| Presupuesto | JavaScript inicial de la portada menor a 125 KB comprimido | `pnpm build` |

Antes de publicar conviene recorrer la app en el navegador en 375, 768, 1024 y 1440 px y en los dos modos de color.

## Producción

Producción corre en AWS (ADR-017) y se despliega desde GitHub Actions, con aprobación manual, al subir una etiqueta firmada (ADR-018). La infraestructura, el despliegue y cómo operarlos están en `docs/operacion/produccion.md`.

En producción la API no recibe claves. Su URL llega sin clave y la API la lee de Parameter Store al arrancar, con el rol de la máquina. Si se define el parámetro, la URL no puede traer clave; y en producción el parámetro es obligatorio.

| Variable | Valor en producción |
| --- | --- |
| `ALETHEIA_ENVIRONMENT` | `production` |
| `ALETHEIA_LOG_LEVEL` | `INFO` |
| `ALETHEIA_DATABASE_URL` | `postgresql+psycopg://aletheia_app@postgres:5432/aletheia` |
| `ALETHEIA_DATABASE_PASSWORD_PARAMETER` | `/aletheia/prod/postgres/app-password` |
| `ALETHEIA_TOKEN_SIGNING_KEY_PARAMETER` | `/aletheia/prod/app/token-signing-key` |
| `ALETHEIA_GOOGLE_CLIENT_ID` | Identificador público del cliente web de Google; obligatorio en producción |
| `ALETHEIA_GOOGLE_CLIENT_SECRET_PARAMETER` | `/aletheia/prod/google/client-secret`; obligatorio en producción |
| `ALETHEIA_MIGRATION_DATABASE_URL` | `postgresql+psycopg://aletheia_owner@postgres:5432/aletheia` |
| `ALETHEIA_MIGRATION_DATABASE_PASSWORD_PARAMETER` | `/aletheia/prod/postgres/owner-password` |
| `ALETHEIA_EVIDENCE_BUCKET` | El bucket S3 de evidencias y paquetes de exportación (`docs/operacion/produccion.md`) |
| `AWS_DEFAULT_REGION` | `us-east-2` |

Para publicar una versión:

1. En la rama `release/X.Y.Z`, sube la versión en `backend/pyproject.toml`, `backend/app/main.py` y `frontend/package.json`, regenera el contrato y el cliente (sección Contrato de la API) y abre el pull request hacia `develop`.
2. Con el pull request integrado, crea la etiqueta firmada sobre `develop` y súbela:

```powershell
git switch develop
git pull --ff-only
git tag -s vX.Y.Z -m "ALETHEIA X.Y.Z"
git push origin vX.Y.Z
```

3. En la pestaña Actions de GitHub, abre la ejecución de Publicar y aprueba el despliegue cuando lo pida.

## Derechos de autor

Este repositorio es público para consulta y evaluación, pero no incluye licencia de uso. El código conserva todos los derechos de autor y no puede copiarse, modificarse ni distribuirse sin autorización escrita del autor.

© 2026 Juan Diego Acevedo Calderón.
