# Producción en AWS

Registro de la infraestructura de producción de ALETHEIA según ADR-017 y de su despliegue según ADR-018: qué existe, cómo quedó configurado y cómo se comprobó. Aquí no hay claves, contraseñas ni llaves privadas. Las claves viven en Parameter Store y la llave SSH solo en el equipo del administrador.

Los identificadores reales de la cuenta (ID de cuenta, IP elástica, ARN de KMS, ID de instancia, nombres de bucket) se mantienen en el runbook interno, fuera de este repositorio público, porque identifican la infraestructura en producción. Esta página documenta el diseño y las comprobaciones sin exponer esos valores.

Última actualización: 17/11/2026, con el endurecimiento de PostgreSQL y de la red `frontal` de la auditoría de seguridad.

## Cuenta y costos

| Elemento | Valor |
| --- | --- |
| Cuenta | Plan gratuito de AWS, con MFA activado |
| Región | us-east-2 (Ohio) |
| Créditos | 200 USD después de completar las cinco actividades de bienvenida. El plan gratuito vence el 29/04/2027 |
| Presupuesto | `aletheia-mensual`: 30 USD al mes sin contar créditos, con alertas al 50 y al 80 % |

## Instancia

| Elemento | Valor |
| --- | --- |
| Nombre | `aletheia-prod` |
| Tipo | t3.small x86 (2 vCPU y 2 GB) |
| Sistema | Debian 13 (trixie), kernel `6.12.113+deb13-cloud-amd64` |
| Disco | EBS gp3 de 30 GiB, cifrado con la llave `aws/ebs` desde el 23 de noviembre de 2026 |
| IP elástica | Fija, reservada para el dominio; el valor real está en el runbook interno |
| Metadatos | IMDSv2 obligatorio, con límite de saltos 2 para que los contenedores reciban las credenciales del rol |
| Perfil de instancia | `aletheia-prod-instancia` |
| Grupo de seguridad | `aletheia-prod-sg`: el 22 solo desde la IP pública del administrador, nunca desde `0.0.0.0/0`; el 80 y el 443 abiertos a internet para Caddy |

## Acceso por SSH

- Usuario `admin`, solo con llave y frase de paso. Sin contraseña y sin acceso directo como root: lo fija `/etc/ssh/sshd_config.d/10-aletheia.conf`.
- La dirección del servidor y la ruta de la llave están en el runbook interno. Esa llave solo sirve para el servidor; la que firma commits y etiquetas es otra.
- Si el 22 deja de responder y no se puede corregir a tiempo, Session Manager abre una consola desde el navegador: EC2 > Instances > `aletheia-prod` > Connect > Session Manager.
- Si la conexión da timeout, casi siempre cambió la IP pública del administrador. Se corrige en EC2 > Security Groups > `aletheia-prod-sg` > Edit inbound rules: en la regla del puerto 22, Source pasa a My IP.
- En la actualización completa del sistema se conservó el `sshd_config` local. La versión que traía el paquete quedó en `/etc/ssh/sshd_config.ucf-dist`.
- Los comandos de Linux funcionan solo dentro del servidor, después de que `ssh` conecta. En PowerShell fallan.

## Red y DNS

- El dominio se compró en Hostinger y su DNS sigue ahí: el registro `A` apunta a la IP elástica del servidor y `CNAME www` al dominio principal, los dos con TTL de 300 segundos. El certificado lo saca Caddy; la sección SSL de Hostinger no aplica.
- El correo también depende de este DNS. Hostinger publica el MX, el SPF de la raíz y las firmas `hostingermail-*` del buzón de contacto. Amazon SES usa tres CNAME `*._domainkey` hacia `dkim.amazonses.com`, y `bounce` lleva su propio MX y su SPF, así que el SPF de la raíz no se toca. El único DMARC es `_dmarc`, con `p=none` y los informes dirigidos al buzón de contacto.
- No hay registros AAAA ni CAA. Un AAAA que apunte a otra parte hace fallar la validación de Let's Encrypt, y la máquina no tiene IPv6.
- LLMNR y mDNS quedaron apagados en `/etc/systemd/resolved.conf.d/10-aletheia.conf`. Venían activos en la imagen de Debian y no tienen función en un servidor en la nube.

## Docker

- Docker Engine 29.9.2 y Compose v5.6.1, instalados desde el repositorio oficial de apt (`/etc/apt/sources.list.d/docker.sources`). Son las mismas versiones de desarrollo: cuando se actualiza uno, se actualiza el otro.
- Arranca con la máquina, y `admin` pertenece al grupo `docker`.
- `/etc/docker/daemon.json` deja registros locales con rotación, para que no llenen el disco. Con `live-restore`, los contenedores siguen corriendo mientras se reinicia el servicio de Docker:

```json
{
  "log-driver": "local",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "live-restore": true
}
```

## Amazon S3

| Bucket | Uso | Reglas de ciclo de vida |
| --- | --- | --- |
| Evidencias (nombre real en el runbook interno) | Evidencias cifradas y paquetes exportados | `borrar-subidas-incompletas`: descarta al día las subidas que no terminaron |
| Respaldos (nombre real en el runbook interno) | Copias diarias de PostgreSQL (TT-011) | `borrar-subidas-incompletas` y `retencion-7-dias`: borra cada copia a los 7 días |

Los dos buckets tienen el acceso público bloqueado, las ACL desactivadas y cifrado SSE-S3. No usan versionado ni Object Lock. La política `SoloHTTPS` rechaza toda petición que no llegue por TLS.

Hay dos detalles que el código debe tener en cuenta:

- Como el rol no puede listar el bucket de evidencias, S3 responde 403 y no 404 cuando un objeto no existe. El adaptador de almacenamiento lo trata como no encontrado.
- La regla de 7 días cuenta hasta la medianoche UTC siguiente y AWS borra con demora. TT-011 fija un margen para `backups_expire_at` (Arquitectura 8.11).

Qué hay en el bucket de evidencias y quién lo borra:

