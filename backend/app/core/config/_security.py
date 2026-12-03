"""
安全配置：密钥、JWT、CORS、Cookie、超级管理员、会话/IP 控制
"""

import ipaddress
import json
from typing import Annotated, List, Optional, Union
from pydantic import Field, field_validator
from pydantic_settings import NoDecode


class SecuritySettingsMixin:
    """认证、授权和安全相关配置"""

    # ==================== 安全配置 ====================
    SECRET_KEY: str = Field(default="change_me")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60)
    REFRESH_TOKEN_EXPIRE_DAYS: int = Field(default=7)
    ALGORITHM: str = Field(default="HS256")
    ACCESS_TOKEN_COOKIE_NAME: str = Field(default="ws_access_token")
    REFRESH_TOKEN_COOKIE_NAME: str = Field(default="ws_refresh_token")
    COOKIE_SAMESITE: str = Field(default="lax")
    COOKIE_SECURE: bool = Field(default=False)
    COOKIE_DOMAIN: Optional[str] = Field(default=None)

    # ==================== CORS 配置 ====================
    # NoDecode：pydantic-settings 默认会对列表字段先做强制 JSON 解码，
    # 逗号分隔或空值会在进入校验器之前就抛 SettingsError，这里显式关闭
    CORS_ORIGINS: Annotated[List[str], NoDecode] = Field(
        default=["http://localhost:6608", "http://127.0.0.1:6608"]
    )

    # ==================== 超级管理员配置 ====================
    SUPER_ADMIN_USERNAME: str = Field(default="admin")
    SUPER_ADMIN_PASSWORD: str = Field(default="change_me")
    SUPER_ADMIN_EMAIL: str = Field(default="admin@wangsh.com")
    SUPER_ADMIN_FULL_NAME: str = Field(default="系统超级管理员")
    # 仅本地开发显式开启管理员一键登录；生产环境与非 DEBUG 模式强制禁止
    ENABLE_DEV_QUICK_LOGIN: bool = Field(default=False)

    # ==================== 会话/IP 唯一性控制 ====================
    AUTH_TRUST_X_FORWARDED_FOR: bool = Field(default=True)
    AUTH_IP_HEADER_ORDER: str = Field(default="X-Forwarded-For,X-Real-IP,Forwarded,Remote-Addr")
    # 可信反向代理网段（逗号分隔 CIDR）。S7 治理：仅当 socket peer 属于这些
    # 网段时才采纳转发头；为空时忽略所有转发头（fail-closed）。
    AUTH_TRUSTED_PROXY_CIDRS: str = Field(default="")
    AUTH_USER_UNIQUE_PER_IP: bool = Field(default=True)
    AUTH_IP_UNIQUE_PER_USER: bool = Field(default=True)
    AUTH_ENFORCE_SAME_IP_PER_REQUEST: bool = Field(default=False)
    # 管理员（admin / super_admin）允许同时在多端登录，不互相踢下线；学生/教师仍单端互斥
    AUTH_ADMIN_MULTI_SESSION: bool = Field(default=True)
    # 0 表示自动取 ACCESS_TOKEN_EXPIRE_MINUTES*60 或 STUDENT_SESSION_TTL
    AUTH_SESSION_TTL_SECONDS: int = Field(default=0)

    @field_validator("AUTH_TRUSTED_PROXY_CIDRS")
    @classmethod
    def validate_proxy_cidrs(cls, v: str) -> str:
        """每个网段必须是合法 CIDR，配置错误在启动时显式失败。"""
        for item in (v or "").split(","):
            item = item.strip()
            if not item:
                continue
            try:
                ipaddress.ip_network(item, strict=False)
            except ValueError as exc:
                raise ValueError(f"AUTH_TRUSTED_PROXY_CIDRS 含非法网段: {item!r}") from exc
        return v

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        """解析 CORS_ORIGINS，支持 JSON 数组或逗号分隔；空值得到空列表。

        走到这里说明 NoDecode 已关闭了 pydantic-settings 的强制 JSON 解码，
        因此要自己区分「合法 JSON 数组」和「逗号分隔字符串」两种情况：
        前者按数组返回，后者按逗号切分。JSON 能解析但不是数组（例如 `"abc"`、
        `123`）时同样按逗号处理，避免把裸字符串当成 origin 列表。
        """
        if isinstance(v, str):
            try:
                parsed = json.loads(v)
            except json.JSONDecodeError:
                parsed = None
            if isinstance(parsed, list):
                return [str(origin) for origin in parsed]
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v
