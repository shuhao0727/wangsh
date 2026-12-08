"""Static XLSX ZIP archive validation run before openpyxl touches untrusted bytes."""

from __future__ import annotations

from io import BytesIO
from pathlib import PurePosixPath
import stat
from typing import Sequence
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile

from app.services.xbk.workbook_types import (
    MAX_XLSX_ARCHIVE_ENTRIES,
    MAX_XLSX_COMPRESSION_RATIO,
    MAX_XLSX_MEMBER_UNCOMPRESSED_BYTES,
    MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES,
    MAX_XLSX_WORKSHEETS,
)

_ALLOWED_XLSX_COMPRESSION = frozenset((ZIP_STORED, ZIP_DEFLATED))


class WorkbookArchiveError(ValueError):
    """Structured rejection raised before untrusted XLSX reaches openpyxl."""

    def __init__(self, code: str, message: str, *, status_code: int) -> None:
        self.code = code
        self.message = message
        self.status_code = status_code
        super().__init__(message)

    def to_dict(self) -> dict:
        return {"code": self.code, "message": self.message, "issues": []}


def _archive_invalid(message: str) -> WorkbookArchiveError:
    return WorkbookArchiveError("XBK_WORKBOOK_ARCHIVE_INVALID", message, status_code=422)


def _archive_too_large(message: str) -> WorkbookArchiveError:
    return WorkbookArchiveError("XBK_WORKBOOK_ARCHIVE_TOO_LARGE", message, status_code=413)


def _read_xlsx_archive_members(content: bytes) -> list:
    try:
        with ZipFile(BytesIO(content)) as archive:
            return archive.infolist()
    except (BadZipFile, OSError, ValueError) as exc:
        raise _archive_invalid("文件不是有效的 XLSX ZIP 容器") from exc


def _archive_member_path_is_unsafe(name: str, path: PurePosixPath) -> bool:
    if not name or "\x00" in name or "\\" in name:
        return True
    if path.is_absolute() or ".." in path.parts:
        return True
    return bool(path.parts and ":" in path.parts[0])


def _validate_archive_member_identity(member, seen_names: set[str]) -> str:
    path = PurePosixPath(member.filename)
    unix_mode = member.external_attr >> 16 & 61440
    if _archive_member_path_is_unsafe(member.filename, path) or unix_mode == stat.S_IFLNK:
        raise _archive_invalid("工作簿 ZIP 包含不安全的成员路径或符号链接")
    normalized_name = path.as_posix()
    if normalized_name in seen_names:
        raise _archive_invalid("工作簿 ZIP 包含重复成员")
    seen_names.add(normalized_name)
    return normalized_name


def _validate_archive_member_format(member) -> None:
    if member.flag_bits & 1:
        raise _archive_invalid("工作簿 ZIP 不能包含加密成员")
    if not member.is_dir() and member.compress_type not in _ALLOWED_XLSX_COMPRESSION:
        raise _archive_invalid("工作簿 ZIP 使用了不支持的压缩方式")
    if member.file_size < 0 or member.compress_size < 0:
        raise _archive_invalid("工作簿 ZIP 成员大小信息无效")


def _validate_archive_member_budget(
    member, *, max_member_bytes: int, max_ratio: int,
) -> None:
    if member.file_size > max_member_bytes:
        raise _archive_too_large(
            f"工作簿 ZIP 单个条目解压后不能超过 {max_member_bytes // (1024 * 1024)} MiB"
        )
    if member.file_size and member.compress_size == 0:
        raise _archive_too_large("工作簿 ZIP 成员压缩比异常")
    if member.compress_size and member.file_size / member.compress_size > max_ratio:
        raise _archive_too_large(f"工作簿 ZIP 单个条目压缩比不能超过 {max_ratio}:1")


def _is_worksheet_member(normalized_name: str, member) -> bool:
    return (
        normalized_name.startswith("xl/worksheets/")
        and normalized_name.endswith(".xml")
        and (not member.is_dir())
    )


def _archive_totals(
    members: Sequence[object],
    *,
    max_member_bytes: int,
    max_total_bytes: int,
    max_ratio: int,
) -> tuple[int, int, int]:
    total_compressed = 0
    total_uncompressed = 0
    worksheet_count = 0
    seen_names: set[str] = set()
    for member in members:
        normalized_name = _validate_archive_member_identity(member, seen_names)
        _validate_archive_member_format(member)
        _validate_archive_member_budget(
            member, max_member_bytes=max_member_bytes, max_ratio=max_ratio
        )
        total_compressed += member.compress_size
        total_uncompressed += member.file_size
        if total_uncompressed > max_total_bytes:
            raise _archive_too_large(
                f"工作簿 ZIP 解压后总大小不能超过 {max_total_bytes // (1024 * 1024)} MiB"
            )
        worksheet_count += int(_is_worksheet_member(normalized_name, member))
    return (total_compressed, total_uncompressed, worksheet_count)


def _validate_archive_totals(
    total_compressed: int,
    total_uncompressed: int,
    worksheet_count: int,
    *,
    max_worksheets: int,
    max_ratio: int,
) -> None:
    excessive_ratio = total_compressed == 0 or total_uncompressed / total_compressed > max_ratio
    if total_uncompressed and excessive_ratio:
        raise _archive_too_large(f"工作簿 ZIP 总压缩比不能超过 {max_ratio}:1")
    if worksheet_count > max_worksheets:
        raise _archive_too_large(f"工作簿工作表不能超过 {max_worksheets} 个")


def validate_xlsx_archive_budget(
    content: bytes,
    *,
    max_entries: int = MAX_XLSX_ARCHIVE_ENTRIES,
    max_member_bytes: int = MAX_XLSX_MEMBER_UNCOMPRESSED_BYTES,
    max_total_bytes: int = MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES,
    max_worksheets: int = MAX_XLSX_WORKSHEETS,
    max_ratio: int = MAX_XLSX_COMPRESSION_RATIO,
) -> None:
    """Statically bound an XLSX ZIP before openpyxl decompresses any member."""
    members = _read_xlsx_archive_members(content)
    if len(members) > max_entries:
        raise _archive_too_large(f"工作簿 ZIP 条目不能超过 {max_entries} 个")
    compressed, uncompressed, worksheets = _archive_totals(
        members,
        max_member_bytes=max_member_bytes,
        max_total_bytes=max_total_bytes,
        max_ratio=max_ratio,
    )
    _validate_archive_totals(
        compressed,
        uncompressed,
        worksheets,
        max_worksheets=max_worksheets,
        max_ratio=max_ratio,
    )
