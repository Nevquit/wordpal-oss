"""add mail_config for admin-editable SMTP settings

Revision ID: d2f4a6b8c0e1
Revises: a1f3c7d92e40
Create Date: 2026-12-03 10:25:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d2f4a6b8c0e1"
down_revision: Union[str, None] = "a1f3c7d92e40"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "mail_config",
        sa.Column("id", sa.String(length=16), primary_key=True),
        sa.Column("host", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("port", sa.Integer(), nullable=False, server_default="587"),
        sa.Column("user", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("password", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("sender", sa.String(length=255), nullable=False, server_default="WordPal <noreply@wordpal.local>"),
        sa.Column("use_tls", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("code_ttl_minutes", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("resend_cooldown_seconds", sa.Integer(), nullable=False, server_default="60"),
    )


def downgrade() -> None:
    op.drop_table("mail_config")
