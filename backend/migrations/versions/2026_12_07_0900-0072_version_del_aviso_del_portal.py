"""versión del aviso que acepta el cliente del portal

Cada aceptación del aviso de datos del portal guarda la versión del texto (ADR-065). Las
aceptaciones anteriores quedan sin versión: eran del aviso que llamaba corresponsables al
despacho y a ALETHEIA, y el cliente acepta el texto nuevo en su siguiente visita.

Revision ID: 0072
Revises: 0071
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0072"
down_revision: str | Sequence[str] | None = "0071"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("client_portal_accesses", sa.Column("notice_version", sa.Text(), nullable=True))
    op.create_check_constraint(
        op.f("ck_client_portal_accesses_notice_version"),
        "client_portal_accesses",
        "notice_version IS NULL OR char_length(notice_version) BETWEEN 1 AND 20",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_client_portal_accesses_notice_version"), "client_portal_accesses", type_="check"
    )
    op.drop_column("client_portal_accesses", "notice_version")
