"""公开课 .zip 课件资源包存储、安全解压与局部补丁管理。"""

from __future__ import annotations

import io
import mimetypes
import shutil
import stat
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException, status

from app.core.config import settings

MAX_PACKAGE_ZIP_BYTES = 14 * 1024 * 1024  # 14 MiB（稳妥落在网关 16MB 限额内）
MAX_PACKAGE_UNCOMPRESSED_BYTES = 40 * 1024 * 1024
MAX_PACKAGE_FILES = 300
MAX_EDITABLE_TEXT_BYTES = 512 * 1024

TEXT_FILE_EXTENSIONS = frozenset({
    ".html", ".htm", ".js", ".mjs", ".css", ".json", ".txt", ".csv", ".svg",
})
ALLOWED_ASSET_EXTENSIONS = TEXT_FILE_EXTENSIONS | frozenset({
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp",
    ".woff", ".woff2", ".ttf", ".otf", ".eot",
    ".mp3", ".wav", ".ogg", ".mp4", ".webm", ".pdf", ".wasm", ".map",
})
_EXPLICIT_MIME_TYPES: Dict[str, str] = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".wasm": "application/wasm",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".webp": "image/webp",
}


@dataclass(frozen=True)
class ExtractedPackageResult:
    files: List[str]
    html_files: List[str]
    student_entry: str
    teacher_entry: Optional[str]


def get_packages_root() -> Path:
    return Path(settings.UPLOAD_FOLDER).resolve() / "open_lessons"


def get_lesson_dir(code: str) -> Path:
    safe_code = (code or "").strip()
    if not safe_code or "/" in safe_code or "\\" in safe_code or ".." in safe_code:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="非法的公开课标识")
    return get_packages_root() / safe_code


def get_version_dir(code: str, version: int) -> Path:
    if version <= 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="该公开课尚未上传课件资源包")
    return get_lesson_dir(code) / f"v{version}"


def _is_ignored_zip_member(parts: Tuple[str, ...]) -> bool:
    if not parts:
        return True
    if "__MACOSX" in parts:
        return True
    name = parts[-1]
    return name == ".DS_Store" or name.startswith("._")


def _parse_member_parts(raw_name: str) -> Optional[Tuple[str, ...]]:
    normalized = raw_name.replace("\\", "/").strip("/")
    if not normalized:
        return None
    posix = PurePosixPath(normalized)
    if posix.is_absolute():
        raise HTTPException(status_code=400, detail="资源包包含非法绝对路径")
    parts = posix.parts
    if any(p in ("..", ".") or ":" in p for p in parts):
        raise HTTPException(status_code=400, detail="资源包包含非法相对路径")
    if _is_ignored_zip_member(parts):
        return None
    return parts


def _detect_single_root_prefix(all_parts: List[Tuple[str, ...]]) -> Optional[str]:
    if not all_parts:
        return None
    first_segments = {parts[0] for parts in all_parts}
    if len(first_segments) == 1 and all(len(parts) >= 2 for parts in all_parts):
        return next(iter(first_segments))
    return None


def _pick_entries(html_files: List[str]) -> Tuple[str, Optional[str]]:
    if not html_files:
        raise HTTPException(status_code=400, detail="资源包内未找到任何 .html 网页文件")
    ranked = sorted(html_files, key=lambda p: (p.count("/"), p.lower()))

    def _find(keywords: Tuple[str, ...], exclude: Optional[str] = None) -> Optional[str]:
        for path in ranked:
            if path == exclude:
                continue
            stem = PurePosixPath(path).stem.lower()
            if any(k in stem for k in keywords):
                return path
        return None

    student = _find(("student", "stu", "client", "learner", "学生"))
    teacher = _find(("teacher", "admin", "host", "dashboard", "screen", "control", "教师", "大屏"), exclude=student)
    if not student:
        student = _find(("index", "main"), exclude=teacher)
    if not student:
        student = next((p for p in ranked if p != teacher), ranked[0])
    if teacher == student:
        teacher = None
    return student, teacher


def _decode_zip_filename(info: zipfile.ZipInfo) -> str:
    """兼容 Windows GBK/GB18030 与未标 0x800 的 UTF-8 Zip 条目名，防止中文文件名乱码。"""
    if info.flag_bits & 0x800:
        return info.filename
    try:
        raw_bytes = info.filename.encode("cp437")
    except UnicodeEncodeError:
        return info.filename
    for encoding in ("utf-8", "gb18030"):
        try:
            return raw_bytes.decode(encoding)
        except UnicodeDecodeError:
            continue
    return info.filename


