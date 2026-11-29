"""ruta de búsqueda segura en el borrado de avisos

purge_old_notifications (0069) es SECURITY DEFINER y fijaba search_path = pg_catalog, public.
Sin pg_temp al final de la lista, PostgreSQL busca las tablas primero en el esquema temporal
de quien llama: una sesión que pudiera crear una tabla temporal notifications haría que la
función, con los permisos del dueño, borrara en esa tabla en lugar de la real. Hoy
aletheia_app no tiene el permiso TEMP, así que no es explotable, pero las demás funciones
SECURITY DEFINER ya terminan su ruta en pg_temp y esta queda igual que ellas.

Revision ID: 0071
Revises: 0070
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0071"
down_revision: str | Sequence[str] | None = "0070"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER FUNCTION purge_old_notifications() SET search_path = pg_catalog, public, pg_temp"
    )


def downgrade() -> None:
    op.execute("ALTER FUNCTION purge_old_notifications() SET search_path = pg_catalog, public")
