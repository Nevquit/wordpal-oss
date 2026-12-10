"""add textbook visible_users

Revision ID: 9c2b4e7a1d50
Revises: f5a7c9e1b3d2
Create Date: 2026-12-03 22:40:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9c2b4e7a1d50"
down_revision: Union[str, None] = "f5a7c9e1b3d2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "textbooks",
        sa.Column("visible_users", sa.JSON(), nullable=False, server_default="[]"),
    )


def downgrade() -> None:
    op.drop_column("textbooks", "visible_users")
