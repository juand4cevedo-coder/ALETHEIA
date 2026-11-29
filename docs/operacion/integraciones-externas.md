# Integraciones externas: acceso con Google y sellado de tiempo

Las dos integraciones externas del producto están en uso en producción. El acceso con Google responde activo en `https://aletheia.sbs/api/v1/auth/google/status`. El sellado de tiempo RFC 3161 usa DigiCert y Sectigo según [ADR-059](../adr/adr-059.md), que cerró DEP-04. Microsoft quedó fuera del alcance por decisión del proyecto.

## Google: HU-008 / DEP-01

1. El cliente OAuth de producción es de tipo aplicación web, con la URI de retorno exacta `https://aletheia.sbs/api/v1/auth/google/callback`. Las pruebas usan otro cliente.
2. La aplicación solicita solo `openid email profile`. El backend usa Authorization Code, PKCE, `state` y `nonce`; valida firma, emisor, audiencia, vencimiento, `nonce` y `email_verified` del ID token. La identidad externa se guarda por `sub`. Compartir un correo no vincula una cuenta existente: la vinculación se hace desde **Mi cuenta**, con la sesión abierta.
3. El ID se configura como `ALETHEIA_GOOGLE_CLIENT_ID`. El secreto vive en el parámetro de Parameter Store que indica `ALETHEIA_GOOGLE_CLIENT_SECRET_PARAMETER`, nunca en Git ni en el navegador. `infra/prod/desplegar.sh` no despliega si falta alguno de los dos.
4. En el registro, ALETHEIA recoge primero el tipo de cuenta, la organización y las aceptaciones legales. Google devuelve después el nombre y el correo verificado con los que se crea la cuenta, sin contraseña. El registro con correo y contraseña sigue siendo la primera opción.

[Guía OIDC](https://developers.google.com/identity/openid-connect/openid-connect), [política OAuth](https://developers.google.com/identity/protocols/oauth2/policies).

## Sellado de tiempo: HU-020 / DEP-04

El trabajador pide un token RFC 3161 por cada evidencia a DigiCert (`http://timestamp.digicert.com`) y, si no responde, a Sectigo (`http://timestamp.sectigo.com`). La aplicación verifica el token antes de guardarlo: comprueba la huella, el nonce y la cadena contra las dos raíces fijadas en `backend/app/adapters/raices_sellado.pem`. El ZIP de preservación incluye el token y el manifiesto indica el estado de cada evidencia.

La cabeza de la cadena de custodia también se sella (ADR-037): al preparar una exportación y, si la cadena cambió, como máximo 24 horas después del último evento. Cada evento programa una tarea idempotente y la base guarda una sola constancia inmutable por caso y secuencia. La pantalla de verificación muestra hasta qué evento llega el último anclaje, sin entregar el token.

### Validación operativa del 29 de noviembre de 2026

Con el adaptador del producto se pidió un sello a cada autoridad sobre un archivo de prueba, sin datos de clientes:

| Autoridad | Respuesta | `openssl ts -verify -data` con `raices_sellado.pem` | Política |
| --- | --- | --- | --- |
| DigiCert | 0,36 s | Verification: OK | 2.16.840.1.114412.7.1 |
| Sectigo | 0,46 s | Verification: OK | 1.3.6.1.4.1.6449.2.1.1 |

Con un archivo distinto, el mismo token de DigiCert dio `Verification: FAILED`. La prueba se corrió desde el equipo de desarrollo. En producción, el trabajador usa el mismo adaptador, y el estado de cada evidencia (sellada o pendiente) muestra si las autoridades responden desde el servidor.

Para repetirla:

```powershell
openssl ts -verify -in sello.tsr -data original.pdf -CAfile backend/app/adapters/raices_sellado.pem
```

### Alternativas evaluadas

| Opción | Qué puede comprobar un tercero | Por qué no se adoptó |
| --- | --- | --- |
| OpenTimestamps sobre Bitcoin | Que la huella existía antes del bloque indicado, una vez confirmada la prueba `.ots`. | La prueba tarda horas en confirmarse, no da la hora de recepción de cada evidencia y verificarla sin terceros exige un nodo de Bitcoin. Queda como posible testigo adicional por lotes. |
| FreeTSA, RFC 3161 | Que la autoridad firmó la huella y declaró una hora. | Su raíz no está en los almacenes públicos de confianza (TT-006), no tiene acuerdo de servicio y limita a una solicitud por segundo. |
| Solo huellas en la base propia | Que los datos coinciden con las huellas calculadas hoy. | Quien administra la base podría reescribir la historia y las huellas: no hay testigo externo. |

Ninguna de estas autoridades es una entidad de certificación acreditada en Colombia. Los términos, la página de seguridad y el informe de cada paquete lo dicen. Si un caso exige respaldo institucional, el abogado puede llevar el mismo archivo a una entidad acreditada, y la huella coincide.

[RFC 3161](https://www.rfc-editor.org/info/rfc3161/), [ADR-015](../adr/adr-015.md), [ADR-037](../adr/adr-037.md), [ADR-059](../adr/adr-059.md).

## Verificación de preservación

Use un despacho de prueba y un archivo de muestra.

1. Cargue el archivo como evidencia de un caso de prueba y compare su SHA-256 local con el del detalle. Cuando el trabajador obtenga el sello, el estado pasa a sellado y la cadena registra el evento.
2. Como abogado autorizado, solicite el paquete desde la pestaña Expediente. Descargue el ZIP y compare el original y su huella con `manifest.json`. Compruebe que el informe PDF y la cadena exportada correspondan al caso.
3. Verifique el token de la evidencia contra el original con el comando de arriba, y revise el estado del anclaje en el manifiesto y en el informe.
4. Confirme que un asistente no puede solicitar el paquete y que el enlace vence a las 24 horas.
