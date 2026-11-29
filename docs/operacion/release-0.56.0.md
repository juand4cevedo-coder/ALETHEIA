# Aletheia 0.56.0

**Cierre de la revisión integral: base de datos sin índices duplicados, documentación al día con la operación real, sellado de tiempo validado de nuevo con las dos autoridades y repositorio sin restos de identidades anteriores.**

- **Base de datos.** Las tareas de plantilla tenían dos índices sobre las mismas columnas: el de la restricción única y otro aparte. La migración 0070 borra el sobrante. Una prueba nueva falla si alguna tabla vuelve a tener dos índices iguales. La revisión del esquema confirmó además que todas las tablas tienen llave primaria y que el aislamiento por organización está activo en todas las que lo necesitan.
- **Sellado de tiempo.** Se pidió un sello a DigiCert y otro a Sectigo con el adaptador del producto. Los dos verifican con `openssl ts -verify` contra las raíces fijadas, y con un archivo alterado la verificación falla. El resultado quedó en `docs/operacion/integraciones-externas.md`.
- **Documentación.** El README y los documentos de integraciones, cadena de custodia y subida de evidencia ya no dan por pendientes el acceso con Google, el sellado por evidencia ni el anclaje de la cadena, que están en uso. El README también dice que `main` se sincroniza con lo desplegado después de cada versión.
- **Limpieza.** Salen del repositorio los SVG y el documento de la dirección violeta, que reemplazó ADR-064 y que nadie enlazaba, y los últimos nombres de la paleta anterior en el código.
- **Revisión.** Backend: ruff, mypy y la suite completa en verde, sin funciones con complejidad mayor a 12. Frontend: lint, tipos, 802 pruebas y compilación en verde, con la portada en 119,82 kB de JavaScript inicial. Casi todo ese peso es de `react-dom` y `react-router`; lo nuevo de la portada tiene que cargarse diferido. Producción respondió sana, con HTTPS forzado, HSTS, una política de contenido estricta y las 35 direcciones del mapa del sitio en 200.

## Al desplegar

Hay una migración nueva, la 0070, que solo borra un índice. El despliegue la aplica solo.
