"""Matriz de autorización de toda la API, construida desde el contrato OpenAPI.

Cada operación se llama sin sesión, con parámetros de ruta inventados y un cuerpo vacío. Ninguna
operación privada puede responder con éxito, y ninguna, pública o privada, puede caerse con un
error del servidor. Si se agrega una ruta pública, se declara aquí a propósito: una ruta nueva que
quede abierta por descuido hace fallar esta prueba.
"""

import re
import uuid

from fastapi import FastAPI

from tests.conftest import NuevoCliente

# Operaciones que responden sin sesión por diseño, con la razón de cada grupo.
PUBLICAS: frozenset[str] = frozenset(
    {
        # Salud del servicio, para el monitor y la página de estado.
        "GET /api/v1/health",
        # El reto del captcha propio y si el acceso con Google está disponible: los pide el
        # formulario de ingreso antes de que exista una sesión.
        "GET /api/v1/auth/captcha",
        "GET /api/v1/auth/google/status",
        # Los planes y sus precios, que la página pública de precios muestra a cualquiera.
        "GET /api/v1/plans",
    }
)

_PARAMETRO = re.compile(r"\{([^}]+)\}")


def _ruta_concreta(ruta: str) -> str:
    """Rellena cada parámetro con un valor que no corresponde a nada: un UUID nuevo o un texto."""

    def valor(m: re.Match[str]) -> str:
        nombre = m.group(1)
        return str(uuid.uuid4()) if "id" in nombre.lower() else "inexistente"

    return _PARAMETRO.sub(valor, ruta)


def _errores_declarados(app: FastAPI) -> dict[str, set[int]]:
    """Los códigos 5xx que cada operación declara en el contrato, como el 503 de un servicio
    externo que no está configurado."""
    esquema = app.openapi()
    return {
        f"{metodo.upper()} {ruta}": {int(c) for c in operacion["responses"] if c.startswith("5")}
        for ruta, metodos in esquema["paths"].items()
        for metodo, operacion in metodos.items()
        if metodo in {"get", "post", "put", "patch", "delete"}
    }


def _operaciones(app: FastAPI) -> list[tuple[str, str]]:
    esquema = app.openapi()
    return sorted(
        (metodo.upper(), ruta)
        for ruta, metodos in esquema["paths"].items()
        for metodo in metodos
        if metodo in {"get", "post", "put", "patch", "delete"}
    )


def _respuestas_sin_sesion(app: FastAPI, dispositivo: NuevoCliente) -> dict[str, int]:
    cliente = dispositivo()
    estados: dict[str, int] = {}
    for metodo, ruta in _operaciones(app):
        cuerpo: dict[str, str] | None = None if metodo == "GET" else {}
        respuesta = cliente.request(metodo, _ruta_concreta(ruta), json=cuerpo)
        estados[f"{metodo} {ruta}"] = respuesta.status_code
    return estados


def test_ninguna_operacion_se_cae_con_un_error_del_servidor(
    app: FastAPI, dispositivo: NuevoCliente
) -> None:
    estados = _respuestas_sin_sesion(app, dispositivo)
    declarados = _errores_declarados(app)

    # Un 503 declarado (un servicio externo sin configurar) es una respuesta prevista; un 500 o
    # un 5xx que el contrato no anuncia es una caída.
    caidas = {
        operacion: estado
        for operacion, estado in estados.items()
        if estado >= 500 and (estado == 500 or estado not in declarados[operacion])
    }
    assert caidas == {}


def test_ninguna_operacion_privada_responde_con_exito_sin_sesion(
    app: FastAPI, dispositivo: NuevoCliente
) -> None:
    estados = _respuestas_sin_sesion(app, dispositivo)

    abiertas = {
        operacion: estado
        for operacion, estado in estados.items()
        if 200 <= estado < 300 and operacion not in PUBLICAS
    }
    assert abiertas == {}


def test_la_matriz_cubre_toda_la_api(app: FastAPI) -> None:
    # Si el contrato quedara vacío, las otras dos pruebas pasarían sin revisar nada.
    assert len(_operaciones(app)) > 50
