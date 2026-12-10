"""FastAPI 应用入口：路由注册、异常处理、CORS、OpenAPI。"""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import __version__
from app.api.v1 import api_router
from app.core.config import settings
from app.core.errors import AppError, app_error_handler, error_response

app = FastAPI(
    title=settings.app_name,
    version=__version__,
    description="词伴 WordPal 后端 API。四端统一数据与事件服务。",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_exception_handler(AppError, app_error_handler)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Pydantic 的 errors() 可能包含不可序列化的 ctx（如 ValueError），统一转成字符串
    details = []
    for err in exc.errors():
        item = {
            "loc": list(err.get("loc", [])),
            "msg": str(err.get("msg", "")),
            "type": str(err.get("type", "")),
        }
        details.append(item)
    return error_response(422, "VALIDATION_ERROR", "参数校验失败", detail=details)


app.include_router(api_router, prefix=settings.api_prefix)


@app.on_event("startup")
async def init_user_submissions_store():
    """用户上传暂存库与主库物理隔离，独立建表（不进主库迁移链）。"""
    from app.db.submissions import init_submissions
    await init_submissions()


@app.get("/", include_in_schema=False)
async def root() -> dict:
    return {"service": settings.app_name, "version": __version__, "docs": "/docs"}