| Clave | Contenido | Se borra cuando |
| --- | --- | --- |
| `evidences/<uuid>` | Originales de evidencia y también las copias que el despacho sube al portal del cliente (ADR-054), cifrados con la llave del caso | Se quita el documento del portal, o se elimina el caso (ADR-055). Una evidencia suelta nunca se borra sola |
| `exports/<uuid>.zip` | Paquetes de preservación | Vencen a las 24 horas, o se elimina el caso |

Las copias del portal usan el mismo prefijo que la evidencia a propósito: la política del rol de la máquina no distingue prefijos y no hay que tocarla. La eliminación de un caso la hace la tarea `case_purge`, que borra los objetos antes de llamar a `purge_case`; si un borrado falla, la tarea se reintenta y el expediente no se elimina con restos.

## AWS KMS

| Elemento | Valor |
| --- | --- |
| Alias | `alias/aletheia-prod-maestra` |
| ARN | En el runbook interno |
| Tipo | RSA_3072, uso cifrar y descifrar, una sola región |
| Política de la llave | La predeterminada: los permisos se conceden por IAM |
| Uso | Envolver con `RSAES_OAEP_SHA_256` la llave de cada caso (ADR-014) |
| Operaciones | La API llama a `Encrypt` al abrir un caso y llamará a `Decrypt` al leer su evidencia, siempre con `RSAES_OAEP_SHA_256`. En producción no hay llave local: la API rechaza `ALETHEIA_LOCAL_KEY_PATH` |

## Amazon SES

| Elemento | Valor |
| --- | --- |
| Identidad | El dominio de producción, verificado el 01/11/2026 en us-east-2 |
| Autenticación | Easy DKIM con llaves de 2048 bits, MAIL FROM `bounce.<dominio>` y DMARC. Gmail confirmó SPF, DKIM y DMARC en `PASS` |
| Remitente | `ALETHEIA`, con las respuestas al buzón de contacto |
| Envío | Solo el trabajador, con la API v2 y el rol de la máquina. No hay credenciales SMTP |
| Lista de supresión | La de la cuenta, activa para rebotes y quejas |
| Plan | Essentials, que cobra 0,16 USD por cada 1.000 correos y se paga con los créditos |
| Producción | Acceso de producción habilitado y envío activo, comprobados el 13/11/2026 con `sesv2:GetAccount`; cuota actual de 50.000 mensajes al día y 14 por segundo |

En desarrollo y en la CI el correo va a Mailpit y nunca sale a internet; la regla vive en `app/adapters/email.py` y depende solo de `ALETHEIA_ENVIRONMENT`.

## IAM

El rol `aletheia-prod-instancia` tiene tres políticas: `aletheia-prod-acceso` para los datos, `aletheia-prod-correo` para enviar correo y `aletheia-ssm-agente` para Systems Manager. Llega a la máquina por el perfil de instancia del mismo nombre. Nada que no esté en esta tabla está permitido.

| Servicio | Recurso | Permitido |
| --- | --- | --- |
| S3 | Bucket de evidencias | `GetObject`, `PutObject`, `DeleteObject` y `AbortMultipartUpload`. No puede listar |
| S3 | Bucket de respaldos | `GetObject`, `PutObject`, `AbortMultipartUpload` y `ListBucket`. No puede borrar |
| KMS | La llave maestra | `Encrypt` y `Decrypt`, solo con `RSAES_OAEP_SHA_256` |
| Parameter Store | Parámetros bajo `/aletheia/prod/` | `GetParameter`, `GetParameters` y `GetParametersByPath`. No puede escribir |
| SES | Identidades de la cuenta en us-east-2 | `SendEmail` con la API v2, solo desde el remitente de notificaciones y con el nombre `ALETHEIA` |
| Systems Manager | El agente de la máquina | Registrarse, recibir órdenes de Run Command y abrir sesiones de Session Manager (`ec2messages` y `ssmmessages`) |

La política de correo aún nombra todas las identidades de la cuenta: se configuró así cuando SES estaba en sandbox y exigía autorización sobre la identidad del destinatario. SES ya tiene acceso de producción. Las condiciones `ses:FromAddress`, `ses:FromDisplayName` y `ses:ApiVersion` restringen el remitente; el alcance de `Resource` puede reducirse en una revisión separada, con una prueba de envío después del cambio.

Desde HU-015 la API llama a `Encrypt` de KMS cada vez que se abre un caso. HU-018, publicada en v0.4.4, usa `Decrypt` para abrir la llave de ese caso antes de cifrar una evidencia. Si KMS no responde o niega la operación, la API devuelve 503 sin registrar la evidencia; al abrir un caso también evita dejar filas incompletas.

El sello externo RFC 3161 de cada evidencia (HU-020) ya pide el sello a DigiCert, con Sectigo como respaldo, en una tarea `tsa_stamp` que se encola al subir la evidencia (`app/adapters/stamping.py`, `app/services/evidence_stamp.py`). La construcción de cada paquete también sella la cabeza exacta de la cadena que incorpora, persiste el token con su número de evento y huella, y lo incluye como `custody/head.tsr`. Además, cada nuevo evento programa atómicamente un trabajo `custody_anchor` para 24 horas después; el trabajador sella la cabeza más reciente y omite la operación si esa versión ya está anclada. La migración 0033 programa de inmediato los casos preexistentes.

La versión `v1` de la política administrada `aletheia-prod-acceso` nombra el ARN de la llave, restringe el algoritmo a `RSAES_OAEP_SHA_256` y autoriza `Encrypt` y `Decrypt`. Se comprobó en AWS el 13/11/2026. `Encrypt` recibe el alias como `KeyId`; `Decrypt` recibe el ARN guardado con cada caso.

### Comprobación de KMS para HU-015

**Aprobada el 13/11/2026.** Una orden de SSM se ejecutó en `aletheia-prod` con su rol de instancia: cifró bytes aleatorios mediante el alias, los descifró mediante el ARN, comparó ambos archivos sin mostrarlos y eliminó los temporales. Terminó con código 0 y `KMS_WRAP_UNWRAP_OK`. El procedimiento paso a paso y los identificadores de la prueba están en el runbook interno.

