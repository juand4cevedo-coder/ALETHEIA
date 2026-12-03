"""Clave opcional para reconocer reintentos de una solicitud de exportación.

Revision ID: 0073
Revises: 0072
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0073"
down_revision: str | Sequence[str] | None = "0072"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("exports", sa.Column("request_key", sa.Uuid(), nullable=True))
    op.create_index(
        "uq_exports_request_key", "exports", ["case_id", "requested_by", "request_key"], unique=True
    )


def downgrade() -> None:
    op.drop_index("uq_exports_request_key", table_name="exports")
    op.drop_column("exports", "request_key")
