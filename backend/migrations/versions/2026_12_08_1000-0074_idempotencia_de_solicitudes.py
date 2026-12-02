"""Clave opcional para reconocer reintentos de radicación.

Revision ID: 0074
Revises: 0073
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0074"
down_revision: str | Sequence[str] | None = "0073"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("support_tickets", sa.Column("request_key", sa.Uuid(), nullable=True))
    op.create_index(
        "uq_support_tickets_request_key", "support_tickets", ["user_id", "request_key"], unique=True
    )


def downgrade() -> None:
    op.drop_index("uq_support_tickets_request_key", table_name="support_tickets")
    op.drop_column("support_tickets", "request_key")
