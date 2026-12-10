"""统一异常与错误码。"""
from typing import Any, Optional

from fastapi import Request
from fastapi.responses import JSONResponse


class AppError(Exception):
    """业务异常基类，携带 HTTP 状态码与业务错误码。"""

    def __init__(self, status_code: int, code: str, message: str, detail: Any = None):
        self.status_code = status_code
        self.code = code
        self.message = message
        self.detail = detail
        super().__init__(message)


class NotFoundError(AppError):
    def __init__(self, message: str = "资源不存在", detail: Any = None):
        super().__init__(404, "NOT_FOUND", message, detail)


class ConflictError(AppError):
    def __init__(self, message: str = "资源冲突", detail: Any = None):
        super().__init__(409, "CONFLICT", message, detail)


class ValidationError(AppError):
    def __init__(self, message: str = "参数错误", detail: Any = None):
        super().__init__(400, "VALIDATION_ERROR", message, detail)


class UnauthorizedError(AppError):
    def __init__(self, message: str = "未登录或凭证失效", detail: Any = None):
        super().__init__(401, "UNAUTHORIZED", message, detail)


class ForbiddenError(AppError):
    def __init__(self, message: str = "没有权限执行该操作", detail: Any = None):
        super().__init__(403, "FORBIDDEN", message, detail)


def error_response(status_code: int, code: str, message: str, detail: Optional[Any] = None) -> JSONResponse:
    body = {"ok": False, "error": {"code": code, "message": message}}
    if detail is not None:
        body["error"]["detail"] = detail
    return JSONResponse(status_code=status_code, content=body)


async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    return error_response(exc.status_code, exc.code, exc.message, exc.detail)
