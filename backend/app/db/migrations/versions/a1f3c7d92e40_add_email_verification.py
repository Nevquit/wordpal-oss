"""add email verification for password recovery

Revision ID: a1f3c7d92e40
Revises: c4d2e8f10a6b
Create Date: 2026-12-03 08:45:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1f3c7d92e40"
down_revision: Union[str, None] = "c4d2e8f10a6b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("email", sa.String(length=128), nullable=True))
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=False)
    op.create_table(
        "email_codes",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("email", sa.String(length=128), nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("purpose", sa.String(length=16), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(op.f("ix_email_codes_email"), "email_codes", ["email"], unique=False)
    op.create_index(op.f("ix_email_codes_purpose"), "email_codes", ["purpose"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_email_codes_purpose"), table_name="email_codes")
    op.drop_index(op.f("ix_email_codes_email"), table_name="email_codes")
    op.drop_table("email_codes")
    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_column("users", "email")
