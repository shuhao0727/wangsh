"""Pure state helpers for Typst note updates and compile cache keys."""

from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from typing import Any, Optional, TypeVar

from app.utils.typst_asset_validation import normalize_asset_path


AssetT = TypeVar("AssetT")
_HEX_64_RE = re.compile(r"^[0-9a-f]{64}$")
_TYPST_HEADING_RE = re.compile(r"^[ \t]*(={1,4})[ \t]+(.+?)\s*$")
_TYPST_TRAILING_LABEL_RE = re.compile(r"\s+<[A-Za-z0-9_.:-]+>\s*$")
_TYPST_FENCE_OPEN_RE = re.compile(r"^[ \t]*(`{3,})(.*)$")
_TYPST_FENCE_CLOSE_RE = re.compile(r"^[ \t]*(`{3,})[ \t]*$")


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def sha256_bytes_hex(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def is_valid_sha256(value: Optional[str]) -> bool:
    return bool(isinstance(value, str) and _HEX_64_RE.fullmatch(value.strip().lower()))


def asset_sha256(asset: Any) -> str:
    """优先复用资产行已持久化校验的 SHA-256，避免列表/渲染路径重复读取并哈希二进制大字段。"""
    raw_sha = getattr(asset, "sha256", None)
    if isinstance(raw_sha, str):
        normalized = raw_sha.strip().lower()
        if _HEX_64_RE.fullmatch(normalized):
            return normalized
    content = getattr(asset, "content", None)
    return sha256_bytes_hex(bytes(content)) if content is not None else ""


def extract_typst_toc(content: str) -> list[dict[str, Any]]:
    """从 Typst 源码提取 1~4 级标题目录，忽略围栏代码块并剥离末尾 <label>。"""
    if not content:
        return []
    toc: list[dict[str, Any]] = []
    fence_len = 0
    for line in content.splitlines():
        if fence_len > 0:
            close_match = _TYPST_FENCE_CLOSE_RE.match(line)
            if close_match and len(close_match.group(1)) >= fence_len:
                fence_len = 0
            continue
        open_match = _TYPST_FENCE_OPEN_RE.match(line)
        if open_match:
            ticks, rest = open_match.group(1), open_match.group(2)
            # 单行闭合 ```code``` 不进入多行围栏状态，避免吞掉后续正文标题
            if not re.search(rf"(?<!`)`{{{len(ticks)}}}(?!`)", rest):
                fence_len = len(ticks)
            continue
        match = _TYPST_HEADING_RE.match(line)
        if not match:
            continue
        title = _TYPST_TRAILING_LABEL_RE.sub("", match.group(2)).strip()
        if not title:
            continue
        toc.append({"level": len(match.group(1)), "text": title})
    return toc


def _ordered_unique_assets_with_digest(assets: list[AssetT]) -> list[tuple[str, str, AssetT]]:
    indexed: list[tuple[str, int, str, AssetT]] = []
    for asset in assets or []:
        path = normalize_asset_path(str(getattr(asset, "path", "") or ""))
        asset_id = getattr(asset, "id", None)
        stable_id = asset_id if isinstance(asset_id, int) else 2**63 - 1
        digest = asset_sha256(asset)
        indexed.append((path, stable_id, digest, asset))
    indexed.sort(key=lambda item: (item[0], item[1], item[2]))
    canonical: list[tuple[str, str, AssetT]] = []
    seen_paths: set[str] = set()
    for path, _, digest, asset in indexed:
        if path in seen_paths:
            continue
        seen_paths.add(path)
        canonical.append((path, digest, asset))
    return canonical


def canonical_compile_assets(assets: list[AssetT]) -> list[AssetT]:
    return [asset for _, _, asset in _ordered_unique_assets_with_digest(assets)]


def compile_input_hash(
    *,
    assets: list[Any],
    files: dict,
    entry_path: str,
    style_key: str,
    style_text: str,
) -> str:
    asset_sig = [
        {
            "path": path,
            "sha256": digest,
        }
        for path, digest, _ in _ordered_unique_assets_with_digest(assets)
    ]
    return sha256_hex(
        json.dumps(
            {
                "style_key": style_key,
                "style_text": style_text,
                "entry_path": entry_path,
                "files": files,
                "assets": asset_sig,
            },
            ensure_ascii=False,
            sort_keys=True,
        )
    )


def compile_inputs_changed(
    note: Any,
    *,
    style_key: Optional[str],
    entry_path: Optional[str],
    files: Optional[dict],
    content_typst: Optional[str],
) -> bool:
    return (
        (style_key is not None and style_key != note.style_key)
        or (entry_path is not None and entry_path != note.entry_path)
        or (files is not None and files != note.files)
        or (
            content_typst is not None
            and content_typst != note.content_typst
        )
    )


def apply_note_updates(
    note: Any,
    *,
    title: Optional[str],
    summary: Optional[str],
    category_path: Optional[str],
    published: Optional[bool],
    style_key: Optional[str],
    entry_path: Optional[str],
    files: Optional[dict],
    toc: Optional[list],
    content_typst: Optional[str],
) -> None:
    _apply_descriptive_fields(
        note,
        title=title,
        summary=summary,
        category_path=category_path,
        toc=toc,
    )
    _apply_publication(note, published)
    _apply_compile_fields(
        note,
        style_key=style_key,
        entry_path=entry_path,
        files=files,
        content_typst=content_typst,
    )


def _apply_descriptive_fields(
    note: Any,
    *,
    title: Optional[str],
    summary: Optional[str],
    category_path: Optional[str],
    toc: Optional[list],
) -> None:
    if title is not None:
        note.title = title
    if summary is not None:
        note.summary = summary
    if category_path is not None:
        note.category_path = category_path
    if toc is not None:
        note.toc = toc


def _apply_publication(note: Any, published: Optional[bool]) -> None:
    if published is not None and bool(published) != bool(note.published):
        note.published = bool(published)
        note.published_at = datetime.now() if note.published else None


def _apply_compile_fields(
    note: Any,
    *,
    style_key: Optional[str],
    entry_path: Optional[str],
    files: Optional[dict],
    content_typst: Optional[str],
) -> None:
    if style_key is not None:
        note.style_key = style_key
    if entry_path is not None:
        note.entry_path = entry_path
    if files is not None:
        note.files = files
        if isinstance(files, dict) and "main.typ" in files:
            note.content_typst = files.get("main.typ") or ""
    if content_typst is not None:
        note.content_typst = content_typst


def clear_compile_cache_metadata(note: Any) -> None:
    note.compiled_hash = None
    note.compiled_pdf_path = None
    note.compiled_pdf_size = None
    note.compiled_pdf = None
    note.compiled_at = None


def has_custom_toc(note: Any) -> bool:
    toc = getattr(note, "toc", None)
    if not toc:
        return False
    files = getattr(note, "files", None)
    entry_path = getattr(note, "entry_path", None) or "main.typ"
    entry_source = files.get(entry_path) if isinstance(files, dict) else None
    source_text = str(entry_source or getattr(note, "content_typst", "") or "")
    return list(toc) != extract_typst_toc(source_text)