Si una repetición responde `AccessDeniedException`, se revisa la política `aletheia-prod-acceso` y la política de la llave antes de publicar.

Para leer un `SecureString` cifrado con la llave `aws/ssm`, el rol no necesita permisos adicionales de KMS.

`aletheia-ssm-agente` reemplaza a la política administrada `AmazonSSMManagedInstanceCore`, que se descartó porque da `ssm:GetParameter` sobre todos los parámetros de la cuenta.

### Usuario de despliegue

GitHub Actions no puede usar OIDC: la política de control de servicios del plan gratuito niega crear proveedores de identidad y no se puede modificar (ADR-018). Por eso el despliegue usa un usuario de IAM propio.

| Elemento | Valor |
| --- | --- |
| Usuario | `/ci/aletheia-github-deploy`, sin consola, con etiquetas `proyecto=aletheia` y `uso=despliegue` |
| Política insertada | `aletheia-despliegue-ssm`: `ssm:SendCommand` solo con el documento `aletheia-desplegar` y solo sobre `aletheia-prod`, más `ssm:GetCommandInvocation` |
| Llave | Una sola, guardada como secretos `AWS_ACCESS_KEY_ID` y `AWS_SECRET_ACCESS_KEY` del entorno `production` de GitHub |
| Comprobación | El simulador de IAM, con la región de Ohio como contexto, da `allowed` con `aletheia-desplegar` e `implicitDeny` con `AWS-RunShellScript` |

La llave se rotó al publicar v1.0.0, el 29 de noviembre de 2026, y desde entonces se rota cada 90 días y ante cualquier sospecha. Los pasos están en [Credenciales de AWS](credenciales-aws.md). Cada llamada del usuario queda en el historial de eventos de CloudTrail, que es gratuito y guarda 90 días.

## Parameter Store

| Parámetro | Tipo | Para qué |
| --- | --- | --- |
| `/aletheia/prod/postgres/admin-password` | SecureString (`aws/ssm`) | Administrador `aletheia`: primer arranque y tareas manuales |
| `/aletheia/prod/postgres/owner-password` | SecureString (`aws/ssm`) | `aletheia_owner`: migraciones |
| `/aletheia/prod/postgres/app-password` | SecureString (`aws/ssm`) | `aletheia_app`: API y trabajador |
| `/aletheia/prod/postgres/support-password` | SecureString (`aws/ssm`) | `aletheia_support`: consultas de solo lectura |
| `/aletheia/prod/app/token-signing-key` | SecureString (`aws/ssm`) | Clave de firma de los enlaces de un solo uso: API y trabajador |
| `/aletheia/prod/google/client-secret` | SecureString (`aws/ssm`) | Secreto OIDC de Google; se crea solo al activar la integración |
| `/aletheia/prod/wompi/private-key` | SecureString (`aws/ssm`) | Llave privada de Wompi: consulta el estado de cada pago |
| `/aletheia/prod/wompi/integrity-secret` | SecureString (`aws/ssm`) | Secreto de integridad: firma cada pago antes de enviarlo a Wompi |
| `/aletheia/prod/wompi/events-secret` | SecureString (`aws/ssm`) | Secreto de eventos: verifica los avisos que Wompi envía al sistema |

Las claves se generaron en CloudShell con 40 letras y números, por una tubería directo a AWS, así que nunca aparecieron en pantalla, en el historial ni como argumento de un comando. El procedimiento exacto está en el runbook interno.

## PostgreSQL

- `infra/compose.prod.yaml` define el proyecto `aletheia-prod` con PostgreSQL 18.6, la misma versión de desarrollo y de la CI. No publica puertos y guarda los datos en el volumen `aletheia-prod_postgres-data`, sobre el disco EBS. El healthcheck consulta por TCP y el contenedor se reinicia solo (`unless-stopped`).
- El servidor tiene una copia del repositorio en `/opt/aletheia`, clonada por HTTPS y sin credenciales de GitHub. Pertenece a root, porque la maneja el agente de SSM, y cada despliegue la deja en la etiqueta que instala.
- El primer arranque se hace una sola vez, con `bash /opt/aletheia/infra/prod/iniciar-postgres.sh`. El script lee las cuatro claves con el rol, levanta PostgreSQL con `compose.prod.init.yaml` para crear los usuarios y luego recrea el contenedor sin ellas. Si el volumen ya existe, se niega a continuar.
- Si el primer arranque falla a mitad de camino, la base queda a medias y se borra con `docker compose -f compose.prod.yaml down --volumes`. Ese comando borra todos los datos, así que solo se usa antes de que exista información real.

| Imagen | Digest |
| --- | --- |
| `postgres:18.6-trixie` | `sha256:979bccfde35445db618c65107d27d08c6c21339d8dc3ad4c830c6633947be0e4` |
| `amazon/aws-cli:2.38.1` | `sha256:733d5be1015825e4038c6016f3fa9954868ddee1f611b73be795a9cc2e706bfd` |

Para revisar el estado:

```bash
cd /opt/aletheia/infra
sudo docker compose --env-file /var/lib/aletheia/despliegue.env -f compose.prod.yaml ps
sudo docker compose --env-file /var/lib/aletheia/despliegue.env -f compose.prod.yaml exec postgres psql -U aletheia -d aletheia -c '\du'
```

## Contenedores

`infra/compose.prod.yaml` define cinco servicios en dos redes. En `frontal` están Caddy y la API; en `datos`, la API, el trabajador, las migraciones y PostgreSQL. Caddy no puede llegar a la base, y solo Caddy publica puertos.