def _extract_one_zip_member(
    zf: zipfile.ZipFile,
    info: zipfile.ZipInfo,
    current_count: int,
    total_size: int,
) -> Optional[Tuple[Tuple[str, ...], bytes, int]]:
    if info.is_dir():
        return None
    mode = (info.external_attr >> 16) & 0o170000
    if mode == stat.S_IFLNK:
        raise HTTPException(status_code=400, detail="资源包不允许包含符号链接")
    parts = _parse_member_parts(_decode_zip_filename(info))
    if parts is None:
        return None
    if current_count >= MAX_PACKAGE_FILES:
        raise HTTPException(status_code=400, detail=f"资源包文件数超过 {MAX_PACKAGE_FILES} 个上限")
    ext = PurePosixPath(parts[-1]).suffix.lower()
    if ext and ext not in ALLOWED_ASSET_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"资源包包含不支持的文件类型：{ext}")
    data = zf.read(info)
    next_total = total_size + len(data)
    if next_total > MAX_PACKAGE_UNCOMPRESSED_BYTES:
        raise HTTPException(status_code=413, detail="资源包解压后体积超过 40 MB 上限")
    return parts, data, next_total


def _read_zip_entries(zip_bytes: bytes) -> List[Tuple[Tuple[str, ...], bytes]]:
    if not zip_bytes or len(zip_bytes) > MAX_PACKAGE_ZIP_BYTES:
        raise HTTPException(
            status_code=413 if len(zip_bytes) > MAX_PACKAGE_ZIP_BYTES else 400,
            detail=f"资源包为空或超过 {MAX_PACKAGE_ZIP_BYTES // (1024 * 1024)} MB 上限",
        )
    try:
        zf = zipfile.ZipFile(io.BytesIO(zip_bytes))
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=400, detail="上传的文件不是有效的 .zip 压缩包") from exc

    raw_items: List[Tuple[Tuple[str, ...], bytes]] = []
    total_size = 0
    with zf:
        for info in zf.infolist():
            extracted = _extract_one_zip_member(zf, info, len(raw_items), total_size)
            if extracted is None:
                continue
            parts, data, total_size = extracted
            raw_items.append((parts, data))

    prefix = _detect_single_root_prefix([p for p, _ in raw_items])
    if prefix:
        raw_items = [(p[1:], data) for p, data in raw_items]
    return raw_items


def extract_zip_package(code: str, next_version: int, zip_bytes: bytes) -> ExtractedPackageResult:
    entries = _read_zip_entries(zip_bytes)
    if not entries:
        raise HTTPException(status_code=400, detail="资源包中未找到有效文件")

    rel_paths = [str(PurePosixPath(*parts)) for parts, _ in entries]
    html_files = sorted(p for p in rel_paths if Path(p).suffix.lower() in (".html", ".htm"))
    student_entry, teacher_entry = _pick_entries(html_files)

    lesson_dir = get_lesson_dir(code)
    lesson_dir.mkdir(parents=True, exist_ok=True)
    target_dir = lesson_dir / f"v{next_version}"
    orig_dir = lesson_dir / f"v{next_version}.orig"
    for d in (target_dir, orig_dir):
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True, exist_ok=True)

    target_root = target_dir.resolve()
    for parts, data in entries:
        dest = (target_root / Path(*parts)).resolve()
        if not dest.is_relative_to(target_root):
            shutil.rmtree(target_dir, ignore_errors=True)
            raise HTTPException(status_code=400, detail="资源包路径校验失败")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)

    shutil.rmtree(orig_dir, ignore_errors=True)
    shutil.copytree(target_root, orig_dir)
    return ExtractedPackageResult(
        files=sorted(rel_paths),
        html_files=html_files,
        student_entry=student_entry,
        teacher_entry=teacher_entry,
    )


