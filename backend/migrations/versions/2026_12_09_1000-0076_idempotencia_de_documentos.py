"""Clave opcional para reconocer reintentos de documentos del portal.

Revision ID: 0076
Revises: 0075
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0076"
down_revision: str | Sequence[str] | None = "0075"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("client_portal_documents", sa.Column("request_key", sa.Uuid(), nullable=True))
    op.create_index(
        "uq_portal_documents_request_key",
        "client_portal_documents",
        ["case_id", "uploaded_by", "request_key"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_portal_documents_request_key", table_name="client_portal_documents")
    op.drop_column("client_portal_documents", "request_key")
