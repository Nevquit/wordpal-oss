"""add user imported_books

Revision ID: f5a7c9e1b3d2
Revises: e3a5b7c9d1f2
Create Date: 2026-12-03 15:50:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f5a7c9e1b3d2"
down_revision: Union[str, None] = "e3a5b7c9d1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("imported_books", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "imported_books")
