"""所有 SQLAlchemy 模型集中导出，供 Alembic 与 create_all 发现。"""
from app.db.base import Base
from app.models.user import Class, User, AuditLog
from app.models.email_code import EmailCode
from app.models.mail_config import MailConfig
from app.models.textbook import Textbook, Unit, Lesson, Text, ContentItem, ImportBatch, AccessRequest
from app.models.learning import StudentProgress, ErrorItem, StudyLog, LearningSession
from app.models.exam import ExamReport, ExamDraft
from app.models.pet import Pet, Wallet, WalletLedger, PetInventory, ShopItem
from app.models.event import ProcessedEvent, Outbox
from app.models.user_content import UserBook, AgreementAcceptance
from app.models.site_event import SiteEvent
from app.models.external_link import ExternalLink

__all__ = [
    "Base",
    "Class", "User", "AuditLog", "EmailCode", "MailConfig",
    "Textbook", "Unit", "Lesson", "Text", "ContentItem", "ImportBatch", "AccessRequest",
    "StudentProgress", "ErrorItem", "StudyLog", "LearningSession",
    "ExamReport", "ExamDraft",
    "Pet", "Wallet", "WalletLedger", "PetInventory", "ShopItem",
    "ProcessedEvent", "Outbox",
    "UserBook", "AgreementAcceptance", "SiteEvent", "ExternalLink",
]
