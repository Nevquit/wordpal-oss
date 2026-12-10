"""add smtp proxy column to mail_config

Revision ID: e3a5b7c9d1f2
Revises: d2f4a6b8c0e1
Create Date: 2026-12-03 11:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e3a5b7c9d1f2"
down_revision: Union[str, None] = "d2f4a6b8c0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("mail_config", sa.Column("proxy", sa.String(length=255), nullable=False, server_default=""))


def downgrade() -> None:
    op.drop_column("mail_config", "proxy")
