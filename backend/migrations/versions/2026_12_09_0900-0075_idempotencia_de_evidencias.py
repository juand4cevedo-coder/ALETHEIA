"""Clave opcional para reconocer reintentos de carga de evidencias.

Revision ID: 0075
Revises: 0074
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0075"
down_revision: str | Sequence[str] | None = "0074"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("evidences", sa.Column("request_key", sa.Uuid(), nullable=True))
    op.create_index(
        "uq_evidences_request_key",
        "evidences",
        ["case_id", "uploaded_by", "request_key"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_evidences_request_key", table_name="evidences")
    op.drop_column("evidences", "request_key")
