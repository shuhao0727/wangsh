"""GitHub 同步无状态辅助函数：仓库地址解析、路径规范化、标题/分类与图片引用提取。"""

import mimetypes
import posixpath
import re
from typing import Dict, List, Optional, Tuple
from urllib.parse import urlparse

from app.models.informatics.github_sync_setting import InformaticsGithubSyncSetting
from app.utils.agent_secrets import last4, try_decrypt_api_key
from app.utils.typst_asset_validation import normalize_asset_path


def parse_repo_from_url(repo_url: str) -> Tuple[str, str]:
    s = (repo_url or "").strip()
    if s.startswith("git@github.com:"):
        raw = s.split("git@github.com:", 1)[1]
    else:
        p = urlparse(s)
        raw = p.path.lstrip("/")
    raw = raw[:-4] if raw.endswith(".git") else raw
    parts = [x for x in raw.split("/") if x]
    if len(parts) < 2:
        raise ValueError("GitHub 仓库地址无效")
    return parts[0], parts[1]


def auth_headers(token: str) -> Dict[str, str]:
    return {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "wangsh-github-sync",
    }


def masked_token(encrypted: Optional[str]) -> str:
    if not encrypted:
        return ""
    try:
        plain = try_decrypt_api_key(encrypted)
        return f"********{last4(plain)}" if plain else "********(密钥未配置)"
    except Exception:
        return "********"


def title_from_typst(content: str, fallback_path: str) -> str:
    base = posixpath.basename((fallback_path or "").strip())
    stem = base.rsplit(".", 1)[0] if "." in base else base
    if stem:
        return stem[:200]
    first_h1 = ""
    for line in (content or "").splitlines():
        m1 = re.match(r"^\s*=\s+(.+?)\s*$", line)
        if m1:
            first_h1 = m1.group(1).strip()
            break
    return first_h1[:200] if first_h1 else "untitled"


def category_from_path(path: str) -> str:
    norm = (path or "").strip()
    if not norm.startswith("chapters/"):
        return ""
    parts = norm.split("/")
    if len(parts) >= 2:
        return parts[1]
    return ""


def guess_mime(path: str) -> str:
    mime, _ = mimetypes.guess_type(path)
    return mime or "application/octet-stream"


def extract_image_refs(content: str, source_path: str) -> List[str]:
    refs = re.findall(r'image\(\s*["\']([^"\']+)["\']', content or "")
    base = posixpath.dirname(source_path or "main.typ") or "."
    out: List[str] = []
    for ref in refs:
        if "://" in ref:
            continue
        joined = posixpath.normpath(posixpath.join(base, ref))
        if joined.startswith("../"):
            continue
        if not joined.startswith("image/"):
            continue
        try:
            out.append(normalize_asset_path(joined))
        except Exception:
            continue
    return sorted(set(out))


def normalize_imported_typst_content(content: str, source_path: str) -> str:
    s = content or ""
    s = re.sub(r'(#import\s+)(["\'])(?:\./|(?:\.\./)+)?style/my_style\.typ(["\'])', r'\1\2style/my_style.typ\3', s)
    base = posixpath.dirname(source_path or "main.typ") or "."

    def _replace_image_ref(m: re.Match) -> str:
        q = m.group(1)
        ref = m.group(2)
        joined = posixpath.normpath(posixpath.join(base, ref))
        while joined.startswith("../"):
            joined = joined[3:]
        if joined.startswith("image/"):
            return f'image({q}{joined}{q}'
        return m.group(0)

    s = re.sub(r'image\(\s*(["\'])([^"\']+)\1', _replace_image_ref, s)
    return s


def build_note_files(content: str, repo_style_text: Optional[str] = None) -> dict:
    files = {"main.typ": content}
    if repo_style_text and repo_style_text.strip():
        files["style/my_style.typ"] = repo_style_text
    return files


def sync_target(setting: InformaticsGithubSyncSetting) -> Tuple[str, str, str]:
    return setting.repo_owner, setting.repo_name, setting.branch or "main"
