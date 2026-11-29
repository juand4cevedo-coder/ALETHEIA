"""Respuestas de error en formato Problem Details (RFC 9457) para toda la API."""

import logging
from collections.abc import Mapping
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError, OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.legal import (
    LEGAL_ACCEPTANCE_REQUIRED,
    TWO_FACTOR_SETUP_REQUIRED,
    LegalAcceptanceRequiredError,
    TwoFactorSetupRequiredError,
)
from app.core.logs import request_id_var
from app.services.rate_limit import RateLimitExceededError

PROBLEM_JSON = "application/problem+json"
# Segundos que el cliente debería esperar antes de reintentar cuando la base no responde.
_RETRY_AFTER_SECONDS = "30"
# Detalle de toda respuesta 500: la causa queda en los registros, nunca en la respuesta.
UNEXPECTED_ERROR = "Ocurrió un error inesperado."

logger = logging.getLogger(__name__)


def problem_response(
    request: Request,
    status: int,
    *,
    detail: str | None = None,
    headers: Mapping[str, str] | None = None,
    extensions: dict[str, Any] | None = None,
    problem_type: str = "about:blank",
) -> JSONResponse:
    """Construye una respuesta application/problem+json con los miembros estándar."""
    body: dict[str, Any] = {
        # about:blank indica que el código HTTP basta para entender el problema; un tipo propio,
        # que la interfaz tiene que distinguir de otros errores con el mismo código.
        "type": problem_type,
        "title": HTTPStatus(status).phrase,
        "status": status,
        "instance": request.url.path,
    }
    if detail is not None:
        body["detail"] = detail
    # Con el request_id, soporte encuentra en los registros la petición que falló.
    request_id = request_id_var.get()
    if request_id is not None:
        body["request_id"] = request_id
    if extensions:
        body.update(extensions)
    return JSONResponse(body, status_code=status, headers=headers, media_type=PROBLEM_JSON)


async def _http_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, StarletteHTTPException):  # Lo garantiza el registro de abajo.
        raise TypeError(type(exc).__name__)
    title = HTTPStatus(exc.status_code).phrase
    detail = exc.detail if isinstance(exc.detail, str) and exc.detail != title else None
    # Se conservan cabeceras como Allow (405) o WWW-Authenticate (401).
    return problem_response(request, exc.status_code, detail=detail, headers=exc.headers)


async def _validation_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RequestValidationError):  # Lo garantiza el registro de abajo.
        raise TypeError(type(exc).__name__)
    # Solo ubicación, mensaje y tipo: el valor recibido no se devuelve, puede ser sensible.
    errors = [
        {"loc": list(error["loc"]), "msg": error["msg"], "type": error["type"]}
        for error in exc.errors()
    ]
    return problem_response(
        request,
        HTTPStatus.UNPROCESSABLE_CONTENT,
        detail="La solicitud tiene datos inválidos.",
        extensions={"errors": errors},
    )


async def _database_unavailable_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, OperationalError):  # Lo garantiza el registro de abajo.
        raise TypeError(type(exc).__name__)
    # Solo el tipo: el mensaje del controlador puede traer el servidor o el usuario.
    logger.error("La base de datos no responde: %s", type(exc.orig).__name__)
    return problem_response(
        request,
        HTTPStatus.SERVICE_UNAVAILABLE,
        detail="El servicio no está disponible en este momento.",
        headers={"Retry-After": _RETRY_AFTER_SECONDS, "Cache-Control": "no-store"},
    )


async def _invalid_data_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, DataError):  # Lo garantiza el registro de abajo.
        raise TypeError(type(exc).__name__)
    # PostgreSQL rechazó un valor que la validación dejó pasar, como un carácter nulo en un
    # texto o un número fuera de rango. Es un dato inválido de la petición, no una falla del
    # servicio: 422 como cualquier otro. Solo el código SQLSTATE: el mensaje trae el valor.
    logger.warning(
        "PostgreSQL rechazó un dato de la petición: %s %s",
        type(exc.orig).__name__,
        getattr(exc.orig, "sqlstate", None),
    )
    return problem_response(
        request,
        HTTPStatus.UNPROCESSABLE_CONTENT,
        detail="La solicitud tiene datos inválidos.",
        headers={"Cache-Control": "no-store"},
    )


async def _rate_limit_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RateLimitExceededError):  # Lo garantiza el registro de abajo.
        raise TypeError(type(exc).__name__)
    # El mismo mensaje para una cuenta real que para una inexistente (RN-026).
    return problem_response(
        request,
        HTTPStatus.TOO_MANY_REQUESTS,
        detail="Hizo varios intentos seguidos. Espere unos minutos e inténtelo de nuevo.",
        headers={"Retry-After": str(exc.retry_after), "Cache-Control": "no-store"},
    )


async def _legal_acceptance_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, LegalAcceptanceRequiredError):  # Lo garantiza el registro de abajo.
        raise TypeError(type(exc).__name__)
    # Un 403 con su propio tipo: la interfaz lo distingue de un permiso que falta y muestra
    # los textos nuevos en lugar de un error.
    return problem_response(
        request,
        HTTPStatus.FORBIDDEN,
        detail=(
            "Los términos y la política de privacidad cambiaron. Revíselos y acéptelos para "
            "seguir usando ALETHEIA."
        ),
        headers={"Cache-Control": "no-store"},
        problem_type=LEGAL_ACCEPTANCE_REQUIRED,
    )


async def _two_factor_required_handler(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, TwoFactorSetupRequiredError):  # Lo garantiza el registro de abajo.
        raise TypeError(type(exc).__name__)
    return problem_response(
        request,
        HTTPStatus.FORBIDDEN,
        detail=(
            "Su despacho exige la verificación en dos pasos. Actívela para seguir usando ALETHEIA."
        ),
        headers={"Cache-Control": "no-store"},
        problem_type=TWO_FACTOR_SETUP_REQUIRED,
    )


def unexpected_error_response(request: Request) -> JSONResponse:
    """Respuesta 500 genérica: la traza queda en los registros, nunca en la respuesta."""
    return problem_response(
        request,
        HTTPStatus.INTERNAL_SERVER_ERROR,
        detail=UNEXPECTED_ERROR,
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Errores HTTP, de validación, de base caída y de límite de peticiones en Problem Details;
    los inesperados los atiende RequestContextMiddleware, que conoce el request_id."""
    app.add_exception_handler(StarletteHTTPException, _http_exception_handler)
    app.add_exception_handler(RequestValidationError, _validation_exception_handler)
    # Sin conexión con PostgreSQL la respuesta es 503, que el cliente puede reintentar, no 500.
    app.add_exception_handler(OperationalError, _database_unavailable_handler)
    # Un valor que PostgreSQL no admite (un carácter nulo, un número fuera de rango): 422.
    app.add_exception_handler(DataError, _invalid_data_handler)
    # Límite de peticiones (RN-026): 429 con los segundos que faltan en Retry-After.
    app.add_exception_handler(RateLimitExceededError, _rate_limit_handler)
    # Textos legales nuevos sin aceptar (RN-029): 403 con su propio tipo.
    app.add_exception_handler(LegalAcceptanceRequiredError, _legal_acceptance_handler)
    # El despacho exige el segundo factor y la persona no lo tiene: 403 con su propio tipo.
    app.add_exception_handler(TwoFactorSetupRequiredError, _two_factor_required_handler)
