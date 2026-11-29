# Aletheia 1.1.1

**Corrección del encuadre de las fotos en la primera pintura.**

- **Imágenes.** El punto focal de cada foto pasa de un estilo en línea a `src/styles/fotos.css`, sobre el atributo `data-foto`. La política de seguridad de contenidos no admite estilos en el HTML, así que la página prerenderizada mostraba la foto centrada hasta que la aplicación terminaba de cargar, y en el celular la portada cortaba un poco a la persona de la izquierda durante ese tiempo. Ahora el encuadre viene en la página desde el principio.

## Al desplegar

Sin migraciones nuevas.
