"""
应用配置 —— 按领域拆分后由主 Settings 类统一组装。

各模块文件：
  _base.py       — 项目信息、服务器、部署、前端、调试、时区
  _security.py   — 密钥、JWT、CORS、超级管理员、会话/IP
  _database.py   — PostgreSQL、Redis、Celery、向量数据库
  _pythonlab.py  — PythonLab 沙箱调试环境
  _services.py   — AI 智能体、HTTPX、文章缓存、Typst、GitHub 同步、SSE
"""

import os
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import model_validator

from app.core.config._base import BaseSettingsMixin, PROJECT_ROOT
from app.core.config._security import SecuritySettingsMixin
from app.core.config._database import DatabaseSettingsMixin
from app.core.config._pythonlab import PythonLabSettingsMixin
from app.core.config._services import ServicesSettingsMixin


def _validate_fernet_key(value: str | None) -> None:
    """验证生产环境智能体 API Key 加密密钥为合法 Fernet 格式。"""
    from cryptography.fernet import Fernet

    try:
        Fernet(str(value or "").strip().encode("utf-8"))
    except (ValueError, TypeError) as exc:
        raise ValueError("AGENT_API_KEY_ENCRYPTION_KEY 不是合法的 Fernet 密钥") from exc


def _resolve_typst_pdf_storage_dir(
    configured_dir: str,
    deployment_env: str,
    debug: bool,
) -> str:
    """推导 Typst PDF 存储目录，保持容器/开发/生产隔离。"""
    current = (configured_dir or "").strip()
    if current and not current.startswith("/app/"):
        return configured_dir
    if deployment_env == "docker" or os.path.exists("/.dockerenv"):
        return "/app/data/typst_pdfs"
    if (deployment_env or "").strip().lower() == "development" or debug:
        return str(PROJECT_ROOT / "data" / "dev" / "typst_pdfs")
    return str(PROJECT_ROOT / "data" / "typst_pdfs")


class Settings(
    BaseSettingsMixin,
    SecuritySettingsMixin,
    DatabaseSettingsMixin,
    PythonLabSettingsMixin,
    ServicesSettingsMixin,
    BaseSettings,
):
    """WangSh 全局配置 —— 按领域继承各 Mixin，仅保留跨域校验逻辑"""

    # ── 跨域 model_validator ──

    @model_validator(mode="after")
    def validate_dev_quick_login(self):
        """生产环境或非 DEBUG 模式强制禁止开启开发一键登录。"""
        if self.ENABLE_DEV_QUICK_LOGIN and (
            not self.DEBUG or str(self.DEPLOYMENT_ENV).strip().lower() == "production"
        ):
            raise ValueError("生产环境或非 DEBUG 模式禁止开启 ENABLE_DEV_QUICK_LOGIN")
        return self

    @model_validator(mode="after")
    def validate_security_settings(self):
        """生产环境安全校验 + 开发/测试默认值填充"""

        # 连接池默认值
        if "POSTGRES_MAX_CONNECTIONS" not in self.model_fields_set:
            self.POSTGRES_MAX_CONNECTIONS = 20 if self.DEBUG else 50
        if "DB_MAX_OVERFLOW" not in self.model_fields_set:
            self.DB_MAX_OVERFLOW = 10 if self.DEBUG else 20
        if "DB_POOL_TIMEOUT_SECONDS" not in self.model_fields_set:
            self.DB_POOL_TIMEOUT_SECONDS = 15 if self.DEBUG else 30

        self.COOKIE_SAMESITE = (self.COOKIE_SAMESITE or "lax").lower()
        if not self.DEBUG and "COOKIE_SECURE" not in self.model_fields_set:
            self.COOKIE_SECURE = True

        # 生产环境强制要求
        if not self.DEBUG:
            def must_set(name: str, value: str):
                if not value or str(value).strip() in {"", "change_me"}:
                    raise ValueError(f"{name} 未配置或仍为默认值，请在 .env 中设置为安全值")

            must_set("SECRET_KEY", self.SECRET_KEY)
            must_set("POSTGRES_PASSWORD", self.POSTGRES_PASSWORD)
            must_set("SUPER_ADMIN_PASSWORD", self.SUPER_ADMIN_PASSWORD)
            must_set("AGENT_API_KEY_ENCRYPTION_KEY", self.AGENT_API_KEY_ENCRYPTION_KEY or "")
            _validate_fernet_key(self.AGENT_API_KEY_ENCRYPTION_KEY)

            if len(self.SECRET_KEY) < 32:
                raise ValueError("SECRET_KEY 长度过短，建议至少 32 字符")

        # 路径推导：容器内固定 /app/data/typst_pdfs；本地开发与 start-dev.sh / docker-compose.dev.yml 对齐使用 data/dev/typst_pdfs，本地生产回退 data/typst_pdfs。
        self.TYPST_PDF_STORAGE_DIR = _resolve_typst_pdf_storage_dir(
            self.TYPST_PDF_STORAGE_DIR,
            self.DEPLOYMENT_ENV,
            self.DEBUG,
        )
        if not (self.DAP_HOST_IP or "").strip():
            if self.DEPLOYMENT_ENV == "docker" or os.path.exists("/.dockerenv"):
                self.DAP_HOST_IP = "host.docker.internal"
            else:
                self.DAP_HOST_IP = "127.0.0.1"
        return self

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


# 全局配置实例 —— 保持向后兼容：from app.core.config import settings
settings = Settings()
