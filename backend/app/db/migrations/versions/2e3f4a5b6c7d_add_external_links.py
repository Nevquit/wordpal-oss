"""add external_links table with two starter resources

Revision ID: 2e3f4a5b6c7d
Revises: 1d2e3f4a5b6c
Create Date: 2026-12-09 11:45:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "2e3f4a5b6c7d"
down_revision: Union[str, None] = "1d2e3f4a5b6c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "external_links",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("subject", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=128), nullable=False),
        sa.Column("url", sa.String(length=512), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_external_links_subject", "external_links", ["subject"], unique=False)
    # 预置用户指定的两条示例资源（固定 id 便于幂等与后续定位）
    op.execute(
        "INSERT INTO external_links (id, subject, title, url, description, created_at) VALUES "
        "('lnk_nce_english', '英语', '新概念英语在线课文', 'https://nce.ichochy.com/', "
        "'新概念英语课文与音频在线学习', CURRENT_TIMESTAMP), "
        "('lnk_jiangshan_map', '历史', '中国历史疆域地图', "
        "'https://deanchen.me/jiangshan-map/?year=121&lang=zh', "
        "'按年份查看历史疆域变迁', CURRENT_TIMESTAMP)"
    )


def downgrade() -> None:
    op.drop_index("ix_external_links_subject", "external_links")
    op.drop_table("external_links")