| Servicio | Imagen | Endurecimiento |
| --- | --- | --- |
| `caddy` | `aletheia-web`, por digest | Usuario 10002, solo lectura, sin capacidades salvo abrir puertos, `no-new-privileges`, 256 MB |
| `api` | `aletheia-api`, por digest | Usuario 10001, solo lectura con `/tmp` en memoria, sin capacidades, `no-new-privileges`, 512 MB y healthcheck a `/api/v1/health` |
| `worker` | La misma de la API, con `python -m app.worker` | Igual que la API, 256 MB y 45 segundos para terminar la tarea en curso. Su healthcheck revisa el latido con `python -m app.worker --check` |
| `migrate` | La misma de la API | Igual que la API. Va en el perfil `migraciones` y solo corre con `docker compose run --rm migrate` |
| `postgres` | `postgres:18.6-trixie`, por digest | Solo las capacidades que el entrypoint oficial necesita para arrancar como root y bajar a `postgres` (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETGID`, `SETUID`), `no-new-privileges`, 768 MB. Sin puertos publicados y solo en la red `datos` |

La API, el trabajador y las migraciones reciben la URL de la base sin clave y el nombre de su parámetro. Leen la clave de Parameter Store al arrancar, con el rol de la máquina, así que `docker inspect` no muestra ninguna. En producción la API no publica `/api/v1/docs` ni `/api/v1/openapi.json`.

La red `frontal` tiene una subred fija (172.28.0.0/24, en `infra/compose.prod.yaml`): `backend/Dockerfile` solo acepta las cabeceras `X-Forwarded-*` de uvicorn desde esa subred, en vez de confiar en cualquier origen interno.

Las imágenes base van fijadas por digest en `backend/Dockerfile` e `infra/caddy.Dockerfile`. Según ADR-019, las imágenes base, los entornos de ejecución, uv, pnpm y las acciones de GitHub deben tener más de 14 días de publicados, y las bibliotecas de Python y de JavaScript más de 7; Dependabot, uv y pnpm aplican esas esperas.

## Caddy

- Obtiene y renueva solo el certificado de Let's Encrypt para el dominio de producción y su `www`. Los certificados y la cuenta ACME viven en el volumen `caddy-data`, así que un despliegue no los vuelve a pedir.
- HTTP redirige a HTTPS con 308, y `www` al dominio principal con 301, conservando la ruta.
- Cabeceras en todas las respuestas, también en los errores: CSP solo con `'self'` y `frame-ancestors 'none'`, HSTS de un año con `includeSubDomains` y sin `preload`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP y CORP. No envía la cabecera `Server`.
- Sin API de administración y sin HTTP/3: el grupo de seguridad solo abre el 443 por TCP.
- `/api/*` va a la API con un tope de 1 MiB por cuerpo: solo la subida de evidencias (`POST /api/v1/cases/<id>/evidences`) admite cuerpos de hasta 2,2 GB, con plazos de lectura y escritura de 15 minutos, y la API aplica además el tope exacto del plan de cada cuenta mientras recibe el archivo.
- `/assets/*` se guarda un año en el navegador. `/media/*` y `/brand/*` (nombres sin huella) se guardan una semana con revalidación en segundo plano durante un día más. El HTML se revalida en cada visita.
- Cada página pública tiene su propio HTML, que `pnpm build` genera con `frontend/scripts/prerender.mjs`: título, descripción, dirección canónica, Open Graph, datos estructurados (JSON-LD) y el contenido de la página dentro de `#root`, que React reemplaza al arrancar. Caddy sirve `<ruta>/index.html` si existe; las pantallas de la aplicación sin HTML propio (`/app`, `/ingresar`, los enlaces que llegan por correo) reciben `aplicacion.html` con 200, y cualquier otra dirección recibe `404.html` con estado 404 y `noindex`. La lista de pantallas de la aplicación la genera el build desde `frontend/src/routes` en `rutas-aplicacion.caddy`, que la imagen copia a `/etc/caddy/` y el Caddyfile importa: una ruta nueva en el enrutador no necesita tocar el Caddyfile.
- El build deja junto a cada archivo de texto (HTML, JavaScript, CSS, SVG, JSON, XML) su versión Brotli y gzip, y Caddy las entrega con `file_server { precompressed br gzip }`. `encode zstd gzip` sigue para lo que no traiga la suya, como las respuestas de la API.
- `sitemap.xml` también lo genera el build: las páginas indexables, con la fecha de cada artículo o la de la construcción como `lastmod`. Un artículo nuevo en `frontend/src/content/journal.ts` sale solo en el mapa, con su HTML y sus datos estructurados.
- `/.well-known/security.txt` publica el contacto de seguridad (RFC 9116); su campo `Expires` se renueva cada año.
## Respaldos de PostgreSQL

`infra/prod/respaldar.sh` genera una copia con `pg_dump` en formato personalizado, comprueba que se pueda leer con `pg_restore --list` y la sube al bucket de respaldos con cifrado SSE-S3 y su SHA-256. El rol de la máquina puede escribir pero no borrar; la regla de ciclo de vida descarta cada copia a los 7 días. Un temporizador de systemd la lanza cada día a las 03:30 UTC (22:30 en Colombia).

Instalación, una sola vez y como root en el servidor:

1. Agregar `ALETHEIA_BACKUP_BUCKET=<bucket de respaldos>` a `/etc/aletheia/entorno.env`.
2. `cp /opt/aletheia/infra/prod/systemd/aletheia-respaldo.* /etc/systemd/system/`
3. `systemctl daemon-reload && systemctl enable --now aletheia-respaldo.timer`
4. Probar a mano con `systemctl start aletheia-respaldo.service` y revisar `journalctl -u aletheia-respaldo`.

`infra/prod/ensayar-restauracion.sh` ensaya la restauración sin tocar producción: copia la base, la restaura en una base temporal, compara el esquema y las filas de las tablas principales y borra la temporal.

`respaldar.sh --revisar` sale con error si la última copia tiene más de 26 horas; sirve para una alarma o una comprobación periódica.

Restaurar en una base vacía, con una copia descargada del bucket (por ejemplo desde CloudShell) y verificada contra su `.sha256`:

1. `sha256sum -c aletheia-<fecha>.dump.sha256`
2. Copiar el archivo al contenedor y ejecutar `pg_restore --username aletheia --dbname <base nueva> --no-owner --role aletheia_owner <archivo>`.
3. Comprobar con `alembic current` que la versión del esquema es la esperada y con la verificación de cadena de un caso conocido.

Un respaldo que nunca se restauró no es una garantía: la restauración se ensaya en una base de pruebas al menos una vez por trimestre y el resultado se anota aquí.

| Fecha | Qué se ensayó | Resultado |
| --- | --- | --- |
| 22 de noviembre de 2026 | `ensayar-restauracion.sh` sobre la base de producción, versión 0.9.0 | Correcto: esquema y filas iguales |

## Revisión de la cuenta de AWS

La organización de las credenciales y su rotación están en [Credenciales de AWS](credenciales-aws.md).

`infra/prod/auditar-aws.sh` es de solo lectura y se ejecuta desde CloudShell. Comprueba IMDSv2, discos cifrados, puertos abiertos, buckets privados y cifrados con su ciclo de vida, la antigüedad de la última copia de PostgreSQL, los parámetros de Parameter Store (solo los nombres), las alarmas de CloudWatch y el presupuesto. También revisa las credenciales de IAM: raíz sin llaves y con MFA, MFA para cada persona con consola y llaves de menos de 90 días. Se ejecuta antes de cada versión y después de cualquier cambio en AWS.

## Cifrado del disco raíz

La cuenta cifra por omisión todo disco nuevo, pero el disco raíz de `aletheia-prod` se creó antes y no está cifrado (la revisión de la cuenta lo marca). AWS no cifra un disco en uso: `infra/aws/cifrar-disco-raiz.sh` hace el procedimiento estándar, con la máquina apagada para el cambio y el disco anterior guardado para volver atrás.

1. **Revisar** (`--revisar`, no cambia nada): comprueba que la instancia está en ejecución, que tiene IP elástica (si no, al reiniciar cambiaría la IP) y que el cifrado por omisión está activo. Da el estado del sitio.
2. **Preparar** (`--preparar`, sin apagar nada): hace un respaldo verificado de la base de datos por Systems Manager, toma una primera instantánea del disco y la copia cifrada con la llave `aws/ebs`. Es lo más lento y sirve de ensayo: si algo no funciona, se descubre con el sitio en línea. Su disco **no** sirve para el cambio, porque el sitio sigue escribiendo y se perdería lo posterior.
3. **Cambiar** (`--cambiar`, el corte): pide escribir `CIFRAR`. Apaga la instancia (desde ese momento nada escribe en el disco), toma la instantánea definitiva, la copia cifrada (AWS solo mueve lo que cambió desde el ensayo), crea un disco nuevo de las mismas características y comprueba que quedó cifrado; si no lo está, vuelve a encender la instancia con el disco anterior. Después separa el disco anterior (lo etiqueta `aletheia-raiz-anterior-sin-cifrar`), conecta el nuevo en el mismo dispositivo, enciende y espera hasta cinco minutos a que `/api/v1/health` responda con la base en orden. `--ejecutar` hace las dos partes seguidas.
4. **Revertir** (`--revertir vol-...`): apaga, separa el disco nuevo, vuelve a conectar el anterior y enciende. Sirve mientras el disco anterior no se haya borrado.

El sitio queda fuera de línea unos 5 minutos con el ensayo hecho (el corte real de producción fue de 5; sin ensayo previo serían unos 15 o 20): conviene una hora de poco uso, por ejemplo de madrugada en Colombia. La IP elástica no cambia, así que el DNS sigue valiendo, y las llaves, los volúmenes de Docker y los certificados de Caddy viven en el mismo disco y no se pierden. Durante el corte las tareas programadas (respaldo y métricas) simplemente no corren.

Se hizo el 23 de noviembre de 2026, con la versión 0.18.1 en producción. El ensayo (`--preparar`) tardó unos 14 minutos, casi todos en la copia cifrada, y el corte (`--cambiar`) apagó el sitio de las 08:45:09 a las 08:50:22 UTC, cinco minutos: con el ensayo hecho, la instantánea y la copia definitivas fueron de 1 minuto cada una. Un fallo del ensayo mostró que la espera integrada de AWS se rinde a los 10 minutos; el script espera ahora por su cuenta, hasta una hora. Al terminar, `auditar-aws.sh` quedó con 0 fallas.

Después de cifrar:

- Ejecutar `infra/prod/prueba-de-humo.sh` y `infra/prod/auditar-aws.sh`; `discos cifrados` debe pasar.
- Dejar el disco anterior y las instantáneas sin cifrar durante unos días. Borrarlos cuando todo esté bien, con los comandos que imprime el script; mientras existan hay una copia del disco sin cifrar en la cuenta. Eran cuatro instantáneas: la del ensayo, la definitiva, una manual del 22/11 y la diaria automática; la diaria desaparece sola a los 7 días porque el disco viejo ya no lleva la etiqueta `respaldo=diario` (se la quitamos el 24/11/2026; el disco nuevo cifrado sí la conserva).
- **El disco nuevo debe llevar la etiqueta `respaldo=diario`.** La política de Data Lifecycle Manager «Snapshots diarios de ALETHEIA 7 dias» toma una instantánea a las 03:30 UTC de cada disco con esa etiqueta y conserva 7. El disco cifrado se creó sin ella y producción estuvo sin copias diarias del disco desde el cambio (23/11/2026) hasta que se etiquetó, ese mismo día; el disco anterior siguió respaldándose porque la conservaba. Cada vez que se reemplace el disco raíz hay que copiar la etiqueta al nuevo y quitarla del anterior. `infra/prod/auditar-aws.sh` lo comprueba: falla si un disco de la instancia no la lleva, avisa si hay discos sin conectar que siguen respaldándose y muestra la última copia diaria.
- Las instantáneas diarias que toma la política son cifradas solo si el disco respaldado lo está: las del disco cifrado lo son; las del disco anterior no.

## Red de distribución

Los archivos estáticos del sitio salen de una instancia en Ohio. Para quien visita desde Colombia, cada archivo viaja unos 450 ms hasta el servidor. `infra/aws/cdn.sh` crea una distribución de CloudFront en `cdn.aletheia.sbs` que guarda esos archivos en nodos cercanos al visitante.

**Qué pasa por ahí y qué no.** Solo `/assets/` (archivos con huella, caché de un año), `/media/` y `/brand/` (imágenes públicas, caché de una semana). El HTML, la API, las sesiones y toda la evidencia siguen saliendo del servidor de siempre. Una función de CloudFront responde 404 a cualquier otra ruta, así que `cdn.aletheia.sbs/api/...` no existe. Una política de cabeceras permite CORS solo para `https://aletheia.sbs` y deja pasar la política `Cross-Origin-Resource-Policy` hacia otros orígenes, que Caddy fija en `same-origin` para todo lo demás.

**Elecciones.** Certificado de ACM en Norte de Virginia, la única región donde CloudFront lo acepta (la cuenta lo permite; otros servicios de esa región están bloqueados por la política de la organización). Clase de precio `PriceClass_All`, porque los nodos de Suramérica solo están en ella. Política de caché administrada `CachingOptimized`, que respeta el `Cache-Control` del origen. HTTP/2 y HTTP/3. El primer terabyte de salida al mes entra en el nivel gratuito permanente de CloudFront.

**Orden de puesta en marcha.** Primero la infraestructura, luego el sitio:

1. `cdn.sh --certificado`: pide el certificado y muestra el registro DNS de validación, que se crea en Hostinger.
2. `cdn.sh --crear`: con el certificado emitido, crea la función, la política y la distribución, y muestra el registro `CNAME cdn` que se crea en Hostinger.
3. `cdn.sh --estado`: comprueba que `cdn.aletheia.sbs` sirve los archivos con CORS y que las otras rutas dan 404.
4. Publicar una versión que sepa usar el subdominio (ADR-051). Esa versión trae el interruptor apagado: el CSP ya admite `https://cdn.aletheia.sbs`, pero el sitio sigue pidiendo todo al mismo origen.
5. Encender el interruptor: crear la variable de repositorio `CDN_URL` con el valor `https://cdn.aletheia.sbs` (GitHub > Settings > Secrets and variables > Actions > Variables) y publicar una versión nueva. `publicar.yml` la pasa como argumento de construcción `VITE_CDN_URL`, y la interfaz se construye con las direcciones de `/assets/`, `/media/` y `/brand/` apuntando al subdominio. El HTML, el manifiesto, los íconos y la API siguen en el origen.

**Estado actual: apagada.** Se encendió con las versiones 0.19.1 y 0.19.2 (23 de noviembre de 2026) y se apagó con la 0.19.3, porque Lighthouse en móvil bajó de 98 a 88-90 con el CDN y a 78-85 con las precargas de conexión, con el FCP de 1,7 s a 2,5-3,5 s. Una prueba con `curl` desde Colombia mostró una ganancia real, pero modesta: de 150 a 250 ms por archivo (caliente 0,23 a 0,36 s contra 0,39 a 0,55 s del origen; frío, igual o algo mejor que el origen). Lighthouse simula la red con un tiempo de ida y vuelta fijo y le cobra cada dominio nuevo, y PageSpeed Insights mide desde servidores en Estados Unidos, cerca de Ohio. Antes de volver a encenderla conviene tener medición de visitantes reales (Core Web Vitals). Volver a encenderla es crear la variable `CDN_URL` y publicar una versión nueva.

Para comprobarlo después de publicar: en la pestaña Red del navegador, el `index-*.js`, las fuentes y las fotografías deben pedirse a `cdn.aletheia.sbs` con `x-cache: Hit from cloudfront` desde la segunda visita, y la consola no debe mostrar errores de CSP ni de CORS.

Para deshacerlo: borrar la variable `CDN_URL` y publicar una versión nueva (el sitio vuelve a servir todo del origen; las páginas ya abiertas siguen funcionando porque el origen conserva los mismos archivos). Si además se quiere retirar la distribución, se desactiva y se borra desde la consola de CloudFront.

## Portal del cliente y eliminación de casos

Para quien opera el servicio. El diseño y sus razones están en ADR-054 y ADR-055.

- **Portal del cliente.** El cliente entra a `/portal#t=<enlace>` sin cuenta. El enlace es un JWT firmado con la llave de la aplicación y no se guarda: la fila de `client_portal_accesses` decide si vale (revocado, vencido o reemplazado por una versión nueva lo invalidan). Dura 30 días y se renueva solo si el cliente lo pide con el enlace vencido hace menos de 90 días; el correo va siempre a la dirección registrada. Toda acción deja una fila en la auditoría del despacho.
- **Correos del portal.** Salen por las tareas `email_send` con las plantillas `client_portal_invite`, `client_portal_message` y `client_portal_news`. Ninguno copia contenido del caso ni nombres de archivo. Los avisos al abogado y al cliente se agrupan (15 minutos y 1 hora) con la clave de idempotencia de la tarea.
- **Límites.** 60 aperturas por IP, 20 invitaciones por cuenta, 3 renovaciones y 10 mensajes por acceso, todos en ventanas de 15 minutos (`rate_limit_events`).
- **Eliminar un caso.** Solo dueños y administradores, con el caso cerrado, sin bloqueo jurídico y con el plazo vencido. Al pedirlo, la función `request_case_deletion` pasa el caso a `deleting` y destruye su llave. La tarea `case_purge` hace el resto. Para ver una eliminación atascada: `SELECT id, status, attempts, last_error FROM jobs WHERE kind = 'case_purge' AND status <> 'done'`. Reintenta hasta 5 veces; si queda `dead`, el caso sigue en `deleting` sin llave y hay que revisar el almacenamiento antes de volver a encolarla con el mismo `case_id`.
- **Constancias.** `deletion_records` es permanente y de solo lectura. Guarda cantidad, bytes y huellas, nunca nombres ni contenido. Los respaldos conservan 7 días una copia cifrada sin llave.
- **Cómo probarlo sin riesgo.** Con una cuenta y un caso de prueba. El plazo de conservación por defecto es de 10 años: para probar la eliminación hay que adelantar `retention_until` en la base, siempre sobre un caso de prueba.

## Rendimiento

- Las fotografías se publican en cuatro anchos WebP (640, 1280, 1920 y 2560 px) en `frontend/public/media/fotos/` y el navegador elige el más cercano con `srcset` (`frontend/src/config/fotos.ts`). Las dos que van de fondo en los paneles del ingreso y del registro tienen además un quinto ancho de 3800 px (`ANCHO_EXTRA`). Para sumar una, se publica en los mismos cuatro anchos y se registra su autor en `docs/diseno/imagenes.md`.
- `/media` y `/brand` se guardan una semana en el navegador. Al rehacer un archivo con el mismo nombre se sube su versión: `?v=` en `fotos.ts`, en `media.ts` (capturas) y en los enlaces de `index.html` y `site.webmanifest` (íconos y marca).
- El producto usa Schibsted Grotesk para la interfaz, Bodoni Moda para los títulos y las cifras, y Geist Mono para el código, en archivos variables de subconjunto latino.
- El pool de conexiones de la API es de 10 más 10 de rebose, con espera máxima de 10 s (`backend/app/db/session.py`). Sumado al trabajador queda por debajo de las 100 conexiones de PostgreSQL.
- Quien ya tiene sesión precarga en reposo las piezas del espacio de trabajo desde las páginas públicas (`prefetchWorkspace`).
- **Rendimiento real (ADR-052).** Quien acepta la categoría «Analítica» del panel de cookies entrega, al salir de la página, LCP, INP, CLS, FCP y TTFB a `POST /api/v1/web-vitals`, sin cuenta, IP ni navegador, con 90 días de vida (la tabla `web_vitals`). Las cuentas de plataforma ven el percentil 75 por versión, pantalla y métrica en Plataforma > Rendimiento real (`/app/plataforma/rendimiento`). Es la medida que decide si algo como la red de distribución conviene: compare la versión nueva con la anterior en esa pantalla antes de decidir. Las medidas son de una muestra que se inclina hacia quien acepta la analítica; sirven para comparar versiones, no como cifra absoluta.


Después de integrar `release/X.Y.Z` en `develop`, espere a que CI termine con éxito para el commit integrado. Cree y suba la etiqueta firmada sobre ese commit. El flujo `.github/workflows/publicar.yml` comprueba la etiqueta y la ejecución de CI antes de publicar.

1. Comprueba que la etiqueta tenga la forma `vX.Y.Z`, que su commit pertenezca al historial de `develop` y que coincida con la versión de `backend/pyproject.toml` y `frontend/package.json`.
2. Comprueba la firma de la etiqueta anotada y exige que la última ejecución de CI por un `push` a `develop` para ese commit haya terminado con éxito. Después construye las dos imágenes para linux/amd64, las publica en GHCR y obtiene sus digests de los metadatos de cada compilación.
3. Espera la aprobación del administrador en el entorno `production`, que solo admite etiquetas `v*`.
4. Envía el documento `aletheia-desplegar` con `infra/prod/ssm/enviar.sh` y muestra la salida del servidor.
5. Ejecuta `infra/prod/prueba-de-humo.sh` desde internet. Si falla, envía la misma orden con la acción `revertir`.

Tras comprobar la salud de la versión, el servidor retira las imágenes sin etiqueta de la API y de la web con más de siete días. Conserva las referencias del despliegue activo, el anterior y el último fallido. Si falta una imagen referenciada o falla la limpieza, el registro avisa para revisar el disco.

Tras verificar la publicación, se sincroniza `main` mediante un pull request para que su contenido corresponda al código desplegado.

En el servidor, el documento trae la etiqueta, comprueba su firma y deja `/opt/aletheia` en ella antes de ejecutar `infra/prod/desplegar.sh`. El script descarga las imágenes, aplica las migraciones, actualiza los contenedores y consulta la salud por HTTPS desde la misma máquina. Si algo falla, vuelve solo a la versión anterior.

| Archivo en el servidor | Contenido |
| --- | --- |
| `/etc/aletheia/firmantes-permitidos` | La llave pública que firma las etiquetas. Sin ella, ningún despliegue pasa |
| `/etc/aletheia/entorno.env` | Configuración fija del servidor: `ALETHEIA_EVIDENCE_BUCKET`, `ALETHEIA_BACKUP_BUCKET`, `ALETHEIA_GOOGLE_CLIENT_ID` y `ALETHEIA_GOOGLE_CLIENT_SECRET_PARAMETER`. La deja una sola vez el administrador; `desplegar.sh` no la escribe ni la toca |
| `/var/lib/aletheia/despliegue.env` | Versión y digests de lo que está corriendo |
| `/var/lib/aletheia/despliegue.anterior.env` | La versión a la que se vuelve si la nueva falla |
| `/var/lib/aletheia/despliegue.fallido.env` | La última versión que falló, para revisarla |

Sin `/etc/aletheia/entorno.env`, o si falta el bucket o cualquiera de los dos valores de Google, `desplegar.sh` se niega a desplegar. Después de levantar los contenedores también exige que `/api/v1/auth/google/status` responda con la integración habilitada; si no lo hace, revierte el despliegue.

El cliente web de Google Cloud debe registrar exactamente `https://aletheia.sbs/api/v1/auth/google/callback` como URI de redirección autorizada. El secreto se guarda en `/aletheia/prod/google/client-secret` como `SecureString`; el archivo de entorno solo contiene el ID público del cliente y el nombre de ese parámetro.

### Wompi (cobro de planes)

Sin estas variables el cobro queda apagado y `GET /api/v1/billing/wompi-terms` responde 503. Para encenderlo:

1. En el panel de Wompi, en Desarrolladores, copie la llave pública y las tres llaves de producción (privada, secreto de integridad y secreto de eventos). No las envíe por chat ni por correo.
2. En CloudShell, ejecute `bash infra/prod/guardar-llaves-wompi.sh`. Pide las tres llaves sin mostrarlas y las guarda como `SecureString` bajo `/aletheia/prod/wompi/`.
3. Agregue a `/etc/aletheia/entorno.env` las cuatro líneas que imprime el script: `ALETHEIA_WOMPI_PUBLIC_KEY` (la llave pública, que no es secreta) y los nombres de los tres parámetros.
4. En el panel de Wompi, en Desarrolladores, registre como URL de eventos `https://aletheia.sbs/api/v1/webhooks/wompi`. La ruta es pública: una notificación con firma inválida se guarda para auditoría, con un tope de 20 por IP cada 15 minutos, y nunca cuenta como pago pendiente en la consola.
5. Despliegue (o reinicie la API): al arrancar lee las tres llaves de Parameter Store. En producción la aplicación se niega a arrancar si las llaves vienen en variables, o si está la llave pública sin los tres parámetros.
6. Compruebe `GET /api/v1/billing/wompi-terms` (debe responder 200) y haga un pago real del plan más barato.

Las migraciones nunca se revierten. Cada una debe dejar funcionando la versión anterior de la API: primero se amplía el esquema y, en una versión posterior, se retira lo que sobra.

### Documento de SSM

| Elemento | Valor |
| --- | --- |
| Nombre | `aletheia-desplegar`, tipo Command, solo para instancias EC2 |
| Fuente | `infra/prod/ssm/aletheia-desplegar.yaml` |
| Agente | 3.3.5700.0, instalado desde el paquete regional de Ohio |
| Parámetros | `Accion` (`desplegar` o `revertir`), `Version` (`^v\d+\.\d+\.\d+$`), `ApiDigest` y `WebDigest` (`^sha256:[a-f0-9]{64}$`) |

### Paquetes de GHCR

`aletheia-api` y `aletheia-web` son públicos, para que el servidor los descargue sin credenciales. GHCR crea cada paquete privado la primera vez que se publica; se cambia una sola vez en GitHub, en el perfil > Packages > el paquete > Package settings > Change visibility > Public.

### Cuenta propietaria de la plataforma

Tras desplegar la versión que incluya la migración 0016, la persona propietaria registra su
cuenta y confirma el correo. El operador verifica que la cuenta está activa y ejecuta una sola
vez, desde el servidor, el comando del contenedor de migraciones:

```bash
cd /opt/aletheia/infra
sudo docker compose --env-file /var/lib/aletheia/despliegue.env -f compose.prod.yaml \
  run --rm migrate python -m app.maintenance.platform_owner --email "correo@ejemplo.com"
```

La operación exige `aletheia_owner`, acepta solo una cuenta activa con correo verificado, deja
`platform_admin_granted` en la auditoría y es idempotente para la misma cuenta. El usuario de la
API no tiene permiso SQL para escribir `is_platform_admin`. Ese atributo no concede acceso a
datos de otros despachos. La primera sección de plataforma permite gestionar el estado de las
cuentas. La versión 0.4.1 agrega resumen comercial de solo lectura, solicitudes de soporte y
auditoría transversal sin contenido de expedientes. Los cobros y la emisión de facturas siguen
requiriendo integración propia.

## Pruebas de TT-007

Las pruebas de AWS corrieron desde la instancia, dentro de un contenedor con AWS CLI y con las credenciales del rol.

| Prueba | Resultado |
| --- | --- |
| Identidad | Las llamadas salen con el rol `aletheia-prod-instancia` |
| Envoltura con KMS | Una llave de 131 bytes se envolvió en 384 bytes y se recuperó idéntica |
| KMS con SHA-1 | Rechazado |
| Bucket de evidencias | Sube, lee y borra; listar, negado |
| Bucket de respaldos | Sube y lista; borrar, negado |
| Parameter Store | `ParameterNotFound` dentro de `/aletheia/prod/` y `AccessDenied` fuera de esa ruta |
| Primer arranque de PostgreSQL | Las cuatro claves se leyeron con el rol y se crearon `aletheia`, `aletheia_owner`, `aletheia_app` y `aletheia_support`, sin base de pruebas |
| Aislamiento | Ningún puerto publicado; nada escucha en el 5432 del servidor |
| Claves en la configuración del contenedor | Ninguna |
| Inicio de sesión de `aletheia_app` | Correcto por TCP con su clave de Parameter Store |
| Reinicio de la máquina | PostgreSQL volvió solo y sano, y los datos persistieron |
| SSH | Solo con llave; contraseña y root desactivados (`sshd -T`) |

## Pruebas de TT-008

| Prueba | Resultado |
| --- | --- |
| Agente de SSM | `Online`, versión 3.3.5700.0 |
| Parámetro inválido (`v0.1`) | SSM lo rechaza con `InvalidParameters` y no envía nada |
| `revertir` sin despliegue | Llega al servidor y el script se niega: `No hay ningún despliegue` |
| Firma | `git verify-commit` reconoce la llave del administrador con `/etc/aletheia/firmantes-permitidos` |
| Permisos del usuario de despliegue | `allowed` con `aletheia-desplegar`; `implicitDeny` con `AWS-RunShellScript` |
| Caddy en local | Cabeceras en el 200, el 404 y el 502, sin `Server`, y `www` con 301 |

## Advertencias

- En CloudShell, al pegar bloques largos hay que confirmar que se ejecutaron completos, porque la salida a veces se corta. Antes de repetir una creación, se verifica con un comando de consulta.
- En el simulador de IAM hay que pasar la región como contexto (`aws:RequestedRegion`). Sin ella, la política del plan gratuito aparece como `explicitDeny` aunque los permisos estén bien.
- En la consola de AWS, la traducción automática del navegador cambia los valores de los registros DNS: `bounce` aparece como `rebote` y `include` como `incluye`. Los registros se copian con la página en su idioma original o desde el archivo .csv que ofrece SES.
- Los comandos de Docker en el servidor necesitan `--env-file /var/lib/aletheia/despliegue.env`. Sin él, Compose usa las etiquetas `sin-desplegar`, que no existen, y no reemplaza nada.
