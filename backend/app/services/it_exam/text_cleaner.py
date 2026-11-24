"""信息技术会考题干与文本排版清洗器（去本地考场目录路径、修补断行与 OCR 笔误）"""

from __future__ import annotations

import re
from typing import Optional

_LEADING_PAPER_TAG_RE = re.compile(r'^\s*【第\s*\d+\s*题】\s*')
_LEADING_QNUM_RE = re.compile(r'^\s*\d{1,2}[.．、]\s*')
_SECOND_LINE_LIST_RE = re.compile(r'\n\s*2[.．、]\s*')

# 匹配“请打开"C:\Stu0p\..."文件夹中的(数据库/表格)?文件"xxx.xlsx"”及“打开"115"文件夹中的文件"C1-14.py"”
_FOLDER_FILE_RE = re.compile(
    r'(?:请(?:根据要求[，,]?)?)?打开\s*[“"「][^”"」\n]{1,90}[”"」]\s*文件[夹夫]中(?:的)?(?:数据库|电子表格|表格|数据)?\s*(?:文件)?\s*[“"「]([^”"」\n]{1,100})[”"」](?:文件)?',
    re.IGNORECASE,
)

# 匹配末尾被截断的未闭合目录引用，如：打开“123”文件夹中的文件“珠
_TRUNCATED_FOLDER_TAIL_RE = re.compile(
    r'(?:请(?:根据要求[，,]?)?)?打开\s*[“"「][^”"」\n]{1,90}[”"」]\s*文件[夹夫]中(?:的)?(?:数据库|电子表格|表格|数据)?\s*(?:文件)?\s*[“"「]?[^”"」\n]{0,40}$',
    re.IGNORECASE,
)

# 仅匹配真正带盘符或编号目录前缀的文件路径，如 “263\电影.xlsx”，绝不误伤 “日期/时间”
_SUBSTEP_FOLDER_RE = re.compile(
    r'([“"「])(?:[A-Za-z]:\\|\d+[\\/])(?:[^”"」\n\\/]{0,40}[\\/])*([^”"」\n\\/]+?\.[A-Za-z0-9]{2,5})([”"」])'
)

# Python 传统机考保存套话（保留前置句号）
_PY_BOILERPLATE_RE = re.compile(
    r'[，,；;\s]*(?:请)?(?:在|按)?(?:序号|标号)处填写正确的?代码(?:[，,]且?不改变原程序的?结构)?(?:[，,]并把序号删除)?(?:[，,]调试完成后保存文件)?[。.]?',
)
_PY_SAVE_TAIL_RE = re.compile(
    r'[，,；;\s]*(?:且不改变原程序的结构[，,]?)?(?:并把序号删除[，,]?)?(?:调试完成后保存文件|完成后保存文件|调试并保存文件|保存并关闭文件)[。.]?',
)

# Office 传统机考关闭软件尾句
_OFFICE_CLOSE_RE = re.compile(
    r'保存(?:数据库|电子表格|表格)?文件并关闭\s*(?:WPS|Excel|Access|相应软件|软件)[。.;；]?',
    re.IGNORECASE,
)

# 明确的新段落起始信号（不要把这些行与前一行合并）
_NEW_PARA_PREFIX_RE = re.compile(
    r'^(?:[(（]\d+[)）]|\d+[.．、]|[①②③④⑤⑥⑦⑧⑨⑩]|例如|示例|样例|输入|输出|注[：:]|提示[：:]|要求[：:]|任务[：:]|说明[：:]|效果|<img|<div|<table|-\s|###)',
)

# 明显是代码行（选择题/综合题中内嵌 Python/SQL/HTML 代码）
_CODE_LINE_RE = re.compile(
    r'^(?:def |for |while |if |elif |else:|print\s*\(|import |from |return |class |SELECT |INSERT |UPDATE |DELETE |[a-zA-Z_][a-zA-Z0-9_]*\s*=|\s{2,})',
)


def _fix_ocr_typos(text: str) -> str:
    """修正常见的 OCR 扩展名与乘号笔误"""
    out = text.replace("，xlsx", ".xlsx").replace("，xls", ".xls").replace("，accdb", ".accdb")
    out = re.sub(r"\.x1sx\b", ".xlsx", out, flags=re.IGNORECASE)
    out = re.sub(r"(?<=\d)[Xx](?=[nN\d(（.…])", "×", out)
    out = re.sub(r"(?<=[)）])[Xx](?=\d|%|[nN])", "×", out)
    out = re.sub(r"(?<=\s)[Xx](?=\s*\()", "×", out)
    return out


_HTML_BREAK_MARKERS = ("<img", "<div", "__IT_EXAM_HTML_TAG_")
_SENTENCE_ENDINGS = ("。", "！", "？", "：", ":", "；", ";")
_FORMULA_FOLLOW_PREFIXES = ("男性", "女性", "其中")


def _has_html_marker(text: str) -> bool:
    return any(marker in text for marker in _HTML_BREAK_MARKERS)


def _is_formula_pair(prev: str, curr: str) -> bool:
    return "=" in prev and len(prev) <= 45 and ("=" in curr or curr.startswith(_FORMULA_FOLLOW_PREFIXES))


def _should_keep_break(prev: str, curr: str, is_code_heavy: bool) -> bool:
    if _NEW_PARA_PREFIX_RE.match(curr) or prev.endswith(_SENTENCE_ENDINGS):
        return True
    if _has_html_marker(prev) or _has_html_marker(curr):
        return True
    if is_code_heavy and (_CODE_LINE_RE.match(prev) or _CODE_LINE_RE.match(curr)):
        return True
    return _is_formula_pair(prev, curr)


