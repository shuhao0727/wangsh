"""
XBK 前台可见性与公开模式配置
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field

XbkPublicMode = Literal["self_lookup", "full_roster"]


class XbkPublicConfig(BaseModel):
    enabled: bool = Field(..., description="是否在前台公开显示 XBK 入口")
    public_mode: XbkPublicMode = Field(
        default="self_lookup",
        description="公开模式：self_lookup（自助查课，零名册泄露）或 full_roster（全表公开）",
    )


class XbkPublicConfigUpdate(BaseModel):
    enabled: bool = Field(..., description="是否在前台公开显示 XBK 入口")
    public_mode: Optional[XbkPublicMode] = Field(
        default=None,
        description="可选更新公开模式；省略时保留既有模式（默认 self_lookup）",
    )
