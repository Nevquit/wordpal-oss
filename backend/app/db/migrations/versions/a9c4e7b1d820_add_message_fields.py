"""add access request message fields: recipient_id / sender_name / is_read

Revision ID: a9c4e7b1d820
Revises: b6e8a2c4d910
Create Date: 2026-12-04 20:55:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a9c4e7b1d820"
down_revision: Union[str, None] = "b6e8a2c4d910"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("access_requests", sa.Column("recipient_id", sa.String(36), nullable=True))
    op.create_index("ix_access_requests_recipient_id", "access_requests", ["recipient_id"], unique=False)
    op.add_column("access_requests", sa.Column("sender_name", sa.String(64), nullable=True))
    op.add_column("access_requests", sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("access_requests", "is_read")
    op.drop_column("access_requests", "sender_name")
    op.drop_index("ix_access_requests_recipient_id", "access_requests")
    op.drop_column("access_requests", "recipient_id")
