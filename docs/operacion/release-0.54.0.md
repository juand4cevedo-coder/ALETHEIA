# Aletheia 0.54.0

**Identidad nueva de punta a punta: la lechuza de Atenea como símbolo, esmeralda y oro como colores, Bodoni Moda en títulos y cifras, y un sitio con movimiento, ambientes de color y páginas legales que se leen como documentos firmados.**

- **Símbolo y logotipo.** La lechuza de Atenea reemplaza al ojo violeta: ceja en V con penachos, dos ojos en anillo y una sola pupila de oro. El sello de las constancias la rodea con las 64 marcas de la huella. El logotipo es ALETHEIA en Bodoni Moda convertida en contornos; no depende de que cargue la fuente. Favicon, íconos del teléfono, logo de los correos e imágenes para compartir salen de la misma geometría (ADR-064).
- **Colores.** Esmeralda para la marca y la acción, oro para el sello y la custodia, marfil claro para las superficies. El modo oscuro es un verde bosque en tres capas que no llega al negro, con textos más claros y el texto de marca en verde menta. Contraste AA en los dos modos.
- **Tipografía.** Bodoni Moda en títulos y cifras, Schibsted Grotesk en la interfaz. El texto se dibuja con interletraje, tamaño óptico y sin negritas ni cursivas imitadas. Las cifras dejan de separar la coma y el punto («$29.900», «Laboral, Pérez»).
- **Movimiento.** La portada abre con un telón que se retira y el título sube detrás de una máscara; las animaciones de entrada ya no se cortan al cargar la página. Al bajar, los títulos suben desde un borde, las imágenes se despliegan y los rótulos trazan un filete de oro. El botón principal se llena al apuntarlo y bajo el campo activo se dibuja una línea. Todo se apaga con movimiento reducido.
- **Ambientes de color.** Cada sección de la portada toma su matiz (menta, oro o salvia) con degradados que no cortan la página; el lienzo y el menú del espacio de trabajo también cambian de tono.
- **Listas con vida.** Medallones con anillo y punto de oro en lugar de cuadros de color, en la portada y en los indicadores del espacio de trabajo. Lo que trae la prueba se lee como un índice numerado; las preguntas abren con un círculo que gira; los planes muestran el precio en Bodoni y el recomendado lleva un sello de oro.
- **Registro.** Empieza por correo y contraseña en `/registro`; Google queda como segunda opción en `/registro/google`. La dirección anterior `/registro/correo` redirige.
- **Páginas legales.** El índice muestra cada documento con su medallón y un resumen propio. Cada política tiene un encabezado con el ambiente de la marca y el texto sobre una hoja con canto de oro y apartados numerados en Bodoni.
- **Fotos.** Las once fotografías se regeneraron con mejor contraste, color y nitidez, y pesan menos. Ninguna página repite foto. El pie muestra una biblioteca antigua con bustos de mármol.
- **Comprobante y correos.** El comprobante de pago usa las fuentes y la paleta nuevas con la lechuza dibujada; los correos cambian a la misma paleta.
- **Pruebas.** Una matriz recorre toda la API desde el contrato sin sesión: ninguna operación privada responde con éxito y ninguna se cae. Encontró que las rutas de Google no declaraban su 503 cuando Google no está configurado; ya lo declaran. Un detector revisó 30 rutas en tres tamaños y dos modos: nada se desborda ni se encima. Dependencias sin vulnerabilidades conocidas.

## Al desplegar

Sin migraciones nuevas. Los navegadores toman el favicon y los íconos nuevos por el cambio de versión en sus direcciones (`?v=7`).
