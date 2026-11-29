"""quitar el índice duplicado de las tareas de plantilla

La restricción única uq_task_template_items_template_id_position ya crea un índice sobre
(template_id, position). El índice ix_task_template_items_template_id_position cubría las mismas
columnas: duplicaba el costo de cada escritura sin servir a ninguna consulta.

Revision ID: 0070
Revises: 0069
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0070"
down_revision: str | Sequence[str] | None = "0069"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_index("ix_task_template_items_template_id_position", table_name="task_template_items")


def downgrade() -> None:
    op.create_index(
        "ix_task_template_items_template_id_position",
        "task_template_items",
        ["template_id", "position"],
    )
