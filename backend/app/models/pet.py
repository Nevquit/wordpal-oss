"""宠物与经济模型：宠物、钱包、流水、库存、商店。"""
from datetime import datetime

from sqlalchemy import DateTime, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import UUIDPkMixin, CreatedAtMixin, utcnow


class Pet(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "pets"

    user_id: Mapped[str] = mapped_column(String(36), nullable=False, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False, default="cat")
    level: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    exp: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    mood: Mapped[int] = mapped_column(Integer, nullable=False, default=80)
    hunger: Mapped[int] = mapped_column(Integer, nullable=False, default=80)
    equipped: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    last_decay_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, default=utcnow)
    last_play_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Wallet(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "wallets"

    user_id: Mapped[str] = mapped_column(String(36), nullable=False, unique=True, index=True)
    points: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_earned: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class WalletLedger(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "wallet_ledgers"

    user_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(String(128), nullable=False)
    event_id: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)


class PetInventory(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "pet_inventory"

    user_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    sku: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class ShopItem(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "shop_items"

    sku: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    category: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    price: Mapped[int] = mapped_column(Integer, nullable=False)
    part: Mapped[str | None] = mapped_column(String(32), nullable=True)
    mood_bonus: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    hunger_bonus: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)