def _join_broken_wraps(text: str, question_type: str) -> str:
    """合并因 PDF/DOCX 折行造成的中文句中断行（保留代码段、图片与显式列表换行）"""
    lines = [ln.rstrip() for ln in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    if len(lines) <= 1:
        return text.strip()

    is_code_heavy = question_type in ("single", "composite")
    merged: list[str] = []
    for raw_line in lines:
        line = raw_line.strip()
        if not line:
            if merged and merged[-1] != "":
                merged.append("")
            continue
        if not merged or merged[-1] == "":
            merged.append(line)
            continue
        prev = merged[-1]
        if _should_keep_break(prev, line, is_code_heavy):
            merged.append(line)
        else:
            merged[-1] = prev + line
    return "\n".join(merged).strip()


def _strip_leading_question_number(text: str, question_type: str) -> str:
    cleaned = _LEADING_PAPER_TAG_RE.sub("", text).strip()
    if question_type in ("op_python", "op_excel", "op_access"):
        if _LEADING_QNUM_RE.match(cleaned) and not _SECOND_LINE_LIST_RE.search(cleaned):
            cleaned = _LEADING_QNUM_RE.sub("", cleaned, count=1).strip()
    return cleaned


def _clean_python_folder_clauses(text: str, asset_filename: Optional[str]) -> str:
    """清理 Python 编程题中的考场本地目录与保存文件套话"""
    out = _FOLDER_FILE_RE.sub("", text)
    out = _TRUNCATED_FOLDER_TAIL_RE.sub("", out)
    out = _PY_BOILERPLATE_RE.sub("", out)
    out = _PY_SAVE_TAIL_RE.sub("", out)
    out = re.sub(r"^[，,。；;：:\s]+", "", out)
    out = re.sub(r"([。！？])[，,。；;]+", r"\1", out)
    out = re.sub(r"\n[，,。；;]+", "\n", out)
    out = out.strip()
    if not out:
        label = (asset_filename or "Python 程序").strip()
        return f"阅读下方程序「{label}」，根据代码注释与运行逻辑，在序号空位处补全正确代码。"
    return out


def _clean_office_folder_clauses(text: str, asset_filename: Optional[str]) -> str:
    """将 Office 操作题中的本地盘符/编号文件夹路径改写为在线下载素材指引，并规范编号子步骤分行"""
    def _replace_office_open(match: re.Match[str]) -> str:
        raw_name = _fix_ocr_typos(match.group(1).strip())
        display_name = (asset_filename or raw_name).strip()
        if display_name.endswith(".zip") and raw_name and not raw_name.endswith(".zip"):
            display_name = raw_name
        return f"请下载并打开素材文件“{display_name}”"

    out = _FOLDER_FILE_RE.sub(_replace_office_open, text)
    out = _SUBSTEP_FOLDER_RE.sub(r"\1\2\3", out)
    out = _OFFICE_CLOSE_RE.sub("保存文件并在下方上传提交。", out)
    out = re.sub(r"(?<!\n)\s*(?=[(（][1-9][)）])", "\n", out)
    # 若存在 (2) 步骤但缺少 (1) 标号，自动补全 (2) 紧前任务行的 (1)
    if re.search(r"^[(（]2[)）]", out, flags=re.MULTILINE) and not re.search(r"^[(（]1[)）]", out, flags=re.MULTILINE):
        lines = out.split("\n")
        for idx, ln in enumerate(lines):
            if re.match(r"^[(（]2[)）]", ln.strip()) and idx >= 2:
                prev_idx = idx - 1
                while prev_idx > 0 and not lines[prev_idx].strip():
                    prev_idx -= 1
                if prev_idx > 0 and not re.match(r"^[(（]\d+[)）]", lines[prev_idx].strip()):
                    lines[prev_idx] = "(1)" + lines[prev_idx].lstrip()
                break
        out = "\n".join(lines)
    out = re.sub(r"^[，,。；;\s]+", "", out)
    out = re.sub(r"\n{3,}", "\n\n", out)
    return out.strip()


_HTML_TAG_RE = re.compile(r"<(?:img|div|table|tr|td|th|br|p|span)\b[^>]*>", re.IGNORECASE)


def clean_question_stem(
    stem_md: str,
    question_type: str = "single",
    asset_filename: Optional[str] = None,
) -> str:
    """统一清洗题干文本：修复 OCR 笔误、合并断行、去除原卷题号和无意义本地考场文件夹路径（保护 HTML/Base64 图片标签）"""
    if not stem_md or not isinstance(stem_md, str):
        return stem_md or ""

    # 先保护内联 HTML 标签（特别是 <img src='data:image/...;base64,...'>），避免乘号/断行正则污染 Base64 字节
    stashed_tags: list[str] = []

    def _stash_tag(match: re.Match[str]) -> str:
        idx = len(stashed_tags)
        stashed_tags.append(match.group(0))
        return f"__IT_EXAM_HTML_TAG_{idx}__"

    text = _HTML_TAG_RE.sub(_stash_tag, stem_md)
    text = _fix_ocr_typos(text)
    text = _join_broken_wraps(text, question_type)
    text = _strip_leading_question_number(text, question_type)

    if question_type == "op_python":
        text = _clean_python_folder_clauses(text, asset_filename)
    elif question_type in ("op_excel", "op_access"):
        text = _clean_office_folder_clauses(text, asset_filename)
    else:
        text = _SUBSTEP_FOLDER_RE.sub(r"\1\2\3", text)

    text = re.sub(r"[ \t]{2,}", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)

    for idx, tag_html in enumerate(stashed_tags):
        text = text.replace(f"__IT_EXAM_HTML_TAG_{idx}__", tag_html)

    return text.strip()
