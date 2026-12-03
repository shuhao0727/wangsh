
import ast
import asyncio
import time
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel

from app.api.pythonlab.constants import MAX_CODE_SIZE_BYTES
from app.api.pythonlab.cpu_limits import run_cpu
from app.core.session_guard import extract_client_ip
from app.utils.rate_limit import rate_limiter

try:
    from pyflakes import api as pyflakes_api
    from pyflakes import reporter as pyflakes_reporter
    HAS_PYFLAKES = True
except ImportError:
    HAS_PYFLAKES = False

router = APIRouter()
_SYNTAX_IP_WINDOW_LIMIT = 180
_SYNTAX_IP_WINDOW_SECONDS = 60

class SyntaxCheckRequest(BaseModel):
    code: str

class SyntaxErrorDetail(BaseModel):
    line: int
    col: int
    message: str
    endLine: Optional[int] = None
    endCol: Optional[int] = None
    source: str = "syntax"

class SyntaxCheckResponse(BaseModel):
    ok: bool
    errors: List[SyntaxErrorDetail] = []
    timestamp: float

if HAS_PYFLAKES:
    class ListReporter(pyflakes_reporter.Reporter):
        def __init__(self):
            self.errors: List[SyntaxErrorDetail] = []

        def unexpectedError(self, filename, msg):
            self.errors.append(SyntaxErrorDetail(line=1, col=1, message=str(msg), source="lint"))

        def syntaxError(self, filename, msg, lineno, offset, text):
            self.errors.append(SyntaxErrorDetail(
                line=lineno, 
                col=offset, 
                message=str(msg), 
                source="syntax"
            ))

        def flake(self, message):
            self.errors.append(SyntaxErrorDetail(
                line=message.lineno,
                col=message.col,
                message=message.message % message.message_args,
                source="lint"
            ))

def _check_syntax_sync(code: str) -> List[SyntaxErrorDetail]:
    errors: List[SyntaxErrorDetail] = []

    try:
        ast.parse(code)
    except RecursionError:
        errors.append(SyntaxErrorDetail(
            line=1,
            col=1,
            message="代码嵌套过深，无法解析",
            source="syntax",
        ))
    except SyntaxError as e:
        lineno = int(e.lineno or 1)
        offset = int(e.offset or 1)
        end_lineno = int(getattr(e, "end_lineno", lineno) or lineno)
        end_offset = int(getattr(e, "end_offset", offset) or offset)
        errors.append(SyntaxErrorDetail(
            line=lineno,
            col=offset,
            message=str(e.msg),
            endLine=end_lineno,
            endCol=end_offset,
            source="syntax"
        ))

    if HAS_PYFLAKES and not errors:
        reporter = ListReporter()
        try:
            pyflakes_api.check(code, "input.py", reporter)
            errors.extend(reporter.errors)
        except Exception:
            pass
    return errors


@router.post("/syntax/check", response_model=SyntaxCheckResponse)
async def check_syntax(payload: SyntaxCheckRequest, request: Request = None):
    # 公开端点的 CPU 密集检查：按 IP 滑动窗口限流（180 次/60 秒），
    # 兼顾学校 NAT 共用出口下整班并发编辑，同时配合 256KB 上限与 2 并发线程池防 DoS。
    # request 为 None 表示进程内直接调用（单元测试），跳过限流。
    if request is not None:
        client_ip = extract_client_ip(request)
        await rate_limiter.check_window(
            f"pythonlab-syntax:{client_ip}",
            limit=_SYNTAX_IP_WINDOW_LIMIT,
            window_seconds=_SYNTAX_IP_WINDOW_SECONDS,
        )

    code = payload.code
    if len(code.encode("utf-8")) > MAX_CODE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"代码超过 {MAX_CODE_SIZE_BYTES} 字节",
        )

    errors = await asyncio.to_thread(run_cpu, _check_syntax_sync, code)
    return {
        "ok": len(errors) == 0,
        "errors": errors,
        "timestamp": time.time()
    }
