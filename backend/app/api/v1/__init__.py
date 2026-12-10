"""v1 路由聚合。按里程碑逐步注册。"""
from fastapi import APIRouter

from app.api.v1 import admin_mail, auth, errors, exams, health, learning, me, messages, migration, market, review, stats, textbooks, tracking, users, user_content

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(me.router)
api_router.include_router(users.router)
api_router.include_router(textbooks.router)
api_router.include_router(messages.router)
api_router.include_router(learning.router)
api_router.include_router(errors.router)
api_router.include_router(review.router)
api_router.include_router(exams.router)
api_router.include_router(stats.router)
api_router.include_router(tracking.router)
api_router.include_router(market.router)
api_router.include_router(migration.router)
api_router.include_router(admin_mail.router)
api_router.include_router(user_content.router)

__all__ = ["api_router"]
