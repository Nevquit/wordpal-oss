"""add site events table for traffic analytics

Revision ID: 1d2e3f4a5b6c
Revises: a9c4e7b1d820
Create Date: 2026-12-09 11:20:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "1d2e3f4a5b6c"
down_revision: Union[str, None] = "a9c4e7b1d820"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "site_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("event_type", sa.String(length=32), nullable=False),
        sa.Column("visitor_id", sa.String(length=64), nullable=True),
        sa.Column("user_id", sa.String(length=36), nullable=True),
        sa.Column("path", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_site_events_event_type", "site_events", ["event_type"], unique=False)
    op.create_index("ix_site_events_visitor_id", "site_events", ["visitor_id"], unique=False)
    op.create_index("ix_site_events_user_id", "site_events", ["user_id"], unique=False)
    op.create_index("ix_site_events_created_at", "site_events", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_site_events_created_at", "site_events")
    op.drop_index("ix_site_events_user_id", "site_events")
    op.drop_index("ix_site_events_visitor_id", "site_events")
    op.drop_index("ix_site_events_event_type", "site_events")
    op.drop_table("site_events")
