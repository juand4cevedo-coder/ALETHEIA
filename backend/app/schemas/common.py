"""Tipos que comparten varios esquemas de la API."""

import re
from typing import Annotated, Final

from pydantic import AfterValidator, StringConstraints

# Correo: sin espacios, en minúsculas y con la forma mínima de una dirección. Va como alias
# simple, no con type, para que el contrato lo describa en cada campo y no como un esquema
# aparte.
Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        max_length=254,
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
    ),
]

# Un nombre, un título o un asunto es una sola línea de texto visible. Quedan fuera los
# caracteres de control (el nulo, que PostgreSQL rechaza; los saltos de línea, que rompen el
# asunto de un correo y la fila de una exportación) y los que invierten el sentido de lectura,
# con los que un nombre puede mostrarse distinto de lo que dice.
_NOT_IN_A_LINE: Final = re.compile("[\x00-\x1f\x7f-\x9f\u200e\u200f\u2028-\u202e\u2066-\u2069]")


def _single_line(value: str) -> str:
    if _NOT_IN_A_LINE.search(value):
        msg = "Debe ser una sola línea, sin caracteres de control."
        raise ValueError(msg)
    return value


SingleLine: Final = AfterValidator(_single_line)
