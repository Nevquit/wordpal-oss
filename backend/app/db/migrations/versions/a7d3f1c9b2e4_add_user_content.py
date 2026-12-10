"""add user content: user_books, agreement_acceptances, profile visibility

Revision ID: a7d3f1c9b2e4
Revises: 9c2b4e7a1d50
Create Date: 2026-12-04 10:40:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a7d3f1c9b2e4"
down_revision: Union[str, None] = "9c2b4e7a1d50"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("profile_visibility", sa.String(16), nullable=False, server_default="public"),
    )
    op.create_table(
        "user_books",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("owner_id", sa.String(36), nullable=False, index=True),
        sa.Column("submission_id", sa.String(36), nullable=False, index=True),
        sa.Column("textbook_id", sa.String(36), nullable=False, index=True),
        sa.Column("payload", sa.JSON(), nullable=True),
        sa.Column("title", sa.String(128), nullable=False),
        sa.Column("subtitle", sa.String(255), nullable=True),
        sa.Column("price", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("visibility", sa.String(16), nullable=False, server_default="public"),
        sa.Column("status", sa.String(16), nullable=False, server_default="published"),
        sa.Column("downloads", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_table(
        "agreement_acceptances",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("user_id", sa.String(36), nullable=False, index=True),
        sa.Column("agreement_version", sa.String(32), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("agreement_acceptances")
    op.drop_table("user_books")
    op.drop_column("users", "profile_visibility")
