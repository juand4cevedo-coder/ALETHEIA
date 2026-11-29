"""Los nombres, títulos y asuntos son una sola línea de texto visible."""

from typing import Annotated

import pytest
from pydantic import TypeAdapter, ValidationError

from app.schemas.common import SingleLine

_LINEA = TypeAdapter(Annotated[str, SingleLine])


@pytest.mark.parametrize(
    "texto",
    [
        "José Ñúñez Peña",
        "O'Brien & Asociados S.A.S.",
        "Despacho 03 - Juzgado Civil del Circuito",
        "Caso «Aurora» (2026)",
        "Familia 👨‍👩‍👧",
    ],
)
def test_acepta_texto_de_una_linea(texto: str) -> None:
    assert _LINEA.validate_python(texto) == texto


@pytest.mark.parametrize(
    "texto",
    [
        "Ana\x00Restrepo",
        "Ana\nRestrepo",
        "Ana\r\nBcc: otra@example.com",
        "Ana\tRestrepo",
        "Ana\x7fRestrepo",
        "Ana\x85Restrepo",
        "Ana\u2028Restrepo",
        "Ana\u202eopertseR",
        "Ana\u2066Restrepo\u2069",
        "Ana\u200fRestrepo",
    ],
)
def test_rechaza_controles_y_cambios_de_sentido(texto: str) -> None:
    with pytest.raises(ValidationError, match="una sola línea"):
        _LINEA.validate_python(texto)
