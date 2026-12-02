"""Pruebas del formato Problem Details en las respuestas de error."""

from collections.abc import Iterator

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import TypeAdapter
from sqlalchemy.exc import DataError

from app.core.config import Settings
from app.core.errors import PROBLEM_JSON
from app.core.middleware import REQUEST_ID_HEADER
from app.main import create_app
from app.schemas.errors import Problem, ValidationProblem

# Validan cada cuerpo contra el esquema que publica el contrato, que no admite campos extra.
_PROBLEM = TypeAdapter(Problem)
_VALIDATION_PROBLEM = TypeAdapter(ValidationProblem)


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    app: FastAPI = create_app(settings)

    @app.get("/prueba/conflicto")
    def conflicto() -> None:
        raise HTTPException(status_code=409, detail="El caso ya existe.")

    @app.get("/prueba/numero")
    def numero(valor: int) -> int:
        return valor

    @app.get("/prueba/falla")
    def falla() -> None:
        msg = "detalle interno que no debe salir"
        raise RuntimeError(msg)

    @app.get("/prueba/dato-invalido")
    def dato_invalido() -> None:
        orig = ValueError("Ana\x00Restrepo, el valor que no debe salir")
        raise DataError("INSERT INTO users ...", {"full_name": "Ana\x00Restrepo"}, orig)

    # Sin relanzar la excepción: la prueba revisa lo que recibe el cliente.
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def test_ruta_inexistente_responde_problem_details(client: TestClient) -> None:
    response = client.get("/no-existe")

    assert response.status_code == 404
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-type"] == PROBLEM_JSON
    assert response.json() == {
        "type": "about:blank",
        "title": "Not Found",
        "status": 404,
        "instance": "/no-existe",
        "request_id": response.headers[REQUEST_ID_HEADER],
    }


def test_http_exception_conserva_el_detalle(client: TestClient) -> None:
    response = client.get("/prueba/conflicto")

    assert response.status_code == 409
    assert response.json()["detail"] == "El caso ya existe."
    _PROBLEM.validate_python(response.json())


def test_metodo_no_permitido_conserva_allow(client: TestClient) -> None:
    response = client.post("/prueba/conflicto")

    assert response.status_code == 405
    assert response.headers["allow"] == "GET"
    assert response.headers["content-type"] == PROBLEM_JSON


def test_validacion_no_devuelve_el_valor_recibido(client: TestClient) -> None:
    response = client.get("/prueba/numero", params={"valor": "dato-sensible"})

    assert response.status_code == 422
    assert response.headers["content-type"] == PROBLEM_JSON
    body = response.json()
    assert body["errors"][0]["loc"] == ["query", "valor"]
    assert "dato-sensible" not in response.text
    _VALIDATION_PROBLEM.validate_python(body)


def test_respuesta_sin_politica_explicita_no_se_almacena(client: TestClient) -> None:
    response = client.get("/prueba/numero", params={"valor": 42})
    assert response.status_code == 200
    assert response.json() == 42
    assert response.headers["cache-control"] == "no-store"


def test_error_inesperado_no_expone_la_traza(client: TestClient) -> None:
    response = client.get("/prueba/falla")

    assert response.status_code == 500
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-type"] == PROBLEM_JSON
    assert response.json()["detail"] == "Ocurrió un error inesperado."
    assert response.json()["request_id"] == response.headers[REQUEST_ID_HEADER]
    assert "detalle interno" not in response.text
    assert "Traceback" not in response.text
    _PROBLEM.validate_python(response.json())


def test_un_dato_que_postgresql_rechaza_responde_422_sin_el_valor(client: TestClient) -> None:
    """Un carácter nulo o un número fuera de rango es un dato inválido, no una falla: 422."""
    response = client.get("/prueba/dato-invalido")

    assert response.status_code == 422
    assert response.headers["content-type"] == PROBLEM_JSON
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["detail"] == "La solicitud tiene datos inválidos."
    assert "Restrepo" not in response.text
    _PROBLEM.validate_python(response.json())