def normalize_entry_path(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    cleaned = raw.strip().replace("\\", "/").lstrip("/")
    if not cleaned:
        return None
    parts = _parse_member_parts(cleaned)
    if not parts:
        return None
    return str(PurePosixPath(*parts))


def resolve_hosted_file(code: str, version: int, rel_path: str) -> Tuple[Path, str]:
    clean = normalize_entry_path(rel_path)
    if not clean:
        raise HTTPException(status_code=404, detail="文件不存在")
    root = get_version_dir(code, version).resolve()
    if not root.is_dir():
        raise HTTPException(status_code=404, detail="课件资源目录不存在")
    candidate = (root / clean).resolve()
    if not candidate.is_relative_to(root) or not candidate.is_file():
        raise HTTPException(status_code=404, detail="课件文件不存在")
    explicit = _EXPLICIT_MIME_TYPES.get(candidate.suffix.lower())
    if explicit:
        return candidate, explicit
    mime, _ = mimetypes.guess_type(str(candidate))
    return candidate, mime or "application/octet-stream"


def list_package_files(code: str, version: int) -> List[Dict[str, object]]:
    root = get_version_dir(code, version).resolve()
    if not root.is_dir():
        return []
    out: List[Dict[str, object]] = []
    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(root).as_posix()
        ext = path.suffix.lower()
        size = path.stat().st_size
        out.append({
            "path": rel,
            "size": size,
            "is_html": ext in (".html", ".htm"),
            "editable": ext in TEXT_FILE_EXTENSIONS and size <= MAX_EDITABLE_TEXT_BYTES,
        })
    return out


def read_package_text_file(code: str, version: int, rel_path: str) -> str:
    file_path, _ = resolve_hosted_file(code, version, rel_path)
    if file_path.suffix.lower() not in TEXT_FILE_EXTENSIONS:
        raise HTTPException(status_code=400, detail="仅支持读取文本/网页源码文件")
    if file_path.stat().st_size > MAX_EDITABLE_TEXT_BYTES:
        raise HTTPException(status_code=400, detail="文件过大，超过在线编辑上限")
    return file_path.read_text(encoding="utf-8", errors="replace")


def backup_state_flags(code: str, version: int) -> Dict[str, bool]:
    lesson_dir = get_lesson_dir(code)
    return {
        "has_prev": (lesson_dir / f"v{version}.prev").is_dir(),
        "has_orig": (lesson_dir / f"v{version}.orig").is_dir(),
    }


def _stage_one_patch(
    code: str,
    version: int,
    idx: int,
    item: Dict[str, str],
    staged: Dict[Path, str],
) -> None:
    rel = item.get("file") or ""
    find_text = item.get("find") or ""
    replace_text = item.get("replace") or ""
    if not rel or not find_text:
        raise HTTPException(status_code=400, detail=f"第 {idx} 条补丁缺少 file 或 find")
    target, _ = resolve_hosted_file(code, version, rel)
    current = staged.get(target)
    if current is None:
        current = read_package_text_file(code, version, rel)
    if find_text not in current:
        raise HTTPException(status_code=400, detail=f"第 {idx} 条补丁在 {rel} 中未找到匹配原文，未修改任何文件")
    staged[target] = current.replace(find_text, replace_text, 1)


def apply_text_patches(code: str, version: int, patches: List[Dict[str, str]]) -> List[str]:
    if not patches:
        raise HTTPException(status_code=400, detail="没有可应用的修改补丁")
    root = get_version_dir(code, version).resolve()
    if not root.is_dir():
        raise HTTPException(status_code=404, detail="课件目录不存在")

    staged: Dict[Path, str] = {}
    for idx, item in enumerate(patches, start=1):
        _stage_one_patch(code, version, idx, item, staged)

    prev_dir = get_lesson_dir(code) / f"v{version}.prev"
    if prev_dir.exists():
        shutil.rmtree(prev_dir)
    shutil.copytree(root, prev_dir)

    updated: List[str] = []
    for path, content in staged.items():
        path.write_text(content, encoding="utf-8")
        updated.append(path.relative_to(root).as_posix())
    return sorted(updated)


def write_package_text_file(code: str, version: int, rel_path: str, content: str) -> bool:
    file_path, _ = resolve_hosted_file(code, version, rel_path)
    if file_path.suffix.lower() not in TEXT_FILE_EXTENSIONS:
        raise HTTPException(status_code=400, detail="仅支持保存文本/网页源码文件")
    encoded = content.encode("utf-8")
    if len(encoded) > MAX_EDITABLE_TEXT_BYTES:
        raise HTTPException(status_code=400, detail="文件内容过大，超过在线保存上限")
    if file_path.read_text(encoding="utf-8", errors="replace") == content:
        return False
    root = get_version_dir(code, version).resolve()
    prev_dir = get_lesson_dir(code) / f"v{version}.prev"
    if prev_dir.exists():
        shutil.rmtree(prev_dir)
    shutil.copytree(root, prev_dir)
    file_path.write_bytes(encoded)
    return True


def restore_package_backup(code: str, version: int, target: str) -> None:
    if target not in ("prev", "orig"):
        raise HTTPException(status_code=400, detail="还原目标仅支持 prev 或 orig")
    lesson_dir = get_lesson_dir(code)
    src_dir = lesson_dir / f"v{version}.{target}"
    dst_dir = lesson_dir / f"v{version}"
    if not src_dir.is_dir():
        raise HTTPException(status_code=404, detail="对应的备份版本不存在")
    if dst_dir.exists():
        shutil.rmtree(dst_dir)
    shutil.copytree(src_dir, dst_dir)


def cleanup_lesson_files(code: str) -> None:
    try:
        lesson_dir = get_lesson_dir(code)
    except HTTPException:
        return
    if lesson_dir.exists():
        shutil.rmtree(lesson_dir, ignore_errors=True)
