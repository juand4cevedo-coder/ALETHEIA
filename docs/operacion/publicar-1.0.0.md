# Publicar la versión 1.0.0

La 1.0.0 tiene el mismo código que la 0.56.0. Lo que la distingue es que se publica después de cerrar las dos tareas de operación que la estaban esperando: borrar la copia sin cifrar del servidor (issue #236) y rotar la llave de despliegue (ADR-018). Los pasos van en este orden porque el despliegue de la 1.0.0 es la prueba de que la llave nueva funciona.

Todo lo de AWS se hace desde CloudShell, en la región de Ohio (`us-east-2`), con la sesión de la persona administradora y MFA. Ninguna llave se copia al chat, al correo ni a un archivo.

## 1. Revisión previa

```bash
bash infra/prod/auditar-aws.sh
```

Debe terminar sin ninguna línea `FALLA`. Después, en CloudWatch, el panel `ALETHEIA` de los últimos siete días no debe tener alarmas en estado de alarma. Si algo falla, se corrige antes de seguir.

## 2. Borrar la copia sin cifrar (issue #236)

El disco raíz se cifró el 23 de noviembre de 2026. El 29 de noviembre se borraron el disco anterior y sus cinco instantáneas sin cifrar (dos con la etiqueta `aletheia-raiz-sin-cifrar`, una manual sin etiqueta y dos del respaldo diario). Para repetir la comprobación en otra migración del disco, primero se confirma qué se va a borrar:

```bash
aws --region us-east-2 ec2 describe-volumes --volume-ids vol-05609e1414e71d20b \
  --query 'Volumes[0].{estado:State,cifrado:Encrypted,conectado:Attachments}'
aws --region us-east-2 ec2 describe-snapshots --owner-ids self \
  --filters Name=tag-value,Values=aletheia-raiz-sin-cifrar \
  --query 'Snapshots[].{id:SnapshotId,cifrada:Encrypted,fecha:StartTime}'
aws --region us-east-2 ec2 describe-images --owners self --query 'Images[].ImageId'
```

El disco debe salir `available`, sin cifrar y sin conexiones; las instantáneas deben ser dos y sin cifrar; y ninguna imagen propia debe depender de ellas. Si todo coincide:

```bash
aws --region us-east-2 ec2 delete-volume --volume-id vol-05609e1414e71d20b
aws --region us-east-2 ec2 delete-snapshot --snapshot-id <primera>
aws --region us-east-2 ec2 delete-snapshot --snapshot-id <segunda>
```

Borrar no se puede deshacer. Al terminar se cierra el issue #236 con la fecha.

## 3. Crear la llave nueva de despliegue

1. En la consola de IAM, abra el usuario `aletheia-github-deploy` (ruta `/ci/`), pestaña **Credenciales de seguridad**, y cree una clave de acceso para «Aplicación que se ejecuta fuera de AWS».
2. Sin cerrar esa pantalla, en GitHub abra **Settings**, **Environments**, `production` y reemplace los secretos `AWS_ACCESS_KEY_ID` y `AWS_SECRET_ACCESS_KEY` con los valores nuevos.
3. Vuelva a IAM y marque la clave anterior como **Inactiva**. No la borre todavía.

Desde este momento, solo la llave nueva puede desplegar.

## 4. Publicar la 1.0.0

1. Se fusiona el PR de `release/1.0.0` hacia `develop` con la integración continua en verde.
2. Se firma la etiqueta `v1.0.0` sobre el commit de la fusión y se sube.
3. La persona administradora aprueba **Publicar** en GitHub. El despliegue usa la llave nueva; la prueba de humo debe pasar.
4. Se abre y fusiona el PR de `develop` hacia `main`.

## 5. Cerrar

1. Con el despliegue correcto, se borra en IAM la clave anterior, que ya estaba inactiva.
2. Se corre otra vez `bash infra/prod/auditar-aws.sh`: debe seguir sin fallas y sin llaves de más de 90 días.
3. El issue #207 se actualiza con la próxima rotación, a más tardar el 27 de febrero de 2027.
4. Los documentos del Drive se actualizan a la 1.0.0 como versión final.

Si el despliegue falla por credenciales, primero se revisa que los dos secretos de GitHub tengan la llave nueva completa y sin espacios. Si la llave nueva quedó mal, se borra en IAM (un usuario admite dos claves, y la anterior ocupa la otra), se crea otra y se repite desde el paso 3.2. La clave anterior no sirve para volver atrás: AWS no vuelve a mostrar su parte secreta.
