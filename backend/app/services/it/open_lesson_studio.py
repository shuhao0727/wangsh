"""公开课后台 AI 课件适配与局部补丁排错服务。"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.it.open_lesson import ItOpenLesson
from app.services.agents.chat_blocking import run_agent_chat_blocking
from app.services.it.open_lesson_packages import (
    list_package_files,
    read_package_text_file,
)

MAX_PROMPT_TOTAL_CHARS = 80_000


def build_relay_prompt_snippet(code: str) -> str:
    base = f"/api/v1/it/open-lessons/relay/{code}"
    return (
        "【WangSh 公开课网站中转接口约定（均使用相对路径，家/校公网自动适配）】\n"
        f"- 学生提交数据：POST {base}/push\n"
        "  Body JSON: { \"student_name\": \"张三\", \"payload\": { /* 任意课程数据 */ } }\n"
        f"- 教师拉取全部提交：GET {base}/list  -> 返回 {{ batch_id, batch_label, state, total, items: [{{ id, student_name, payload, created_at }}] }}\n"
        f"- 读取当前课堂状态：GET {base}/state -> 返回 {{ batch_id, batch_label, state }}\n"
        f"- 教师广播/更新状态：PUT {base}/state  Body JSON: {{ \"state\": {{ ... }}, \"merge\": true }}\n"
        f"- 教师清空当前数据：DELETE {base}/clear\n"
        f"- 实时推送（SSE，可选）：new EventSource('{base}/events')，通过 onmessage 接收 JSON（字段 type 为 submission / state / cleared / batch_changed）\n"
        "请把教师端（teacher.html）和学生端（student.html）写成纯前端网页，直接调用上述相对路径接口，不要写死 localhost 或局域网 IP。"
    )


def _extract_json_block(raw: str) -> Optional[Dict[str, Any]]:
    text = (raw or "").strip()
    if not text:
        return None
    fenced = re.findall(r"```(?:json)?\s*([\s\S]*?)```", text, flags=re.IGNORECASE)
    candidates = fenced + [text]
    for cand in candidates:
        s = cand.strip()
        start = s.find("{")
        end = s.rfind("}")
        if start == -1 or end <= start:
            continue
        try:
            parsed = json.loads(s[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            continue
    return None


def _select_target_files(lesson: ItOpenLesson, requested: List[str]) -> List[str]:
    all_files = list_package_files(lesson.code, int(lesson.package_version or 0))
    editable = [str(f["path"]) for f in all_files if f.get("editable")]
    if requested:
        picked = [p for p in requested if p in editable]
        if picked:
            return picked
    defaults = [p for p in (lesson.student_entry, lesson.teacher_entry) if p and p in editable]
    if defaults:
        return defaults
    return editable[:3]


def _build_debug_prompt(
    lesson: ItOpenLesson,
    file_contents: Dict[str, str],
    instruction: str,
    console_logs: Optional[str],
) -> str:
    sections: List[str] = [
        "你是 WangSh 公开课 HTML 课件适配与排错助手。",
        build_relay_prompt_snippet(lesson.code),
        "重要要求：",
        "1. 只返回局部精确替换补丁（Search/Replace），绝不要重写或省略整份 HTML！",
        "2. 每条补丁的 find 必须是目标源码中逐字完全匹配的唯一片段（保留原始缩进与换行）。",
        "3. 请严格输出一个 JSON 代码块，结构如下：",
        '```json\n{"summary": "一句话说明原因与改法", "patches": [{"file": "student.html", "find": "原代码片段", "replace": "替换后代码片段", "reason": "修改说明"}]}\n```',
        "如果只需诊断无需改动，patches 返回空数组 []。",
        f"\n【老师需求/现象】\n{instruction.strip()}",
    ]
    if console_logs and console_logs.strip():
        sections.append(f"\n【浏览器/中转日志】\n{console_logs.strip()}")

    used = 0
    sections.append("\n【当前课件源码】")
    for path, content in file_contents.items():
        budget = MAX_PROMPT_TOTAL_CHARS - used
        if budget <= 500:
            break
        snippet = content if len(content) <= budget else content[:budget] + "\n<!-- truncated -->"
        used += len(snippet)
        sections.append(f"\n--- FILE: {path} ---\n{snippet}")
    return "\n".join(sections)


def _normalize_debug_patches(
    raw_patches: Any,
    file_contents: Dict[str, str],
) -> List[Dict[str, Any]]:
    normalized: List[Dict[str, Any]] = []
    for item in raw_patches or []:
        if not isinstance(item, dict):
            continue
        f_path = str(item.get("file") or "").strip()
        find_text = str(item.get("find") or "")
        replace_text = str(item.get("replace") or "")
        if not f_path or not find_text:
            continue
        src = file_contents.get(f_path)
        normalized.append({
            "file": f_path,
            "find": find_text,
            "replace": replace_text,
            "reason": str(item.get("reason") or "").strip(),
            "matched": bool(src is not None and find_text in src),
        })
    return normalized


async def run_studio_ai_debug(
    db: AsyncSession,
    lesson: ItOpenLesson,
    *,
    agent_id: int,
    instruction: str,
    target_files: List[str],
    console_logs: Optional[str] = None,
) -> Dict[str, Any]:
    ver = int(lesson.package_version or 0)
    if lesson.lesson_type != "package" or ver <= 0:
        raise HTTPException(status_code=400, detail="请先上传公开课 .zip 资源包")

    paths = _select_target_files(lesson, target_files)
    if not paths:
        raise HTTPException(status_code=400, detail="未找到可调试的 HTML/JS 文本文件")
    file_contents = {p: read_package_text_file(lesson.code, ver, p) for p in paths}
    prompt = _build_debug_prompt(lesson, file_contents, instruction, console_logs)

    raw_reply = await run_agent_chat_blocking(
        db,
        agent_id=agent_id,
        message=prompt,
        allow_inactive=True,
    )
    parsed = _extract_json_block(raw_reply or "")
    if not parsed:
        return {
            "summary": (raw_reply or "AI 未返回结构化补丁").strip(),
            "patches": [],
            "raw_reply": raw_reply or "",
            "inspected_files": paths,
        }

    return {
        "summary": str(parsed.get("summary") or "已完成分析").strip(),
        "patches": _normalize_debug_patches(parsed.get("patches"), file_contents),
        "raw_reply": raw_reply or "",
        "inspected_files": paths,
    }
