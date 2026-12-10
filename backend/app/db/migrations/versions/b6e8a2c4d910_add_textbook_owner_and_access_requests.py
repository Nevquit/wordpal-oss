"""add textbook created_by + access_requests

Revision ID: b6e8a2c4d910
Revises: a7d3f1c9b2e4
Create Date: 2026-12-04 16:55:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b6e8a2c4d910"
down_revision: Union[str, None] = "a7d3f1c9b2e4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "textbooks",
        sa.Column("created_by", sa.String(36), nullable=True),
    )
    op.create_index("ix_textbooks_created_by", "textbooks", ["created_by"], unique=False)
    op.create_table(
        "access_requests",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("user_id", sa.String(36), nullable=False, index=True),
        sa.Column("textbook_id", sa.String(36), nullable=False, index=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("status", sa.String(16), nullable=False, server_default="pending", index=True),
        sa.Column("reviewed_at", sa.String(32), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("access_requests")
    op.drop_index("ix_textbooks_created_by", "textbooks")
    op.drop_column("textbooks", "created_by")
