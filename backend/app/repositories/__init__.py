"""数据访问层。"""
from app.repositories.user_repo import UserRepo, ClassRepo, AuditRepo
from app.repositories.textbook_repo import TextbookRepo
from app.repositories.learning_repo import LearningRepo
from app.repositories.exam_repo import ExamRepo

__all__ = ["UserRepo", "ClassRepo", "AuditRepo", "TextbookRepo", "LearningRepo", "ExamRepo"]
