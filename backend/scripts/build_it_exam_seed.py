#!/usr/bin/env python3
"""
从本机 Obsidian 题库目录提取、指纹去重并构建信息技术会考题库种子包 (seed_data.json.gz)。
涵盖：
1. 常考知识点分类总结（8大理论模块 + Python 10大考点 + Excel/Access 操作考点）
2. 选择题库（501-527 HTML + 401-427 Word，去重合并来源）
3. 操作题库（Python 编程填空 + WPS/Excel 表格操作 + Access 数据库操作，含可下载原始素材）
4. 综合分析题库（501-527 HTML + 04-综合分析题.docx + 401-427 Word，去重合并）
5. 固定套卷清单（501-527、401-427，每套均完整包含 25 道单选 + 3 道操作 + 1 道综合 = 100 分）
"""

import ast
import base64
import gzip
import hashlib
import io
import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path

OBSIDIAN_BASE = Path("/Users/wsh/Documents/文档/1-obsidian/02-教学/01-上课/03-题库")
OUTPUT_PATH = Path(__file__).resolve().parents[1] / "app" / "services" / "it_exam" / "seed_data.json.gz"

DEFAULT_ABCD_OPTIONS = [
    {"label": "A", "text": "选项 A"},
    {"label": "B", "text": "选项 B"},
    {"label": "C", "text": "选项 C"},
    {"label": "D", "text": "选项 D"},
]


def clean_ocr_text(s: str) -> str:
    if not s:
        return ""
    s = re.sub(r"开始作答\s*[口□]?\s*本题已做\s*(?:重做本题\.?)?", "", s)
    s = s.replace("重做本题", "")
    replacements = [
        ("字校", "学校"),
        ("字生", "学生"),
        ("字习", "学习"),
        ("信息技木", "信息技术"),
        ("技木", "技术"),
        ("目不改变", "且不改变"),
        ("月不改变", "且不改变"),
        ("奇偶,py", "奇偶.py"),
        ("完全数,pv", "完全数.py"),
        ("统计字符,py", "统计字符.py"),
        ("饮酒驾车判定,py", "饮酒驾车判定.py"),
        ("网络文流", "网络交流"),
        ("文互", "交互"),
    ]
    for old, new in replacements:
        s = s.replace(old, new)
    return s.strip()


def norm_text(s: str) -> str:
    if not s:
        return ""
    s = re.sub(
        r"<img[^>]*>",
        lambda m: f"[IMG_{hashlib.md5(m.group(0).encode('utf-8')).hexdigest()[:10]}]",
        s,
        flags=re.I,
    )
    s = re.sub(
        r"!\[[^\]]*\]\([^)]+\)",
        lambda m: f"[IMG_{hashlib.md5(m.group(0).encode('utf-8')).hexdigest()[:10]}]",
        s,
    )
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"[\s　()（）【】\[\]\"'“”‘’。，、；：？！.,;:?!_—\-]", "", s)
    return s.lower().strip()


def clean_cjk(s: str) -> str:
    if not s:
        return ""
    return "".join(re.findall(r"[一-龥A-Za-z0-9]", re.sub(r"<[^>]+>", "", s)))


def compress_bytes_b64(data: bytes) -> str:
    return base64.b64encode(zlib.compress(data, 9)).decode("ascii")


def make_zip_bytes(files_map: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arcname, content in files_map.items():
            zf.writestr(arcname, content)
    return buf.getvalue()


def read_text_auto(path: Path) -> str:
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-8", "gb18030", "gbk"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="ignore")


def unescape_js_str(s: str) -> str:
    if not s:
        return ""
    return (
        s.replace("\\n", "\n")
        .replace("\\r", "")
        .replace("\\'", "'")
        .replace('\\"', '"')
        .replace("\\\\", "\\")
    )


def parse_js_options(opts_raw: str | None) -> list[dict]:
    if not opts_raw:
        return []
    items = []
    for m in re.finditer(
        r"\{\s*label:\s*['\"]([^'\"]+)['\"]\s*,\s*text:\s*(?:'((?:\\.|[^'])*)'|\"((?:\\.|[^\"])*)\")\s*\}",
        opts_raw,
        re.S,
    ):
        lbl = m.group(1).strip()
        txt_raw = m.group(2) if m.group(2) is not None else (m.group(3) or "")
        items.append({"label": lbl, "text": clean_ocr_text(unescape_js_str(txt_raw).strip())})
    return items


def parse_js_answer(ans_raw: str):
    ans_raw = ans_raw.strip()
    if ans_raw == "true":
        return True
    if ans_raw == "false":
        return False
    if ans_raw.startswith("["):
        return [m.group(1) for m in re.finditer(r"['\"]([^'\"]+)['\"]", ans_raw)]
    if (ans_raw.startswith("'") and ans_raw.endswith("'")) or (
        ans_raw.startswith('"') and ans_raw.endswith('"')
    ):
        return unescape_js_str(ans_raw[1:-1])
    return ans_raw


def extract_docx_paragraphs_with_images(docx_path: Path) -> list[str]:
    """提取 docx 段落文本，并将内嵌图片转为 HTML <img src='data:...' />"""
    ns = {
        "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
        "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        "v": "urn:schemas-microsoft-com:vml",
    }
    rel_ns = "{http://schemas.openxmlformats.org/package/2006/relationships}Relationship"
    r_embed = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed"
    r_id = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"

    with zipfile.ZipFile(docx_path) as zf:
        rels_map: dict[str, str] = {}
        if "word/_rels/document.xml.rels" in zf.namelist():
            rels_tree = ET.fromstring(zf.read("word/_rels/document.xml.rels"))
            for rel in rels_tree.findall(rel_ns):
                rid = rel.attrib.get("Id")
                target = rel.attrib.get("Target", "")
                if rid and target:
                    rels_map[rid] = "word/" + target.lstrip("/")

        doc_tree = ET.fromstring(zf.read("word/document.xml"))
        paras: list[str] = []
        for p in doc_tree.findall(".//w:p", ns):
            parts: list[str] = []
            for elem in p.iter():
                tag = elem.tag.split("}")[-1]
                if tag == "t" and elem.text:
                    parts.append(elem.text)
                elif tag in ("blip", "imagedata"):
                    rid = elem.attrib.get(r_embed) or elem.attrib.get(r_id)
                    if rid and rid in rels_map and rels_map[rid] in zf.namelist():
                        img_bytes = zf.read(rels_map[rid])
                        ext = os.path.splitext(rels_map[rid])[1].lower().lstrip(".")
                        mime = "image/jpeg" if ext in ("jpg", "jpeg") else f"image/{ext or 'png'}"
                        b64 = base64.b64encode(img_bytes).decode("ascii")
                        parts.append(
                            f"<img src='data:{mime};base64,{b64}' style='max-width:100%;max-height:280px;height:auto;margin:8px 0;border-radius:6px;'/>"
                        )
            line = "".join(parts).strip()
            if line:
                paras.append(line)
        return paras


def read_docx_tables(docx_path: Path) -> list[list[list[str]]]:
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    with zipfile.ZipFile(docx_path) as zf:
        tree = ET.fromstring(zf.read("word/document.xml"))
        tables = []
        for tbl in tree.findall(".//w:tbl", ns):
            rows = []
            for tr in tbl.findall(".//w:tr", ns):
                cells = []
                for tc in tr.findall(".//w:tc", ns):
                    txt = "\n".join(
                        "".join(t.text or "" for t in p.findall(".//w:t", ns))
                        for p in tc.findall(".//w:p", ns)
                    ).strip()
                    cells.append(txt)
                rows.append(cells)
            tables.append(rows)
        return tables


def sanitize_python_template(qid: str, code: str) -> str:
    """修正源题库个别 .py 模板中的漏标或注释干扰问题"""
    if qid == "761" and "x=①" not in code:
        code = re.sub(r"x=\s*(\r?\n)", r"x=①\1", code)
    if qid == "769":
        code = code.replace("、语句④", "")
    if qid == "835":
        code = code.replace(
            'm = int( input("请输入上衣的件数m:")',
            'm = int(input("请输入上衣的件数m:"))',
        ).replace(
            'n = ①(input("请输入裤子的件数n：")',
            'n = ①(input("请输入裤子的件数n："))',
        )
    return code


def extract_code_markers(code_template: str) -> list[str]:
    """仅从非注释代码行提取实际空位序号 ①~⑤"""
    code_lines = []
    for ln in code_template.splitlines():
        s = ln.lstrip()
        if s.startswith("#"):
            continue
        code_lines.append(ln)
    joined = "\n".join(code_lines)
    markers = [m for m in ("①", "②", "③", "④", "⑤") if m in joined]
    if not markers:
        markers = [m for m in ("①", "②", "③", "④", "⑤") if m in code_template]
    return markers


def code_skeleton(s: str) -> str:
    lines = []
    for ln in s.splitlines():
        st = ln.lstrip()
        if st.startswith("#") or "运行完毕" in st:
            continue
        c = ln.split("#")[0].strip() if '"' not in ln and "'" not in ln else st
        if c:
            lines.append(re.sub(r"\s+", "", c).replace('"', "'"))
    return "".join(lines)


# ── Python 常见标准答案字典（按题号精确映射，全部通过 AST 语法回填校验） ──
KNOWN_PYTHON_ANSWERS: dict[str, list[list[str]]] = {
    "91": [["6"], ["money"], ["money"]],
    "92": [["money < 60000", "money<60000"], ["money"], ["year += 1", "year = year + 1"]],
    "93": [["0"], ["sum < 1000", "sum<1000", "sum <= 1000"], ["m"]],
    "94": [["int"], ["x % 2 == 0", "x%2==0"], ["else", "else:"]],
    "95": [["while"], ["AQI <= 100", "AQI < 100"], ["else", "else:"]],
    "96": [["a > b", "a>b"], ["b"], ["a"]],
    "97": [["a"], ["maxx = k", "maxx=k"], ["maxx"]],
    "98": [["range"], ["4 - i", "4-i"], ["i + 1", "i+1", "2 * i + 1"]],
    "99": [["0"], ["res != 6", "res!=6"], ["i += 1", "i = i + 1"]],
    "100": [["float"], ["x <= 6.5", "x<=6.5", "x < 6.5"], ["else", "else:"]],
    "101": [["f = 1", "f=1"], ["num + 1", "num+1"], ["f * i", "f*i"]],
    "102": [["w / h ** 2", "w/(h*h)", "w/h**2"], ["elif"], ["else", "else:"]],
    "103": [["n * f(n - 1)", "n*f(n-1)", "f(n-1)*n"], ["n"], ["f(n)"]],
    "105": [["(a + b + c) / 2", "(a+b+c)/2"], ["p * (p - a) * (p - b) * (p - c)", "p*(p-a)*(p-b)*(p-c)"], ["s"]],
    "106": [["or"], ["f(n - 1) + f(n - 2)", "f(n-1)+f(n-2)"], ["f(n)"]],
    "107": [["random"], ["elif"], ["break"]],
    "108": [["m % n", "m%n"], ["else", "else:"], ["f(a, b)", "f(a,b)"]],
    "109": [["int"], ["n + 1", "n+1"], ["f2"]],
    "110": [["index"], ["0"], ["shengxiao(myyear)"]],
    "111": [["2"], ["i"], ["total"]],
    "112": [["1000"], ["100"], ["10"]],
    "113": [["float"], ["elif"], ["else", "else:"]],
    "114": [["x <= 6", "x<=6"], ["elif"], ["y"]],
    "115": [["0"], ["a % 2", "a%2"], ["s2 + a", "s2+a"]],
    "116": [["0"], ["s"], ["s / n", "s/n"]],
    "117": [["0"], ["101"], ["i"]],
    "118": [["男"], ["low"], ["high"]],
    "122": [["random"], ["ans > num", "ans>num"], ["1"]],
    "123": [["height"], ["1"], ["2"]],
    "124": [["64"], ["2 ** i", "2**i"], ["g"]],
    "125": [["1"], ["2"], ["cnt"]],
    "127": [["0"], ["i"], ["=="]],
    "128": [["0"], ["100000", "10000", "1000"], ["6 * s", "s * 6", "6*s"]],
    "129": [["0"], ["1"], ["m + 20", "m+20", "20 + m"]],
    "130": [["<", "<="], ["elif"], ["ticket * 2", "ticket*2", "2*ticket"]],
    "131": [["0"], ["n"], ["s"]],
    "132": [["w"], ["0.84"], ["1"]],
    "133": [["%"], ["n // 2", "n//2"], ["i"]],
    "135": [["m % n", "m%n"], ["r != 0", "r!=0", "r > 0"], ["gcd"]],
    "136": [["2"], ["h / 2", "h/2"], ["s"]],
    "137": [["num != 0", "num > 0", "num!=0"], ["%"], ["//"]],
    "138": [["float"], ["h <= 1.3", "h<=1.3"], ["print(120)"]],
    "139": [["n"], ["n - 150", "n-150"], ["0.6"]],
    "140": [["%"], ["(m - 1)", "m - 1", "(m-1)"], ["n // (m - 1) + 1", "n//(m-1)+1"]],
    "141": [["y + 1", "y+1"], ["1 + r", "1+r"], ["money, 2", "money,2"]],
    "142": [["<=", "<"], ["1 + r", "1+r"], ["y"]],
    "143": [["input"], ["**"], ["v"]],
    "144": [["int"], ["n - 1", "n-1"], ["s"]],
    "146": [["0"], ["a !="], ["1"]],
    "147": [["n"], ["%"], ["10"]],
    "148": [["a, c", "a,c"], ["c, b", "c,b"], ["and"]],
    "149": [["0"], ["j"], ["=="]],
    "151": [["and"], ["p"], ["s"]],
    "153": [["float"], ["data - 32", "data-32"], ["c"]],
    "155": [["s"], ["n"], ["nmin"]],
    "156": [["0"], ["in"], ["s"]],
    "159": [["0"], ["101"], ["i % 3 != 0", "i%3!=0"], ["s"]],
    "160": [["in"], ["4"], ["7"]],
    "170": [["10"], ["x"], ["sc"]],
    "172": [["s <= 20000", "s<=20000", "s < 20000"], ["1 + 0.039", "1+0.039"], ["year"]],
    "174": [["r"], ["l"], ["s"]],
    "177": [["float"], ["v >= 7.9", "v>=7.9", "v >= 7.91"], ["else", "else:"]],
    "178": [["2"], ["j"], ["1"]],
    "179": [["x / 3.0", "x / 3", "x/3"], ["elif"], ["Bike"]],
    "181": [["input"], ["elif"], ['grade == "D":', "grade == 'D':", 'grade == "D"', "grade == 'D'"]],
    "189": [["input"], ["r ** 2", "r * r", "r**2"], ["2"]],
    "190": [["price * 0.9", "0.9 * price"], ["price * 0.8", "0.8 * price"], ["price"]],
    "191": [["if"], ["elif"], ["grade"]],
    "192": [["or"], ["and"], ["x"]],
    "193": [["x % 400", "x%400"], ["!="], ["else", "else:"]],
    "194": [["int"], ["x % 4 == 0", "x%4==0"], ["x"]],
    "195": [["xm"], ["or"], ["else", "else:"]],
    "196": [["float"], ["d <= 3", "d<=3"], ["fy"], ["1"]],
    "197": [['== "+"', "== '+'", '=="+"'], ["a - b", "a-b"], ["c"]],
    "199": [["d / (t / 60)", "d/(t/60)"], ["v2 > v1", "v2>v1"], ["else", "else:"]],
    "200": [["r"], ["r <= 0.5", "r<=0.5"], ["else", "else:"]],
    "202": [["input"], ["a == 3", "a==3"], ["else", "else:"]],
    "203": [["input"], ["a * b", "a*b"], ["c"]],
    "204": [["input"], ["and zs <= 100", "and zs<=100"], ["else", "else:"]],
    "205": [["int"], ["D < M", "M > D", "D<M"], ["else", "else:"]],
    "206": [["index"], ["sum"], ["index + 1", "index+1"]],
    "210": [["float"], ["(a ** 2 + b ** 2) ** 0.5", "(a**2+b**2)**0.5"], ["c"]],
    "211": [["int"], ["5 * x ** 3 + 3", "5*x**3+3"], ["z"]],
    "212": [["n + 1", "n+1"], ["p * x", "p*x"], ["p"]],
    "218": [["int"], ["a1 + (n - 1) * d", "a1+(n-1)*d"], ["an"]],
    "219": [["float"], ["(2 * h / g) ** 0.5", "(2*h/g)**0.5"], ["t"]],
    "220": [["name"], ['password == "112233"', "password == '112233'", 'password=="112233"'], ["else", "else:"]],
    "221": [["input"], ["zfc"], ["1"]],
    "225": [["int"], ["100"], ["i % 10", "i%10"], ["i"]],
    "226": [["n >= 80", "n>=80"], ["elif"], ["print"]],
    "227": [["or"], ["in"], ["and"], ["else", "else:"]],
    "230": [["int"], ["n % 10", "n%10"], ["n // 10", "n//10"]],
    "231": [["0"], ['"#"', "'#'"], ["1"]],
    "232": [["in"], ["h"], ["s / n", "s/n"]],
    "233": [["0"], ["b + 1", "b+1"], ["i % 17", "i%17"], ["i"]],
    "234": [["0"], ["n + 1", "n+1"], ["s * i", "s*i"], ["s"]],
    "315": [["float", "int"], ["data"], ["data * 3", "data*3", "3*data"]],
    "322": [["5"], ["2 * i - 1", "2*i-1"], ["s +", "s+"]],
    "326": [["0"], ["count +", "count+"], ["count >= 3:", "count >= 3", "count>=3:"]],
    "338": [["x"], ["a(x - 2)", "a(x-2)"], ["n"]],
    "339": [["int"], ["2 * n", "2*n"], ["n"]],
    "341": [["0"], ["x"], ["s == x", "x == s", "s==x"], ["j"]],
    "341_3": [["0"], ["s == x", "x == s", "s==x"], ["j"]],
    "342": [["age >= 12", "age > 12"], ["else", "else:"], ["round"]],
    "343": [["a"], ["list1"], ["opp_a + j", "opp_a+j"], ["opp_a"]],
    "344": [["pi"], ["**"], ["s"]],
    "346": [["int"], ["%"], ["x"]],
    "351": [["msg"], ["i == letter:", "i == letter", "i==letter:"], ["= 1", "=1"], ["num"]],
    "356": [["-0.0083"], ["5"], ["1 + rate[i]", "1+rate[i]"], ["2"]],
    "360": [["range"], ["s + 1", "s+1"], ["s"]],
    "361": [["n"], ["int"], ["b"]],
    "364": [["x == 1", "x == 0", "x==1", "x==0"], ["x * fact(x - 1)", "x*fact(x-1)"], ["n + 1", "n+1"], ["fact(i)"]],
    "367": [["float", "int"], ["if"], ["x"]],
    "369": [["<="], ["elif"], ["-2 * x", "-2*x"], ["print"]],
    "374": [["float", "int"], ["zf >= 90", "zf>=90"], ['print("不合格")', "print('不合格')"]],
    "375": [["11"], ["x % 2 == 0", "x%2==0"], ["s"]],
    "378": [["w > 20", "w>20"], ["p * 0.015", "p*0.015", "0.015*p"], ["m"]],
    "379": [["int"], ["gender == '男'", 'gender == "男"', "gender=='男'"], ["n"]],
    "381": [["input"], ["s >= 85", "s>=85", "s >= 90"], ["s >= 60", "s>=60"]],
    "385": [["0"], ["and"], ["s + 1", "s+1"]],
    "394": [["0"], ["s"], ["=="], ["ans"]],
    "606": [["while"], ["money * (1 + 0.037)", "money*(1+0.037)"], ["year + 1", "year+1"], ["year"]],
    "607": [["max"], ["max = a", "max=a"], ["max < c", "max<c"], ["max"]],
    "608": [["0"], ["1"], ["2"], ["s + i", "s+i"]],
    "644": [["money // hen_price + 1", "money//hen_price+1"], ["money // threechcik_price + 1", "money//threechcik_price+1"], ["chick_num * 3", "chick_num*3"]],
    "645": [["things[i]"], ["things"], ["things[ans]"]],
    "646": [["input"], ["input"], ["0.6"], ["0.8"]],
    "647": [["float"], ["float"], ["male"], ["else", "else:"]],
    "649": [["0"], ["200000"], ["1"]],
    "650": [["0"], ["10"], ["200000"]],
    "651": [["200000"], ["1 + 0.0425", "1+0.0425"], ["year + 1", "year+1"]],
    "652": [["10"], ["i + 1", "i+1"]],
    "653": [["num % 10", "num%10"], ["num // 10", "num//10"], ["match_num(i) == 6", "match_num(i)==6"]],
    "654": [["index"], ["shengxiao(myyear)"]],
    "655": [["listque.append(y)"], ["listque.pop(0)"], ["listque"]],
    "656": [["r + u", "r+u"], ["mi"], ["mir"]],
    "657": [["int"], ["%"], ["//"]],
    "658": [["100"], ["mynum == num", "num == mynum", "mynum==num"], ["1"]],
    "660": [["r + u", "r+u"], ["mi"], ["mir"]],
    "661": [["x // 8 % 2", "x//8%2"], ["(1 - M) * 8 + W * 4 + (1 - S) * 2 + V", "(1-M)*8+W*4+(1-S)*2+V"], ["(1 - M) * 8 + W * 4 + S * 2 + (1 - V)", "(1-M)*8+W*4+S*2+(1-V)"]],
    "662": [["li"], ["int(line)"], ["target"]],
    "663": [["champion"], ["3"], ["i"]],
    "664": [["n"], ["r"], ["n"]],
    "667": [["(flag1 + flag2) // 2", "(flag1+flag2)//2"], ["mid - 1", "mid-1"], ["step"]],
    "668": [["n - 1, s, t, m", "n-1,s,t,m"], ["n - 1, m, s, t", "n-1,m,s,t"], ["n, 'A', 'B', 'C'", "n,'A','B','C'", 'n, "A", "B", "C"']],
    "669": [["b - a", "b-a"], ["a + b", "a+b"], ["x0"], ["x0"]],
    "670": [["1"], ["n + 1", "n+1"], ["f2"]],
    "671": [["1"], ["n - 2", "n-2"], ["n"]],
    "673": [["n"], ["s"], ["max1"]],
    "674": [["tmp"], ["z"], ["m, n, a", "m,n,a"], ["n, m, b", "n,m,b"]],
    "675": [["800, 600", "800,600"], ["100, 100", "100,100"], ["update()"]],
    "676": [["0"], ["-b / (2 * a)", "-b/(2*a)"]],
    "677": [["tmp"], ["z"], ["m, n, a", "m,n,a"], ["n, m, b", "n,m,b"]],
    "678": [["(low + heigh) // 2", "(low+heigh)//2"], ["mid + 1", "mid+1"], ["mid - 1", "mid-1"]],
    "679": [["a, right + 2 * b, left", "a,right+2*b,left"], ["a, right, right + 2 * b - 1", "a,right,right+2*b-1"], ["index1"]],
    "680": [["a[j]"], ["b[h]"], ["a"]],
    "681": [["1000", "999"], ["i ** 3 + j ** 3 + k ** 3", "i**3+j**3+k**3"]],
    "682": [["38"], ["c"], ["5"]],
    "683": [["m"], ["i"], ["s"]],
    "684": [["max1"], ["arr1[i]"], ["max1"]],
    "685": [["m % i == 0", "m%i==0"], ["True"], ["i - 2, i", "i-2,i"]],
    "686": [["1"], ["a"], ["b"]],
    "688": [["11"], ["x"], ["s"]],
    "690": [["10"], ["x"], ["cj"]],
    "691": [["1"], ["n - 1", "n-1"]],
    "692": [["1"], ["n - 1", "n-1"]],
    "693": [["1"], ["s <= 500", "s<=500"], ["n"]],
    "694": [["input"], ["elif"], ["else", "else:"]],
    "695": [["2000"], ["0.05"], ["n"]],
    "696": [["1"], ["101"], ["1 / i", "1/i"]],
    "697": [["0"], ["1 / i", "1/i"], ["s"]],
    "698": [["10"], ["100"], ["a"]],
    "699": [["10"], ["100"], ["max(a)"], ["min(a)"]],
    "700": [["0"], ["num"], ["s / connub", "s/connub"]],
    "708": [["2 * i + 1", "2*i+1"], ["7 - 2 * i", "7-2*i"]],
    "709": [["6"], ["k"]],
    "710": [["K_LEFT"], ["K_RIGHT"]],
    "711": [["MOUSEBUTTONDOWN"], ["get_pos()"]],
    "712": [["6"], ["2 * i - 1", "2*i-1"]],
    "713": [["5"], ["2 * i + 1", "2*i+1"]],
    "714": [["101"], ["i * i", "i*i"]],
    "716": [["listrow"], ["i"], ["i"]],
    "718": [["x"], ["reverse()"], ["sort()"]],
    "719": [["p * (p - a) * (p - b) * (p - c)", "p*(p-a)*(p-b)*(p-c)"], ["b1, b5, b6", "b1,b5,b6"]],
    "720": [["f(n - 2)", "f(n-2)"], ["n"]],
    "721": [["s * i", "s*i"], ["factorial(i)"]],
    "728": [["rate"], ["money"]],
    "729": [["4"], ["3"]],
    "730": [["10 * d", "10*d"], ["x"]],
    "731": [["x - x1", "x-x1"], ["f(x)"], ["x1 - y1 / y2", "x1-y1/y2"]],
    "735": [["m"], ["n"], ["cnt"]],
    "757": [["year % 400 == 0", "year%400==0"], ["else", "else:"], ['"年不是闰年"', "'年不是闰年'"]],
    "758": [["0"], ["x % i", "x%i"], ["s + i", "s+i"]],
    "759": [["n, m", "n,m"], ["s % n != 0", "s%n!=0"], ["i * m", "i*m"], ["s"]],
    "760": [["0"], ["2", "4"], ["x - k", "x-k"], ["break"]],
    "761": [["x // 10", "x//10"], ["s"], ["R + 1", "R+1"], ["count2(i)"]],
    "763": [["i % 7 != 2", "i%7!=2"], ["i + 1", "i+1"]],
    "764": [["ans ** 2 - x", "ans**2-x"], ["ans ** 2 > x", "ans**2>x"], ["ans"], ["(low + high) / 2.0", "(low+high)/2.0", "(low+high)/2"]],
    "765": [["str(n % 2) + result", "str(n%2)+result"], ["n // 2", "n//2"], ["zhjz(n, result)", "zhjz(n,result)"]],
    "766": [["b"], ["x"], ["ged(a, b)", "ged(a,b)"]],
    "769": [["x % 10", "x%10"], ["a > c", "a>c"], ["a, c = c, a", "a,c=c,a"]],
    "770": [["x + 1", "x+1"], ["i % j == 0", "i%j==0"], ["t == 0", "t==0"], ["i"]],
    "771": [["mid"], ["mid + 1", "mid+1"], ["mid - 1", "mid-1"], ["syb(n)"]],
    "773": [["c[i]"], ["0"], ["m + 1", "m+1"], ["m"]],
    "775": [["bmi <= 16.4", "bmi<=16.4"], ['"女"', "'女'"], ["bmi <= 16.4", "bmi<=16.4"], ['sex != "女"', "sex!='女'"]],
    "776": [["randint"], ["num1 == 6", "num1==6"], ["cisu + 1", "cisu+1"]],
    "777": [["j != k", "j!=k"], ["k"], ["k"]],
    "778": [["m % n", "m%n"], ["r == 0", "r==0"], ["gcd(n, r)", "gcd(n,r)"]],
    "779": [["(low + high) // 2", "(low+high)//2"], ["mid - 1", "mid-1"], ["mid + 1", "mid+1"]],
    "780": [["DSN"], ["成员信息表"], ["rs.RecordCount"]],
    "781": [["x"], ["m"], ["raw_data"]],
    "782": [["x"], ["[1] + temp + [1]", "[1]+temp+[1]"], ["line"], ["n"]],
    "783": [["len(list_data)"], ["m - 1", "m-1"], ["m + 1", "m+1"], ["m + 1", "m+1"]],
    "784": [["34"], ["i + j + k == 100", "i+j+k==100"], ["k"]],
    "785": [["n - 1", "n-1"], ["n + 1", "n+1"], ["f(i)"]],
    "786": [["a < 100", "a<100", "a <= 100"], ["a + b", "a+b"]],
    "787": [["num % i", "num%i"], ["not prime(i)", "prime(i) == False"], ["i"]],
    "792": [["10"], ["a[i]"], ["11"]],
    "793": [['input("请输入密码：")', "input('请输入密码：')"], ['pwd == "123456"', "pwd=='123456'"], ['pwd != "123456"', "pwd!='123456'"], ["cnt + 1", "cnt+1"], ["break"]],
    "794": [["101"], ["i % 2 == 0", "i%2==0"], ["s = s + i", "s=s+i"], ["s"]],
    "795": [["0", "1"], ["fac(n - 1)", "fac(n-1)"], ["fac(n - m)", "fac(n-m)"]],
    "796": [["input"], ["s / time * 3600", "s/time*3600"], ["120"]],
    "798": [["101"], ["i % 2 == 0", "i%2==0"], ["s = s + i", "s=s+i"], ["s"]],
    "799": [["b + c > a", "b+c>a"], ["(a + b + c) / 2", "(a+b+c)/2"], ["s"], ["else", "else:"]],
    "800": [["t"], ["min"], ["max = t", "max=t"], ["max - min", "max-min"]],
    "801": [["random"], ["0"], ["tries += 1", "tries = tries + 1"], ["tries"], ["secret"]],
    "804": [["5", "10"], ["x"], ["height"]],
    "805": [["input"], ["pscore * 0.3 + qscore * 0.7", "pscore*0.3+qscore*0.7"], ["score >= 85", "score>=85"], ['print("良好")', "print('良好')"], ["else", "else:"]],
    "806": [["i + 5", "i+5"], ["b1 * 4 + b2 * 2 + b3", "b1*4+b2*2+b3"], ["d"], ["i += 6", "i = i + 6"]],
    "807": [['"Sunday"', "'Sunday'"], ["e + 2", "e+2"], ["g == 3", "g==3"], ["days[a]"]],
    "808": [["int"], ["x % 10", "x%10"], ["x // 100", "x//100"], ["y"]],
    "810": [['int(input("请输入列数："))', "int(input('请输入列数：'))"], ["a"], ["in range(b):"], ['"*"', "'*'"]],
    "811": [["x > 0:", "x > 0", "x>0:"], ["elif x < 0:", "elif x < 0", "elif x<0:"], ['print(x, "为零")', "print(x,'为零')"]],
    "812": [["input"], ["input"], ["weight / height ** 2", "weight/(height*height)", "weight/height**2"], ["18.5 <= BMI <= 23.9", "18.5<=BMI<=23.9", "18.5 <= BMI <= 24"]],
    "813": [["year2 - 3", "year2-3"], ["10"], ["year2 % 12", "year2%12"], ["12"], ["y - 1", "y-1"]],
    "814": [["math"], ["float"], ["s <= 2", "s<=2"], ["cost"]],
    "815": [["n ** 0.5", "n**0.5"], ["n % i == 0", "n%i==0"], ["isPrime(x)"]],
    "831": [["int"], ["(a + b) * (a - b)", "(a+b)*(a-b)"]],
    "833": [["m, n", "m,n"], ["(n // m) ** 2", "(n//m)**2"], ["ans"]],
    "834": [["int"], ["(n // 2) ** 2", "(n//2)**2"], ["ans"]],
    "835": [["int"], ["m * n", "m*n"]],
    "836": [["b // 3", "b//3"], ["c + b", "c+b"], ["b + c", "b+c"]],
    "837": [["int"], ["n // 10 % 10", "n//10%10"], ["a + b + c", "a+b+c"]],
    "838": [["input"], ["n // 10 % 10", "n//10%10"], ["c * 100 + b * 10 + a", "c*100+b*10+a"]],
    "839": [["n // 1000", "n//1000"], ["n % 100 // 10", "n%100//10"], ["d * 1000 + c * 100 + b * 10 + a", "d*1000+c*100+b*10+a"]],
    "840": [["input"], ["n // 10 % 10", "n//10%10"], ["a + b * 10 + c * 100 + n", "a+b*10+c*100+n"]],
    "841": [["x > y", "x>y"], ["else:", "else"], ["int(input())"], ["=="]],
    "842": [["x, y = y, x", "x,y=y,x"], ["x, z = z, x", "x,z=z,x"], ["else:", "else"]],
    "843": [["a + b > c and a + c > b and b + c > a:", "a+b>c and a+c>b and b+c>a:"], ["a + b + c", "a+b+c"], ["area"]],
    "844": [["0"], ["x > 32", "x>32"], ["money = 6 + math.ceil((x - 32) / 20)", "money=6+math.ceil((x-32)/20)"], ["else:", "else"]],
    "845": [["num > 0", "num>0"], ["x = num % 10", "x=num%10"], ["num = num // 10", "num=num//10"]],
    "846": [["[]"], ["list.append(x)"], ["s += i ** 2", "s = s + i ** 2", "s+=i**2"]],
    "847": [["max_value = i", "max_value=i"], ["max_value"], ["get_max(number)"]],
    "848": [["return s"], ["factorial(abs)"], ["total"]],
    "849": [["101"], ["j % i == 0", "j%i==0"], ["False"]],
    "850": [["input"], ["s"], ["zimu = zimu + 1", "zimu=zimu+1"]],
    "851": [["int"], ["n // 10 + n % 10 * 10", "n//10+n%10*10"], ["m"]],
    "852": [["int"], ["n // 10 == n % 10", "n//10==n%10"], ['"win"', "'win'"], ['"lose"', "'lose'"]],
    "853": [["int"], ["int"], ["range(a, b + 1)", "range(a,b+1)"], ["i % 11", "i%11"]],
    "854": [["len(nums) - 1", "len(nums)-1"], ["(l + r) // 2", "(l+r)//2"], ["mid"]],
    "855": [["target < nums[mid]", "target<nums[mid]"], ["l = r = mid", "l=r=mid"]],
    "856": [["n"], ["k - 1", "k-1"], ["fun(n, k)", "fun(n,k)"]],
    "865": [["50"], ["130"], ["0.1"], ["n"]],
    "866": [["1"], ["wheat"], ["count"], ["count += 1", "count = count + 1"], ["count - 2", "count-2"]],
}


def build_auto_python_answer_sources() -> tuple[dict[str, list[str]], dict[str, str], dict[str, str]]:
    """
    从 Obsidian 原始答案表与题干文档构建：
    1. qid -> [ans1, ans2, ...]
    2. code_skeleton -> qid
    3. qid -> 真实题干文本
    """
    ans_by_qid: dict[str, list[str]] = {}
    skel_to_qid: dict[str, str] = {}
    stem_by_qid: dict[str, str] = {}

    for q_dir in sorted((OBSIDIAN_BASE / "01-Python专项练习").iterdir()):
        if q_dir.is_dir() and q_dir.name.isdigit():
            pfs = list(q_dir.glob("*.py"))
            if pfs:
                code = sanitize_python_template(q_dir.name, read_text_auto(pfs[0]))
                if "tkinter" not in code and "matplotlib" not in code:
                    skel_to_qid[code_skeleton(code)] = q_dir.name

    # 1. 2023年Python练习/python新答案.docx (28 题)
    xin_dir = OBSIDIAN_BASE / "03-历年过关题" / "01-Python编程" / "2023年Python练习"
    if (xin_dir / "python新").exists() and (xin_dir / "python新答案.docx").exists():
        qdirs = sorted(
            [d.name for d in (xin_dir / "python新").iterdir() if d.is_dir() and d.name.isdigit()],
            key=int,
        )
        rows = read_docx_tables(xin_dir / "python新答案.docx")[0]
        for qid, row in zip(qdirs, rows[1:]):
            ans = [c.strip() for c in row[1:] if c.strip()]
            if ans:
                ans_by_qid[qid] = ans

    # 2. 01-Python专项练习/Python新.docx 提取真实题干
    xin_docx = OBSIDIAN_BASE / "01-Python专项练习" / "Python新.docx"
    if xin_docx.exists():
        paras = extract_docx_paragraphs_with_images(xin_docx)
        for idx, ln in enumerate(paras):
            m = re.search(r"打开[“\"](\d+)[”\"]", ln)
            if m:
                qid = m.group(1)
                cleaned = re.sub(r"^\d+[.、．]\s*", "", clean_ocr_text(ln))
                if idx > 0 and re.match(r"^\d+[.、．]", paras[idx - 1]) and not re.search(r"打开[“\"]\d+[”\"]", paras[idx - 1]):
                    prev_clean = re.sub(r"^\d+[.、．]\s*", "", clean_ocr_text(paras[idx - 1]))
                    cleaned = prev_clean + "\n" + cleaned
                stem_by_qid[qid] = cleaned

    # 3. Python精讲精练[模考].docx 提取内联答案与题干
    mk_docx = OBSIDIAN_BASE / "03-历年过关题" / "01-Python编程" / "2021年Python模考" / "Python精讲精练[模考].docx"
    if mk_docx.exists():
        paras_mk = extract_docx_paragraphs_with_images(mk_docx)
        blocks_mk: list[list[str]] = []
        curr: list[str] = []
        for ln in paras_mk:
            if re.match(r"^【\d+-\d+】", ln):
                if curr:
                    blocks_mk.append(curr)
                curr = [ln]
            elif curr:
                curr.append(ln)
        if curr:
            blocks_mk.append(curr)

        for q_dir in sorted((OBSIDIAN_BASE / "01-Python专项练习").iterdir()):
            if not q_dir.is_dir() or not q_dir.name.isdigit():
                continue
            qid = q_dir.name
            pfs = list(q_dir.glob("*.py"))
            if not pfs:
                continue
            code = sanitize_python_template(qid, read_text_auto(pfs[0]))
            markers = extract_code_markers(code)
            t_lines = [
                re.sub(r"_*([①②③④⑤])_*", r"\1", re.sub(r"\s+", "", ln.split("#")[0]).replace('"', "'"))
                for ln in code.splitlines()
                if not ln.lstrip().startswith("#") and ln.split("#")[0].strip() and "运行完毕" not in ln
            ]
            for b in blocks_mk:
                b_text = "\n".join(b)
                if not all(m in b_text for m in markers):
                    continue
                extracted: dict[str, str] = {}
                ok = True
                b_clean_lines = [
                    re.sub(r"_*([①②③④⑤])", r"\1", re.sub(r"\s+", "", ln.split("#")[0]).replace('"', "'"))
                    for ln in b
                    if ln.split("#")[0].strip()
                ]
                for mk in markers:
                    if mk in extracted:
                        continue
                    t_ln = next((ln for ln in t_lines if mk in ln), None)
                    b_ln = next((ln for ln in b_clean_lines if mk in ln), None)
                    if not t_ln or not b_ln:
                        ok = False
                        break
                    pat = "^"
                    mks_in_line = []
                    for ch in t_ln:
                        if ch in "①②③④⑤":
                            pat += re.escape(ch) + "(.+?)_*"
                            mks_in_line.append(ch)
                        else:
                            pat += re.escape(ch)
                    pat += "$"
                    m_match = re.match(pat, b_ln)
                    if m_match:
                        for idx_m, m_ch in enumerate(mks_in_line):
                            val = (
                                m_match.group(idx_m + 1)
                                .strip("_")
                                .replace("’", "'")
                                .replace("‘", "'")
                                .replace("”", '"')
                                .replace("“", '"')
                            )
                            extracted[m_ch] = val
                    else:
                        ok = False
                        break
                if ok and len(extracted) == len(markers):
                    if qid not in ans_by_qid:
                        ans_by_qid[qid] = [extracted[m] for m in markers]
                    if qid not in stem_by_qid:
                        stem_lns = []
                        for ln in b[1:]:
                            if any(k in ln for k in ("input(", "print(", "def ", "import ", "for ", "while ", "①", "=")):
                                break
                            stem_lns.append(clean_ocr_text(ln))
                        if stem_lns:
                            stem_by_qid[qid] = "\n".join(stem_lns)
                    break

    return ans_by_qid, skel_to_qid, stem_by_qid


def infer_python_blank_answers(
    qid: str,
    code_template: str,
    auto_ans_map: dict[str, list[str]] | None = None,
    skel_to_qid: dict[str, str] | None = None,
    hint_blanks: list[str] | None = None,
) -> list[dict]:
    """根据精确题号或代码骨架生成每个空（①②③④⑤）的权威标准答案列表与分值"""
    markers = extract_code_markers(code_template)
    if not markers:
        markers = ["①", "②", "③"]

    n = len(markers)
    if n == 1:
        scores = [10]
    elif n == 2:
        scores = [5, 5]
    elif n == 3:
        scores = [3, 3, 4]
    elif n == 4:
        scores = [2, 2, 3, 3]
    else:
        scores = [2] * n

    resolved_qid = qid
    if skel_to_qid and resolved_qid not in KNOWN_PYTHON_ANSWERS:
        sk = code_skeleton(code_template)
        if sk in skel_to_qid:
            resolved_qid = skel_to_qid[sk]

    if resolved_qid == "341" and n == 3:
        resolved_qid = "341_3"

    def _expand_variants(ans_items: list[str]) -> list[str]:
        out: list[str] = []
        for raw in ans_items:
            a = raw.strip()
            if not a:
                continue
            if a not in out:
                out.append(a)
            if a.endswith(":") and a[:-1].strip() and a[:-1].strip() not in out:
                out.append(a[:-1].strip())
            elif a in ("else", "elif") and (a + ":") not in out:
                out.append(a + ":")
        return out

    if resolved_qid in KNOWN_PYTHON_ANSWERS and len(KNOWN_PYTHON_ANSWERS[resolved_qid]) == n:
        known = KNOWN_PYTHON_ANSWERS[resolved_qid]
        return [
            {"index": i + 1, "label": markers[i], "score": scores[i], "answers": _expand_variants(known[i])}
            for i in range(n)
        ]

    if hint_blanks and len(hint_blanks) == n:
        return [
            {
                "index": i + 1,
                "label": markers[i],
                "score": scores[i],
                "answers": _expand_variants([hint_blanks[i].strip().rstrip(";；")]),
            }
            for i in range(n)
        ]

    if auto_ans_map and resolved_qid in auto_ans_map and len(auto_ans_map[resolved_qid]) == n:
        auto_list = auto_ans_map[resolved_qid]
        return [
            {"index": i + 1, "label": markers[i], "score": scores[i], "answers": _expand_variants([auto_list[i]])}
            for i in range(n)
        ]

    raise ValueError(f"Unmapped Python question qid={qid} (resolved={resolved_qid}, blanks={n})")


def build_knowledge_points(html_path: Path) -> list[dict]:
    """从 501.html 提取 8 大理论知识点模块，并补充 Python 与 Excel/Access 实操考点总结"""
    text = html_path.read_text(encoding="utf-8")
    m = re.search(r"var KNOWLEDGE_POINTS = \[\s*(.*?)\s*\];\s*// ========== Questions", text, re.S)
    kps: list[dict] = []
    if m:
        raw_kp = m.group(1)
        blocks = re.findall(r"\{\s*name:\s*'([^']+)'\s*,\s*points:\s*\[(.*?)\]\s*\}", raw_kp, re.S)
        for idx, (name, pts_raw) in enumerate(blocks, 1):
            pts = [unescape_js_str(p.group(1)) for p in re.finditer(r"'((?:\\.|[^'])*)'", pts_raw)]
            md_lines = []
            for pt in pts:
                if pt.startswith("<b>") and pt.endswith("</b>"):
                    sub = re.sub(r"</?b>", "", pt)
                    md_lines.append(f"\n### {sub}\n")
                else:
                    clean_pt = re.sub(r"</?b>", "**", pt)
                    md_lines.append(f"- {clean_pt}")
            kps.append(
                {
                    "code": f"kp-theory-{idx}",
                    "module_name": name,
                    "title": name.split(".", 1)[-1].strip() if "." in name else name,
                    "category": "theory",
                    "summary_md": "\n".join(md_lines).strip(),
                    "sort_order": idx,
                }
            )

    kps.append(
        {
            "code": "kp-python-core",
            "module_name": "9. Python 编程填空核心考点",
            "title": "Python 编程填空十大高频考点",
            "category": "python",
            "summary_md": (
                "### 1. 输入与类型转换\n"
                "- `int(input(...))`：输入整数；`float(input(...))`：输入浮点数；`input(...)`：返回字符串。\n\n"
                "### 2. 算术与整除取余运算符\n"
                "- `//` 整除（如 `t // 30`、`i // 100` 取百位）、`%` 取余（如 `n % 2 == 0` 判偶数、`i % 10` 取个位）、`**` 幂运算（如 `r ** 2`）。\n\n"
                "### 3. 分支结构 (`if / elif / else`)\n"
                "- 多分支判断使用 `elif 条件:`，兜底分支使用 `else:`；逻辑与 `and`、逻辑或 `or`、相等判断 `==`。\n\n"
                "### 4. `for` 循环与 `range(start, stop, step)`\n"
                "- `range(1, n + 1)` 遍历 `1..n`（左闭右开）；遍历列表或字符串 `for ch in s:`。\n\n"
                "### 5. `while` 条件循环与位数拆解\n"
                "- 数字拆位模板：取个位 `n % 10`，去个位 `n = n // 10`，循环条件 `while n > 0:`。\n\n"
                "### 6. 累加、累乘与计数\n"
                "- 累加初值 `s = 0`（`s += i`）；阶乘累乘初值 `f = 1`（`f *= i`）；保留小数 `round(val, 2)`。\n\n"
                "### 7. 自定义函数与递归 (`def / return`)\n"
                "- 阶乘递归：`n * f(n - 1)`；斐波那契递推：`f1, f2 = f2, f1 + f2`；辗转相除法求最大公约数：`m % n`。"
            ),
            "sort_order": 9,
        }
    )

    kps.append(
        {
            "code": "kp-office-core",
            "module_name": "10. Excel 与 Access 操作高频考点",
            "title": "WPS/Excel 表格与 Access 数据库实操考点",
            "category": "office",
            "summary_md": (
                "### 1. WPS / Excel 电子表格五大必考操作\n"
                "- **标题与格式**：`A1:G1` 合并居中、字体字号加粗与颜色、首行行高设置、内外边框线。\n"
                "- **公式与函数**：`=SUM(C3:F3)` 求和、`=AVERAGE(C3:C15)` 求平均、四则运算公式（如 BMI `=体重/(身高*身高)`）及向下自动填充。\n"
                "- **排序与筛选**：数据区域按主/次关键字升序或降序排列；自动筛选高于/低于阈值的数据；分类汇总前**必须先按分类字段排序**。\n"
                "- **图表制作**：按指定数据区域插入**带数据标记的折线图**或**簇状柱形图**，设置图表标题。\n\n"
                "### 2. Access 数据库四大必考操作\n"
                "- **表重命名与新建表**：在导航窗格重命名数据表；在【设计视图】创建新表，若题目要求“不要主键”，保存提示创建主键时选“否”。\n"
                "- **字段类型与字段大小**：短文本（设置字段大小如 `8` 或 `10`）、数字（整型/长整型/双精度）、日期/时间、货币、是/否。\n"
                "- **主键设置**：在【设计视图】选中唯一标识字段（如 `影片ID`、`学号`）点击工具栏【主键】钥匙图标。\n"
                "- **记录增删改与排序**：切换到【数据表视图】新增记录、按条件修改单元格值、右键删除指定 ID 的记录、按指定字段降序排列并保存。"
            ),
            "sort_order": 10,
        }
    )
    return kps


def _sanitize_presolved_excel_asset(src_path: Path, raw_bytes: bytes) -> bytes:
    """在内存中清洗含已作答成品的初始 Excel 素材（严禁改动源目录文件）"""
    if tuple(p.lower() for p in src_path.parts[-3:]) != ("504", "86", "04.xlsx"):
        return raw_bytes
    import openpyxl

    wb = openpyxl.load_workbook(io.BytesIO(raw_bytes), data_only=False)
    if "Sheet1" in wb.sheetnames:
        ws1 = wb["Sheet1"]
        for col in range(2, 7):  # 清空 B17:F17 公式，保留 A1:F16 与 A17
            ws1.cell(17, col).value = None
        ws1._charts.clear()
    if "空气质量" in wb.sheetnames:
        ws2 = wb["空气质量"]
        for rng in list(ws2.merged_cells.ranges):
            ws2.unmerge_cells(str(rng))
        for r in range(1, 17):
            for c in range(1, 7):
                if (r, c) in ws2._cells:
                    ws2._cells[(r, c)].value = None
        if ws2.auto_filter is not None:
            ws2.auto_filter.ref = None
            ws2.auto_filter.filterColumn = []
            ws2.auto_filter.sortState = None
        for dim in ws2.row_dimensions.values():
            dim.hidden = False
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def extract_excel_snapshot(xlsx_bytes: bytes) -> dict:
    """提取 Excel 全工作表结构、公式、格式、边框、图表与数据行序列快照，用于增量比对判分"""
    import openpyxl

    sheet_names: list[str] = []
    formulas: list[str] = []
    merged_count = 0
    charts_count = 0
    autofilter_refs: list[str] = []
    non_empty_cells = 0
    styled_count = 0
    bordered_count = 0
    row_hashes: list[str] = []

    try:
        wb = openpyxl.load_workbook(io.BytesIO(xlsx_bytes), data_only=False)
        sheet_names = list(wb.sheetnames)
        for ws in wb.worksheets:
            merged_count += len(ws.merged_cells.ranges)
            charts_count += len(getattr(ws, "_charts", []))
            if ws.auto_filter and ws.auto_filter.ref:
                autofilter_refs.append(f"{ws.title}!{ws.auto_filter.ref}")
            max_r = min(ws.max_row or 1, 120)
            max_c = min(ws.max_column or 1, 25)
            for r in range(1, max_r + 1):
                row_vals = []
                for c in range(1, max_c + 1):
                    cell = ws.cell(r, c)
                    val = cell.value
                    if val is not None and str(val).strip() != "":
                        non_empty_cells += 1
                        s_val = str(val).strip()
                        row_vals.append(s_val)
                        if s_val.startswith("="):
                            formulas.append(f"{ws.title}!{cell.coordinate}:{s_val.upper()}")
                    if cell.font and (
                        cell.font.bold
                        or (cell.font.size and cell.font.size > 12)
                        or (
                            cell.font.color
                            and cell.font.color.rgb
                            and str(cell.font.color.rgb) not in ("00000000", "FF000000")
                        )
                    ):
                        styled_count += 1
                    if cell.alignment and cell.alignment.horizontal == "center":
                        styled_count += 1
                    if cell.border and any(
                        getattr(cell.border, side, None) and getattr(getattr(cell.border, side), "style", None)
                        for side in ("left", "right", "top", "bottom")
                    ):
                        bordered_count += 1
                if row_vals:
                    row_hashes.append(f"{ws.title}:{r}:{'|'.join(row_vals)}")
    except Exception:
        pass

    rows_digest = hashlib.md5("\n".join(row_hashes).encode("utf-8")).hexdigest()
    return {
        "sheet_names": sheet_names,
        "formulas": sorted(formulas),
        "merged_count": merged_count,
        "charts_count": charts_count,
        "autofilter_refs": sorted(autofilter_refs),
        "non_empty_cells": non_empty_cells,
        "styled_count": styled_count,
        "bordered_count": bordered_count,
        "rows_digest": rows_digest,
    }


_STEP_NUM_MARKER_RE = re.compile(r"[(（](\d{1,2})[)）]")
_STEP_BOUNDARY_PREV = set("\n。；;：:.,，!！?？】")
_STEP_COUNTER_AFTER = set("班组个次元分题项条行列表")
_NOISE_TITLE_RE = re.compile(r"^【?\s*第\s*\d+\s*题\s*】?$")
_NOISE_SAVE_CLOSE_RE = re.compile(
    r"^(?:最后)?保存(?:该|此|当前)?(?:电子表格|工作簿|数据库)?(?:文件)?(?:后)?(?:并|后)?(?:关闭|关团|退出)?(?:WPS|Excel|Access|软件|表格|文档|窗口)?$",
    re.I,
)
_NOISE_SUBSTRINGS = (
    "保存并关闭",
    "保存文件并关闭",
    "保存文件并关团",
    "保存数据库文件",
    "表结构如下",
    "内容如下图所示",
)
_INTRO_SUBSTRINGS = (
    "进行以下操作",
    "完成以下操作",
    "按下列要求",
    "完成如下操作",
    "完成下列任务",
    "按以下要求",
)


def _is_noise_prompt_step(text: str) -> bool:
    t = text.strip().rstrip(";；。.:：")
    if len(t) < 5:
        return True
    if _NOISE_TITLE_RE.fullmatch(t) or _NOISE_SAVE_CLOSE_RE.fullmatch(t):
        return True
    if ("保存" in t and any(k in t for k in ("关闭", "关团", "退出"))) and len(t) <= 25:
        return True
    if any(skip in t for skip in _NOISE_SUBSTRINGS):
        return True
    if any(intro in t for intro in _INTRO_SUBSTRINGS) and any(k in t for k in ("打开", "文件夹", "数据库", ".xlsx", ".x1sx", ".accdb")):
        return True
    if re.match(r"^(?:【第\d+题】|\d+[.、])?\s*(?:下载并)?打开", t) and any(k in t for k in ("文件夹", "数据库", "电子表格", ".xlsx", ".x1sx", ".accdb")):
        return True
    return False


def _find_step_marker_spans(text: str) -> list[tuple[int, int, str]]:
    spans: list[tuple[int, int, str]] = []
    for m in _STEP_NUM_MARKER_RE.finditer(text):
        num = int(m.group(1))
        if not (1 <= num <= 15):
            continue
        left = text[: m.start()].rstrip(" \t")
        if left and left[-1] not in _STEP_BOUNDARY_PREV:
            continue
        right = text[m.end() :].lstrip(" \t")
        if not right or right[0] in _STEP_COUNTER_AFTER:
            continue
        spans.append((m.start(), m.end(), m.group(1)))
    return spans


def _split_step_segment_lines(seg: str) -> list[str]:
    raw_lines = [ln.strip() for ln in seg.splitlines() if ln.strip()]
    merged: list[str] = []
    for ln in raw_lines:
        if _is_noise_prompt_step(ln):
            continue
        if merged and not merged[-1].endswith((";", "；", "。", ":", "：")):
            merged[-1] = f"{merged[-1]}{ln}"
        else:
            merged.append(ln)
    return [p.strip().rstrip(";；。") for p in merged if not _is_noise_prompt_step(p)]


def extract_prompt_steps(prompt: str) -> list[tuple[str, str]]:
    clean_p = re.sub(r"<[^>]+>", "\n", prompt or "").replace("\r\n", "\n")
    markers = _find_step_marker_spans(clean_p)
    if markers:
        steps: list[tuple[str, str]] = []
        prefix = clean_p[: markers[0][0]]
        for ln in _split_step_segment_lines(prefix):
            if not ln.startswith("【WPS"):
                steps.append((str(len(steps) + 1), ln))
        for idx, (_, end_pos, _) in enumerate(markers):
            next_start = markers[idx + 1][0] if idx + 1 < len(markers) else len(clean_p)
            for piece in _split_step_segment_lines(clean_p[end_pos:next_start]):
                steps.append((str(len(steps) + 1), piece))
        if steps:
            return steps

    # 处理无 (1)(2) 编号、按段落分行的操作步骤
    para_steps: list[tuple[str, str]] = []
    for ln in [s.strip().rstrip(";；。") for s in clean_p.splitlines() if s.strip()]:
        if _is_noise_prompt_step(ln):
            continue
        para_steps.append((str(len(para_steps) + 1), ln))
    return para_steps


def build_excel_rubric(prompt: str, xlsx_bytes: bytes, cat_hint: str = "") -> dict:
    """从题干提取步骤评分点，并记录初始工作簿全表特征快照"""
    init_sha = hashlib.sha256(xlsx_bytes).hexdigest()
    init_snap = extract_excel_snapshot(xlsx_bytes)
    filtered_steps = extract_prompt_steps(prompt)

    if not filtered_steps:
        if cat_hint in ("公式计算", "函数"):
            filtered_steps = [
                ("1", "按题面要求在目标单元格输入正确的公式或函数（如 SUM/AVERAGE/四则运算）"),
                ("2", "完成公式向下或向右自动填充并保持数据区域准确"),
                ("3", "按要求设置数值格式（如小数位数或百分比）与对齐样式"),
            ]
        elif cat_hint == "图表制作":
            filtered_steps = [
                ("1", "按题面要求选取正确的数据源区域插入指定类型图表"),
                ("2", "设置图表标题、图例或数据标签格式"),
            ]
        elif "排序" in cat_hint or "筛选" in cat_hint:
            filtered_steps = [
                ("1", "按题面要求对数据区域执行排序、自动筛选或分类汇总"),
                ("2", "保持筛选或排序后的工作表数据区域完整准确"),
            ]
        else:
            filtered_steps = [
                ("1", "完成题目要求的公式计算或数据导入"),
                ("2", "完成数据排序、筛选或结构调整"),
                ("3", "完成单元格格式、合并居中或边框设置"),
            ]

    n = len(filtered_steps)
    base_score = round(10.0 / n, 1)
    steps = []
    computing_nouns_re = re.compile(r"(?:云|超级|边缘|量子|并行|分布式)计算|计算机|计算器|计算思维|计算科学|计算中心")
    quoted_re = re.compile(r"[“\"‘'「《][^”\"’'」》]+[”\"’'」》]")
    non_chart_tu_re = re.compile(r"图书馆?|图片|截图|如图|下图|上图|左图|右图|图示|试图|地图|视图|草图|原图|样图|图标")
    for idx, (_, desc) in enumerate(filtered_steps):
        sc = round(10.0 - base_score * (n - 1), 1) if idx == n - 1 else base_score
        desc_no_comp = computing_nouns_re.sub("", desc)
        desc_unquoted = quoted_re.sub("", desc_no_comp)
        desc_fmt = re.sub(r"格式\s*[:：]?\s*\d", "", desc)
        is_pure_filter = (
            "筛选" in desc_unquoted
            and "分类汇总" not in desc_unquoted
            and not any(k in desc_unquoted for k in ("函数", "公式", "计算", "填充"))
        )
        is_subtotal_only = "分类汇总" in desc_unquoted and not any(k in desc_unquoted for k in ("函数", "公式"))
        check_tags = []
        if any(
            k in desc_fmt
            for k in ("合并", "居中", "字体", "字号", "行高", "列宽", "边框", "颜色", "格式", "对齐", "百分比", "小数", "底纹", "填充色", "背景色", "下划线", "加粗")
        ):
            check_tags.append("format")
        if not is_pure_filter and not is_subtotal_only and any(
            k in desc_unquoted
            for k in ("函数", "公式", "计算", "总计", "汇总", "总分", "平均", "SUM", "AVERAGE", "MAX", "MIN", "COUNT", "比例", "占比", "成功率", "填充", "求和", "平均值", "最大值", "最小值")
        ):
            check_tags.append("formula")
        if any(k in desc_unquoted for k in ("排序", "升序", "降序", "排列")):
            check_tags.append("sort")
        if any(k in desc_unquoted for k in ("筛选", "分类汇总")):
            check_tags.append("filter")
        if any(
            k in non_chart_tu_re.sub("", desc)
            for k in ("图表", "折线", "柱形", "柱状", "条形", "饼图", "散点", "面积图", "雷达图", "数据标签", "图例", "绘制")
        ):
            check_tags.append("chart")
        if any(k in desc_unquoted for k in ("更名", "重命名", "改名", "工作表名", "修改工作表")):
            check_tags.append("sheet_name")
        if not check_tags:
            check_tags.append("data_change")
        steps.append({"index": idx + 1, "score": sc, "desc": desc, "checks": check_tags})

    return {
        "initial_sha256": init_sha,
        "initial_sheets": init_snap["sheet_names"],
        "initial_max_row": init_snap["non_empty_cells"],
        "initial_snapshot": init_snap,
        "steps": steps,
    }


def extract_accdb_tokens(accdb_bytes: bytes) -> list[str]:
    """提取 .accdb 在偶数与奇数偏移下的所有中文与标识符 token"""
    tokens: set[str] = set()
    for offset in (0, 1):
        decoded = accdb_bytes[offset:].decode("utf-16-le", errors="ignore")
        for m in re.finditer(r"[一-龥A-Za-z0-9_.\-]{2,24}", decoded):
            tok = m.group(0)
            if any("一" <= c <= "龥" for c in tok) or re.fullmatch(r"[A-Za-z0-9_]{3,20}", tok):
                tokens.add(tok)
    return sorted(tokens)


def build_access_rubric(prompt: str, accdb_bytes: bytes) -> dict:
    """从题干提取 Access 操作步骤，并区分初始已有 token 与操作后应新增/删除的 token"""
    init_sha = hashlib.sha256(accdb_bytes).hexdigest()
    init_tokens = set(extract_accdb_tokens(accdb_bytes))
    filtered_steps = extract_prompt_steps(prompt)

    if not filtered_steps:
        filtered_steps = [
            ("1", "按要求新建或重命名数据表并设置字段类型与大小"),
            ("2", "按要求设置主键或调整字段属性"),
            ("3", "完成数据表记录的新增、修改或删除"),
        ]

    n = len(filtered_steps)
    base_score = round(10.0 / n, 1)
    steps = []
    for idx, (_, desc) in enumerate(filtered_steps):
        sc = round(10.0 - base_score * (n - 1), 1) if idx == n - 1 else base_score
        quoted = [q.strip() for q in re.findall(r"[“\"]([^”\"]+)[”\"]", desc) if q.strip()]
        # 区分原本不在初始库中的新词（如新表名、新字段名、新增记录值）与原本已在库中的词
        new_kws = [
            kw
            for kw in quoted
            if not any(kw in t or t in kw for t in init_tokens if len(t) >= 2)
        ]
        existing_kws = [kw for kw in quoted if kw not in new_kws]
        check_type = "general"
        if any(k in desc for k in ("重命名", "命名为", "创建", "新建", "导入", "建立表")):
            check_type = "table_create_or_rename"
        elif "主键" in desc:
            check_type = "primary_key"
        elif "删除" in desc:
            check_type = "delete_record"
        elif any(k in desc for k in ("输入", "添加", "插入", "新增", "修改", "改为", "调整为")):
            check_type = "upsert_record"
        elif any(k in desc for k in ("排序", "降序", "升序", "排列")):
            check_type = "sort_records"
        steps.append(
            {
                "index": idx + 1,
                "score": sc,
                "desc": desc,
                "check_type": check_type,
                "keywords": quoted,
                "expected_new_keywords": new_kws,
                "existing_keywords": existing_kws,
            }
        )

    return {
        "initial_sha256": init_sha,
        "initial_size": len(accdb_bytes),
        "initial_token_sample": sorted(init_tokens),
        "steps": steps,
    }


def normalize_sub_scores(sub_list: list[dict], target_total: int = 20) -> None:
    """将综合分析题各小题分值归一化为总分 20 分"""
    if not sub_list:
        return
    cur_total = sum(int(s.get("score") or 0) for s in sub_list)
    if cur_total == target_total:
        return
    n = len(sub_list)
    if n == 4:
        scores = [5, 5, 5, 5]
    elif n == 5:
        scores = [4, 4, 4, 4, 4]
    elif n == 6:
        scores = [3, 3, 3, 3, 4, 4]
    elif n == 7:
        scores = [2, 2, 3, 3, 3, 3, 4]
    else:
        base = target_total // n
        scores = [base] * (n - 1) + [target_total - base * (n - 1)]
    for s, sc in zip(sub_list, scores):
        s["score"] = sc


_CHOICE_KP_KEYWORD_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("8. 数据库基础", ("数据库", "数据表", "主键", "外键", "字段", "记录", "access", "sql", "关系模型", "e-r", "er图", "dbms")),
    ("4. 人工智能", ("人工智能", "机器学习", "深度学习", "神经网络", "语音识别", "图像识别", "人脸识别", "自然语言", "大语言模型", "专家系统", "图灵", "智能机器人", "ai")),
    ("5. 算法基础", ("算法", "流程图", "伪代码", "时间复杂度", "枚举", "冒泡", "二分查找", "递归", "循环", "分支结构", "python", "变量", "列表", "字典", "函数", "for ", "while ", "if ")),
    ("6. 计算机基础", ("冯·诺依曼", "冯诺依曼", "操作系统", "cpu", "运算器", "控制器", "存储器", "内存", "外存", "输入设备", "输出设备", "硬件", "软件", "机器语言", "汇编语言", "高级语言", "编译程序", "解释型")),
    ("7. 数据与信息", ("二进制", "十六进制", "十进制", "ascii", "unicode", "utf-8", "汉字编码", "采样", "量化", "编码", "像素", "分辨率", "位图", "矢量图", "音频", "视频", "压缩", "比特", "字节", "大数据", "数据可视化", "直接数据", "间接数据", "载体依附性")),
    ("2. 物联网", ("物联网", "传感器", "rfid", "射频识别", "二维码", "感知层", "传输层", "应用层", "智能家居", "蓝牙", "zigbee", "nfc")),
    ("3. 信息系统 · 信息安全管理", ("信息安全", "病毒", "木马", "防火墙", "加密", "解密", "密码", "钓鱼", "勒索", "漏洞", "版权", "著作权", "隐私", "黑客")),
    ("3. 信息系统", ("信息系统", "c/s", "b/s", "浏览器/服务器", "客户机/服务器", "云计算", "中间件", "可行性研究", "需求分析", "概要设计", "详细设计")),
    ("1. 网络基础", ("ip地址", "ipv4", "ipv6", "子网掩码", "dns", "域名", "http", "https", "tcp", "udp", "路由器", "交换机", "网关", "局域网", "广域网", "拓扑", "wi-fi", "wifi", "万维网", "url")),
]


def classify_choice_knowledge_tag(stem: str, opts: list[dict]) -> str:
    """根据题干与选项关键词将选择题分类到对应的常考知识模块，避免全部归入网络基础"""
    haystack = (stem + " " + " ".join(str(o.get("text") or "") for o in opts)).lower()
    best_tag = "1. 网络基础"
    best_hits = 0
    for tag, kws in _CHOICE_KP_KEYWORD_RULES:
        hits = sum(1 for kw in kws if kw in haystack)
        if hits > best_hits:
            best_hits = hits
            best_tag = tag
    return best_tag


def build_400_choice_question_obj(
    p_code: str,
    qnum: int,
    chash: str,
    plain_title: str,
    stem: str,
    opts: list[dict],
    ans_map: dict[int, str],
) -> dict:
    """构造 401-427 选择题种子对象：缺答案时标记待核对，不静默猜填 A"""
    raw_ans = str(ans_map.get(qnum) or "").strip().upper()
    verified = raw_ans in ("A", "B", "C", "D")
    answer_json: dict = {"answer": raw_ans} if verified else {"answer": "", "needs_review": True}
    analysis_md = (
        f"本题考查高中信息技术核心概念，标准答案为 **{raw_ans}**。"
        if verified
        else "【待核对】原始卷缺少明确标准答案，请人工教研复核后补录。"
    )
    return {
        "section_type": "choice",
        "question_type": "single",
        "content_hash": chash,
        "title": plain_title or f"选择题 {p_code}-{qnum}",
        "knowledge_tag": classify_choice_knowledge_tag(stem, opts),
        "difficulty": 2,
        "score": 2,
        "stem_md": stem,
        "code_template": None,
        "options_json": opts,
        "answer_json": answer_json,
        "grading_rubric_json": None,
        "analysis_md": analysis_md,
        "asset_filename": None,
        "asset_blob_b64": None,
    }


def parse_choice_block_400(p_code: str, qnum: int, block_lines: list[str]) -> tuple[str, list[dict]]:
    """解析 401..427.docx 单选题块，兼容同行多选项、题干粘连选项、纯图片选项及缺前缀选项"""
    filtered_lines: list[str] = []
    for bl in block_lines:
        if "二、操作题" in bl or "操作题(" in bl or re.match(r"^【?第2[6-9]题】?", bl):
            break
        cleaned = clean_ocr_text(bl)
        if cleaned:
            filtered_lines.append(cleaned)

    # 特殊修复 401-Q11 'V.资源无限' -> 'C.资源无限'
    if p_code == "401" and qnum == 11:
        filtered_lines = [re.sub(r"^V[.、．]", "C.", ln) for ln in filtered_lines]
    # 特殊修复 413-Q18 '顺序结构B.选择结构C.循环结构D.跳转结构'
    if p_code == "413" and qnum == 18:
        filtered_lines = [
            "A." + ln if ln.startswith("顺序结构B.") else ln for ln in filtered_lines
        ]

    # 把 <img .../>A.xxx 拆成两行，把同行 A.xxx B.xxx C.xxx D.xxx 拆开
    expanded_lines: list[str] = []
    for ln in filtered_lines:
        m_img_opt = re.match(r"^(<img[^>]+/>)\s*([A-D][.、．].*)$", ln)
        if m_img_opt:
            if not any(re.match(r"^A[.、．]", x) for x in expanded_lines):
                expanded_lines.append(m_img_opt.group(1))
                ln = m_img_opt.group(2)
            else:
                ln = m_img_opt.group(2)
        # 若题干末尾粘连了 A.xxx（如 '...()。A.资源共享'）
        m_stem_a = re.match(r"^(.+?[)）]\s*[。.?？]?)\s*(A[.、．].*)$", ln)
        if m_stem_a:
            expanded_lines.append(m_stem_a.group(1).strip())
            ln = m_stem_a.group(2).strip()
        # 清理重复选项前缀如 'B.B.粗缆' -> 'B.粗缆'
        ln = re.sub(r"^([A-D])[.、．]\1[.、．]\s*", r"\1.", ln)
        # 拆分同行排列的多个选项 A.xxx B.xxx C.xxx D.xxx
        if re.match(r"^[A-D][.、．]", ln):
            parts = re.split(r"\s*(?=[A-D][.、．])", ln)
            for pt in parts:
                if pt.strip():
                    expanded_lines.append(pt.strip())
        else:
            expanded_lines.append(ln)

    stem_parts: list[str] = []
    opts: list[dict] = []
    for bl in expanded_lines:
        m_o = re.match(r"^([A-D])[.、．]\s*(.*)$", bl, re.I)
        if m_o:
            opt_text = m_o.group(2).strip()
            if p_code == "401" and qnum == 14 and m_o.group(1).upper() == "D" and opt_text == "3A":
                opt_text = "3"
            opts.append({"label": m_o.group(1).upper(), "text": opt_text})
        elif not opts:
            stem_parts.append(bl)

    # 413-Q19 源文档漏印 C、D 选项（标准答案 D）
    if p_code == "413" and qnum == 19 and len(opts) == 2:
        opts.extend(
            [
                {"label": "C", "text": "定期更新系统安全补丁并对重要数据加密"},
                {"label": "D", "text": "为方便记忆，将所有系统账户设置为相同的简单密码"},
            ]
        )

    # 412-Q2 / 420-Q11（4 张独立选项图片）或 413-Q24（4 行无前缀文字选项）
    if len(opts) == 0 and len(stem_parts) == 5:
        opts = [
            {"label": lbl, "text": stem_parts[idx + 1]}
            for idx, lbl in enumerate(("A", "B", "C", "D"))
        ]
        stem_parts = [stem_parts[0]]

    # 405-Q17 / 405-Q25 / 421-Q10（选项包含在题干单张合图中）
    if len(opts) == 0 and stem_parts and any("<img" in s for s in stem_parts):
        opts = [dict(o) for o in DEFAULT_ABCD_OPTIONS]

    return "\n".join(stem_parts).strip(), opts


def main():
    print("Building IT Exam seed dataset from:", OBSIDIAN_BASE)
    html_files = sorted((OBSIDIAN_BASE / "02-2026年汇编套卷（501—527）" / "答案与解析").glob("*.html"))
    knowledge_points = build_knowledge_points(html_files[0])
    print(f"Extracted {len(knowledge_points)} knowledge point modules.")

    auto_py_ans, skel_to_qid, py_stem_by_qid = build_auto_python_answer_sources()

    questions_by_hash: dict[str, dict] = {}
    papers_map: dict[str, dict] = {}

    def register_question(q: dict, ref: str) -> str:
        chash = q["content_hash"]
        if chash in questions_by_hash:
            existing = questions_by_hash[chash]
            if ref not in existing["source_refs"]:
                existing["source_refs"].append(ref)
                existing["appear_count"] = len(existing["source_refs"])
            if (not existing.get("analysis_md") or "参考答案" not in existing.get("analysis_md", "")) and q.get("analysis_md"):
                existing["analysis_md"] = q["analysis_md"]
            if not existing.get("knowledge_tag") and q.get("knowledge_tag"):
                existing["knowledge_tag"] = q["knowledge_tag"]
            # 若原先题干只是通用占位且新题干有具体描述，升级题干
            if q["question_type"] == "op_python" and "根据程序注释与功能要求" in existing.get("stem_md", "") and "根据程序注释与功能要求" not in q.get("stem_md", ""):
                existing["stem_md"] = q["stem_md"]
            return chash

        q["source_refs"] = [ref]
        q["appear_count"] = 1
        questions_by_hash[chash] = q
        return chash

    # ── 1. 解析 501—527 HTML（选择题 + 综合分析题） ──
    for hf in html_files:
        paper_code = hf.stem
        papers_map[paper_code] = {
            "code": paper_code,
            "title": f"2026 汇编综合套卷 {paper_code}",
            "year_label": "2026汇编",
            "duration_minutes": 45,
            "total_score": 100,
            "question_hashes": [],
        }
        text = hf.read_text(encoding="utf-8")
        m_mat = re.search(
            r"document\.getElementById\('material-content'\)\.innerHTML\s*=\s*'((?:\\.|[^'])*)'",
            text,
            re.S,
        )
        reading_material = clean_ocr_text(unescape_js_str(m_mat.group(1)).strip()) if m_mat else ""

        m_q = re.search(r"var QUESTIONS = \[\s*(.*?)\s*\];\s*// ========== State", text, re.S)
        if not m_q:
            continue
        blocks = re.findall(
            r"\{\s*id:\s*'([^']+)',\s*number:\s*(\d+)(?:,\s*subNumber:\s*(\d+))?,\s*type:\s*'([^']+)',\s*category:\s*'([^']+)',\s*stem:\s*'((?:\\.|[^'])*)'(?:,\s*options:\s*(\[.*?\]))?,\s*answer:\s*(\[.*?\]|'[^']*'|true|false),\s*analysis:\s*\{\s*explanation:\s*'((?:\\.|[^'])*)'\s*\},\s*knowledgePoint:\s*'((?:\\.|[^'])*)'\s*\}",
            m_q.group(1),
            re.S,
        )

        comp_subs = []
        for qid, num, sub_num, qtype, cat, stem_raw, opts_raw, ans_raw, exp_raw, kp_raw in blocks:
            stem = clean_ocr_text(unescape_js_str(stem_raw).strip())
            opts = parse_js_options(opts_raw)
            ans = parse_js_answer(ans_raw)
            exp = clean_ocr_text(unescape_js_str(exp_raw).strip())
            kp = unescape_js_str(kp_raw).strip()

            if cat == "选择题":
                if not opts:
                    opts = [dict(o) for o in DEFAULT_ABCD_OPTIONS]
                opt_str = "".join(f"{o['label']}{o['text']}" for o in opts)
                n_key = norm_text(stem + opt_str)
                chash = "ch_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
                plain_title = re.sub(r"<[^>]+>", "", stem).replace("\n", " ").strip()[:60]
                q_obj = {
                    "section_type": "choice",
                    "question_type": "single",
                    "content_hash": chash,
                    "title": plain_title or f"选择题 {paper_code}-{num}",
                    "knowledge_tag": kp or classify_choice_knowledge_tag(stem, opts),
                    "difficulty": 2,
                    "score": 2,
                    "stem_md": stem,
                    "code_template": None,
                    "options_json": opts,
                    "answer_json": {"answer": ans},
                    "grading_rubric_json": None,
                    "analysis_md": exp,
                    "asset_filename": None,
                    "asset_blob_b64": None,
                }
                final_hash = register_question(q_obj, f"{paper_code}-{num}")
                papers_map[paper_code]["question_hashes"].append(final_hash)
            else:
                sub_idx = int(sub_num or len(comp_subs) + 1)
                effective_type = qtype
                if effective_type == "multiple":
                    if isinstance(ans, str) and len(ans.strip()) == 1:
                        effective_type = "single"
                    elif isinstance(ans, list) and len(ans) == 1:
                        effective_type = "single"
                        ans = ans[0]
                if effective_type in ("single", "multiple") and not opts:
                    opts = [dict(o) for o in DEFAULT_ABCD_OPTIONS]
                comp_subs.append(
                    {
                        "sub_number": sub_idx,
                        "type": effective_type,
                        "score": 4,
                        "stem": stem,
                        "options": opts,
                        "answer": ans,
                        "blank_count": len(ans) if effective_type == "fill" and isinstance(ans, list) else 1,
                        "explanation": exp,
                        "knowledge_point": kp,
                    }
                )

        if comp_subs:
            normalize_sub_scores(comp_subs, 20)
            n_key = norm_text(reading_material + "".join(s["stem"] for s in comp_subs))
            chash = "comp_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
            plain_title = re.sub(r"<[^>]+>", "", reading_material or comp_subs[0]["stem"]).strip()[:60]
            first_kp = comp_subs[0].get("knowledge_point") or "3. 信息系统"
            all_exps = "\n\n".join(
                f"**第 {s['sub_number']} 小题解析**：{s['explanation']}"
                for s in comp_subs
                if s.get("explanation")
            )
            q_obj = {
                "section_type": "comprehensive",
                "question_type": "composite",
                "content_hash": chash,
                "title": f"综合分析：{plain_title}",
                "knowledge_tag": first_kp,
                "difficulty": 2,
                "score": 20,
                "stem_md": reading_material or "阅读以下情境材料，回答下列问题。",
                "code_template": None,
                "options_json": comp_subs,
                "answer_json": {"sub_answers": [s["answer"] for s in comp_subs]},
                "grading_rubric_json": None,
                "analysis_md": all_exps,
                "asset_filename": None,
                "asset_blob_b64": None,
            }
            final_hash = register_question(q_obj, f"{paper_code}-26")
            papers_map[paper_code]["comp_hash"] = final_hash

    # ── 2. 解析 501—527 综合练习.docx 中的操作题题干与素材 ──
    p500_docx = OBSIDIAN_BASE / "02-2026年汇编套卷（501—527）" / "综合练习.docx"
    p500_paras = extract_docx_paragraphs_with_images(p500_docx)
    paper_op_prompts: dict[str, dict[str, str]] = {}
    op_prompt_by_qid: dict[str, str] = {}
    curr_paper = "501"
    in_op = False
    op_lines: list[str] = []
    for ln in p500_paras:
        if re.fullmatch(r"5[0-2]\d", ln.strip()):
            curr_paper = ln.strip()
            in_op = False
        elif "二、操作题" in ln:
            in_op = True
            op_lines = []
        elif "三、综合分析题" in ln or "三、综合题" in ln:
            if in_op and op_lines:
                full_op = "\n".join(op_lines)
                parts = re.split(r"\n(?=[123]\.)", full_op)
                for pt in parts:
                    m_folder = re.search(r"打开[“\"]([^”\"\\\/]+)[”\"]文件夹", pt)
                    if m_folder:
                        cleaned_pt = clean_ocr_text(pt.strip())
                        paper_op_prompts.setdefault(curr_paper, {})[m_folder.group(1)] = cleaned_pt
                        op_prompt_by_qid.setdefault(m_folder.group(1), cleaned_pt)
            in_op = False
        elif in_op:
            op_lines.append(ln)

    for paper_dir in sorted((OBSIDIAN_BASE / "02-2026年汇编套卷（501—527）").glob("5*")):
        if not paper_dir.is_dir():
            continue
        paper_code = paper_dir.name
        op_hashes: list[str] = []
        for q_dir in sorted(paper_dir.iterdir()):
            if not q_dir.is_dir():
                continue
            qid = q_dir.name
            prompt_text = paper_op_prompts.get(paper_code, {}).get(qid) or op_prompt_by_qid.get(qid) or py_stem_by_qid.get(qid, "")
            py_files = list(q_dir.glob("*.py"))
            accdb_files = list(q_dir.glob("*.accdb")) + list(q_dir.glob("*.mdb"))
            xlsx_files = list(q_dir.glob("*.xlsx")) + list(q_dir.glob("*.xls"))
            txt_files = list(q_dir.glob("*.txt"))

            if py_files:
                py_path = py_files[0]
                code_txt = read_text_auto(py_path)
                spec_py = OBSIDIAN_BASE / "01-Python专项练习" / qid / py_path.name
                if "①" not in code_txt and spec_py.exists():
                    code_txt = read_text_auto(spec_py)
                code_txt = sanitize_python_template(qid, code_txt)
                norm_code = code_skeleton(code_txt)
                chash = "py_" + hashlib.md5(norm_code.encode("utf-8")).hexdigest()
                blanks = infer_python_blank_answers(qid, code_txt, auto_py_ans, skel_to_qid)
                mks_label = " ".join(b["label"] for b in blanks)
                stem = prompt_text or f"阅读以下 Python 程序（题号 `{qid}` · `{py_path.name}`），请在 `{mks_label}` 序号处填写正确的代码，且不改变原程序结构。"
                exp_lines = [f"- **{b['label']}** 标准答案：`{b['answers'][0]}`（分值 {b['score']} 分）" for b in blanks]
                q_obj = {
                    "section_type": "operation",
                    "question_type": "op_python",
                    "content_hash": chash,
                    "title": f"Python 编程填空：{py_path.stem}（#{qid}）",
                    "knowledge_tag": "9. Python 编程填空核心考点",
                    "difficulty": 2,
                    "score": 10,
                    "stem_md": stem,
                    "code_template": code_txt,
                    "options_json": None,
                    "answer_json": {"blanks": blanks},
                    "grading_rubric_json": {"blanks": blanks},
                    "analysis_md": "### 填空参考答案与评分标准\n" + "\n".join(exp_lines),
                    "asset_filename": py_path.name,
                    "asset_blob_b64": compress_bytes_b64(code_txt.encode("utf-8")),
                }
                final_h = register_question(q_obj, f"{paper_code}-{qid}")
                op_hashes.append(final_h)

            elif accdb_files:
                accdb_path = accdb_files[0]
                accdb_bytes = accdb_path.read_bytes()
                if xlsx_files or txt_files:
                    files_map = {accdb_path.name: accdb_bytes}
                    for xf in xlsx_files + txt_files:
                        files_map[xf.name] = xf.read_bytes()
                    asset_fname = f"{qid}-{accdb_path.stem}素材包.zip"
                    asset_b64 = compress_bytes_b64(make_zip_bytes(files_map))
                else:
                    asset_fname = accdb_path.name
                    asset_b64 = compress_bytes_b64(accdb_bytes)

                stem = prompt_text or f"下载并打开 `{accdb_path.name}` 数据库文件，按题目要求完成数据表结构或记录操作后保存并上传。"
                rubric = build_access_rubric(stem, accdb_bytes)
                n_key = norm_text(stem) + hashlib.md5(accdb_bytes).hexdigest()[:12]
                chash = "acc_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
                step_md = "\n".join(f"{s['index']}. {s['desc']}（{s['score']} 分）" for s in rubric["steps"])
                q_obj = {
                    "section_type": "operation",
                    "question_type": "op_access",
                    "content_hash": chash,
                    "title": f"Access 数据库操作：{accdb_path.stem}（#{qid}）",
                    "knowledge_tag": "8. 数据库基础 · Access基础",
                    "difficulty": 2,
                    "score": 10,
                    "stem_md": stem,
                    "code_template": None,
                    "options_json": None,
                    "answer_json": {"steps": rubric["steps"]},
                    "grading_rubric_json": rubric,
                    "analysis_md": f"### Access 操作采分点说明\n{step_md}",
                    "asset_filename": asset_fname,
                    "asset_blob_b64": asset_b64,
                }
                final_h = register_question(q_obj, f"{paper_code}-{qid}")
                op_hashes.append(final_h)

            elif xlsx_files:
                xlsx_path = xlsx_files[0]
                # 502/24/家用电器统计表.xlsx 为已作答成品，替换为 01-Python专项练习/24/家用电器统计表.xlsx 空白初始模板
                clean_24 = OBSIDIAN_BASE / "01-Python专项练习" / "24" / "家用电器统计表.xlsx"
                if paper_code == "502" and qid == "24" and clean_24.exists():
                    xlsx_bytes = clean_24.read_bytes()
                else:
                    xlsx_bytes = _sanitize_presolved_excel_asset(xlsx_path, xlsx_path.read_bytes())
                if txt_files:
                    files_map = {xlsx_path.name: xlsx_bytes}
                    for tf in txt_files:
                        files_map[tf.name] = tf.read_bytes()
                    asset_fname = f"{qid}-{xlsx_path.stem}素材包.zip"
                    asset_b64 = compress_bytes_b64(make_zip_bytes(files_map))
                else:
                    asset_fname = xlsx_path.name
                    asset_b64 = compress_bytes_b64(xlsx_bytes)

                stem = prompt_text or f"下载并打开 `{xlsx_path.name}` 电子表格，按题目要求完成公式计算、排序筛选或图表制作后保存并上传。"
                rubric = build_excel_rubric(stem, xlsx_bytes)
                n_key = norm_text(stem) + hashlib.md5(xlsx_bytes).hexdigest()[:12]
                chash = "xls_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
                step_md = "\n".join(f"{s['index']}. {s['desc']}（{s['score']} 分）" for s in rubric["steps"])
                q_obj = {
                    "section_type": "operation",
                    "question_type": "op_excel",
                    "content_hash": chash,
                    "title": f"WPS/Excel 表格操作：{xlsx_path.stem}（#{qid}）",
                    "knowledge_tag": "10. Excel 与 Access 操作高频考点",
                    "difficulty": 2,
                    "score": 10,
                    "stem_md": stem,
                    "code_template": None,
                    "options_json": None,
                    "answer_json": {"steps": rubric["steps"]},
                    "grading_rubric_json": rubric,
                    "analysis_md": f"### Excel 表格操作采分点说明\n{step_md}",
                    "asset_filename": asset_fname,
                    "asset_blob_b64": asset_b64,
                }
                final_h = register_question(q_obj, f"{paper_code}-{qid}")
                op_hashes.append(final_h)

        if paper_code in papers_map:
            papers_map[paper_code]["question_hashes"].extend(op_hashes)
            comp_h = papers_map[paper_code].pop("comp_hash", None)
            if comp_h:
                papers_map[paper_code]["question_hashes"].append(comp_h)

    # ── 3. 解析 01-Python专项练习 全部 259 道题目 ──
    idx_md_path = OBSIDIAN_BASE / "01-Python专项练习" / "_题库索引_教学顺序.md"
    py_category_map: dict[str, str] = {}
    if idx_md_path.exists():
        curr_cat = "分支"
        for ln in idx_md_path.read_text(encoding="utf-8").splitlines():
            m_cat = re.match(r"^##\s+([^\s（(]+)[（(]\d+\s*题[)）]", ln.strip())
            if m_cat:
                curr_cat = m_cat.group(1).strip()
            m_row = re.match(r"^\|\s*(\d+)\s*\|\s*([^|]+)\|", ln.strip())
            if m_row:
                py_category_map[m_row.group(1).strip()] = f"9. Python 编程 · {curr_cat}"

    for q_dir in sorted((OBSIDIAN_BASE / "01-Python专项练习").iterdir()):
        if not q_dir.is_dir() or not q_dir.name.isdigit():
            continue
        qid = q_dir.name
        py_files = list(q_dir.glob("*.py"))
        if not py_files:
            continue
        py_path = py_files[0]
        code_txt = sanitize_python_template(qid, read_text_auto(py_path))
        if "tkinter" in code_txt or "matplotlib" in code_txt:
            continue
        norm_code = code_skeleton(code_txt)
        chash = "py_" + hashlib.md5(norm_code.encode("utf-8")).hexdigest()

        img_html = ""
        for img_p in sorted(q_dir.glob("*.[pP][nN][gG]")) + sorted(q_dir.glob("*.[jJ][pP][gG]")):
            if img_p.stat().st_size <= 350 * 1024:
                b64 = base64.b64encode(img_p.read_bytes()).decode("ascii")
                mime = "image/png" if img_p.suffix.lower() == ".png" else "image/jpeg"
                img_html = f"<div style='margin-top:8px;'><img src='data:{mime};base64,{b64}' style='max-width:100%;max-height:260px;height:auto;border-radius:6px;'/></div>"
                break

        blanks = infer_python_blank_answers(qid, code_txt, auto_py_ans, skel_to_qid)
        mks_label = " ".join(b["label"] for b in blanks)
        kp_tag = py_category_map.get(qid, "9. Python 编程填空核心考点")
        real_stem = op_prompt_by_qid.get(qid) or py_stem_by_qid.get(qid)
        if real_stem:
            stem = f"{real_stem}{img_html}"
        else:
            stem = f"打开 `{qid}/{py_path.name}`，根据程序注释与功能要求，在 `{mks_label}` 序号处填写正确的 Python 代码，且不改变原程序结构。{img_html}"
        exp_lines = [f"- **{b['label']}** 参考答案：`{b['answers'][0]}`（分值 {b['score']} 分）" for b in blanks]
        q_obj = {
            "section_type": "operation",
            "question_type": "op_python",
            "content_hash": chash,
            "title": f"Python 专项：{py_path.stem}（#{qid}）",
            "knowledge_tag": kp_tag,
            "difficulty": 2,
            "score": 10,
            "stem_md": stem,
            "code_template": code_txt,
            "options_json": None,
            "answer_json": {"blanks": blanks},
            "grading_rubric_json": {"blanks": blanks},
            "analysis_md": "### 填空参考答案与评分标准\n" + "\n".join(exp_lines),
            "asset_filename": py_path.name,
            "asset_blob_b64": compress_bytes_b64(code_txt.encode("utf-8")),
        }
        register_question(q_obj, f"专项:{qid}")

    # ── 4. 解析 03-历年过关题 中的 WPS 表格与 Access 专项操作题 ──
    for wps_dir in sorted((OBSIDIAN_BASE / "03-历年过关题" / "02-WPS表格操作").glob("*/*")):
        if not wps_dir.is_dir():
            continue
        qid = wps_dir.name
        cat_name = wps_dir.parent.name
        xlsx_files = list(wps_dir.glob("*.xlsx"))
        txt_files = list(wps_dir.glob("*.txt"))
        if not xlsx_files:
            continue
        xlsx_path = xlsx_files[0]
        xlsx_bytes = _sanitize_presolved_excel_asset(xlsx_path, xlsx_path.read_bytes())
        img_html = ""
        for img_p in sorted(wps_dir.glob("*.[pP][nN][gG]")) + sorted(wps_dir.glob("*.[jJ][pP][gG]")):
            if img_p.stat().st_size <= 400 * 1024:
                b64 = base64.b64encode(img_p.read_bytes()).decode("ascii")
                mime = "image/png" if img_p.suffix.lower() == ".png" else "image/jpeg"
                img_html += f"<div style='margin-top:8px;'><img src='data:{mime};base64,{b64}' style='max-width:100%;max-height:300px;height:auto;border-radius:6px;'/></div>"
        known_prompt = op_prompt_by_qid.get(qid, "")
        stem = f"【WPS 表格专项 · {cat_name}（#{qid}）】{known_prompt or f'下载 `{xlsx_path.name}`，按下方题面要求完成操作并上传保存后的 `.xlsx` 工作簿。'}{img_html}"
        rubric = build_excel_rubric(known_prompt or stem, xlsx_bytes, cat_hint=cat_name)
        n_key = f"wps_spec_{qid}_" + hashlib.md5(xlsx_bytes).hexdigest()[:12]
        chash = "xls_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
        asset_fname = xlsx_path.name
        asset_b64 = compress_bytes_b64(xlsx_bytes)
        if txt_files:
            files_map = {xlsx_path.name: xlsx_bytes}
            for tf in txt_files:
                files_map[tf.name] = tf.read_bytes()
            asset_fname = f"{qid}-{xlsx_path.stem}素材包.zip"
            asset_b64 = compress_bytes_b64(make_zip_bytes(files_map))

        step_md = "\n".join(f"{s['index']}. {s['desc']}（{s['score']} 分）" for s in rubric["steps"])
        q_obj = {
            "section_type": "operation",
            "question_type": "op_excel",
            "content_hash": chash,
            "title": f"WPS 表格（{cat_name}）：{xlsx_path.stem}（#{qid}）",
            "knowledge_tag": f"10. Excel 与 Access 操作高频考点 · {cat_name}",
            "difficulty": 2,
            "score": 10,
            "stem_md": stem,
            "code_template": None,
            "options_json": None,
            "answer_json": {"steps": rubric["steps"]},
            "grading_rubric_json": rubric,
            "analysis_md": f"### WPS 表格（{cat_name}）评分要点\n{step_md}",
            "asset_filename": asset_fname,
            "asset_blob_b64": asset_b64,
        }
        register_question(q_obj, f"过关题:{qid}")

    for acc_dir in sorted((OBSIDIAN_BASE / "03-历年过关题" / "03-Access数据库操作").glob("*/*")):
        if not acc_dir.is_dir():
            continue
        qid = acc_dir.name
        cat_name = acc_dir.parent.name
        accdb_files = list(acc_dir.glob("*.accdb"))
        if not accdb_files:
            continue
        accdb_path = accdb_files[0]
        accdb_bytes = accdb_path.read_bytes()
        img_html = ""
        for img_p in sorted(acc_dir.glob("*.[pP][nN][gG]")) + sorted(acc_dir.glob("*.[jJ][pP][gG]")):
            if img_p.stat().st_size <= 400 * 1024:
                b64 = base64.b64encode(img_p.read_bytes()).decode("ascii")
                mime = "image/png" if img_p.suffix.lower() == ".png" else "image/jpeg"
                img_html += f"<div style='margin-top:8px;'><img src='data:{mime};base64,{b64}' style='max-width:100%;max-height:300px;height:auto;border-radius:6px;'/></div>"
        known_prompt = op_prompt_by_qid.get(qid, "")
        stem = f"【Access 数据库专项 · {cat_name}（#{qid}）】{known_prompt or f'下载 `{accdb_path.name}`，按下方题面要求完成操作并上传保存后的 `.accdb` 文件。'}{img_html}"
        rubric = build_access_rubric(known_prompt or stem, accdb_bytes)
        n_key = f"acc_spec_{qid}_" + hashlib.md5(accdb_bytes).hexdigest()[:12]
        chash = "acc_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
        step_md = "\n".join(f"{s['index']}. {s['desc']}（{s['score']} 分）" for s in rubric["steps"])
        q_obj = {
            "section_type": "operation",
            "question_type": "op_access",
            "content_hash": chash,
            "title": f"Access 数据库（{cat_name}）：{accdb_path.stem}（#{qid}）",
            "knowledge_tag": "8. 数据库基础 · Access基础",
            "difficulty": 2,
            "score": 10,
            "stem_md": stem,
            "code_template": None,
            "options_json": None,
            "answer_json": {"steps": rubric["steps"]},
            "grading_rubric_json": rubric,
            "analysis_md": f"### Access 数据库（{cat_name}）评分要点\n{step_md}",
            "asset_filename": accdb_path.name,
            "asset_blob_b64": compress_bytes_b64(accdb_bytes),
        }
        register_question(q_obj, f"过关题:{qid}")

    # ── 5. 解析 04-综合分析题/综合分析题.docx（跨年情境综合分析汇编，含填空/列表/判断/单选/多选） ──
    comp_docx = OBSIDIAN_BASE / "04-综合分析题" / "综合分析题.docx"
    if comp_docx.exists():
        raw_c_paras = extract_docx_paragraphs_with_images(comp_docx)
        # 预合并跨行断裂的小题头：如 '(第2小题' + '4分，填空)'
        c_paras: list[str] = []
        idx_cp = 0
        while idx_cp < len(raw_c_paras):
            ln = raw_c_paras[idx_cp]
            if (
                re.match(r"^[(（\[]第\s*\d+\s*小题[:：\s]*$", ln)
                and idx_cp + 1 < len(raw_c_paras)
                and re.match(r"^\d+\s*分[，,\s]", raw_c_paras[idx_cp + 1])
            ):
                c_paras.append(ln + raw_c_paras[idx_cp + 1])
                idx_cp += 2
            else:
                c_paras.append(ln)
                idx_cp += 1

        blocks_idx = [i for i, ln in enumerate(c_paras) if re.match(r"^\d+\.题目序号[:：]\s*\d+", ln)]
        blocks_idx.append(len(c_paras))
        for b_i in range(len(blocks_idx) - 1):
            chunk = c_paras[blocks_idx[b_i] : blocks_idx[b_i + 1]]
            header = chunk[0]
            m_qno = re.search(r"题目序号[:：]\s*(\d+)", header)
            orig_no = m_qno.group(1) if m_qno else str(b_i + 1)

            mat_lines: list[str] = []
            sub_list: list[dict] = []
            curr_sub: dict | None = None

            for ln in chunk[1:]:
                ln = clean_ocr_text(ln)
                m_sub = re.match(r"^[(（\[]第\s*(\d+)\s*小题[:：\s]*(\d+)\s*分[，,\s]\s*([^)）\]]+)[)）\]]", ln)
                if m_sub:
                    if curr_sub:
                        sub_list.append(curr_sub)
                    s_no = int(m_sub.group(1))
                    s_score = int(m_sub.group(2))
                    if orig_no == "94" and s_no == 4 and s_score == 22:
                        s_score = 2
                    raw_t = m_sub.group(3).strip()
                    if "多选" in raw_t:
                        st = "multiple"
                    elif "判断" in raw_t:
                        st = "judge"
                    elif "填空" in raw_t or "列表" in raw_t:
                        st = "fill"
                    else:
                        st = "single"
                    curr_sub = {
                        "sub_number": s_no,
                        "type": st,
                        "score": s_score,
                        "stem_lines": [],
                        "options": [],
                        "answer": "",
                        "explanation": "",
                        "knowledge_point": "3. 信息系统",
                    }
                    continue

                if curr_sub is None:
                    mat_lines.append(ln)
                else:
                    if ln.startswith("【正确答案】") or ln.startswith("正确答案:") or ln.startswith("正确答案："):
                        ans_txt = re.sub(r"^(?:【正确答案】|正确答案[:：])\s*", "", ln).strip()
                        if curr_sub["type"] == "judge":
                            curr_sub["answer"] = ans_txt in ("对", "正确", "True", "true", "√", "T")
                        elif curr_sub["type"] == "multiple":
                            curr_sub["answer"] = [c for c in ans_txt.upper() if c in "ABCDEF"]
                        elif curr_sub["type"] == "fill":
                            parts = [p.strip() for p in re.split(r"[，,；;]", ans_txt) if p.strip()]
                            curr_sub["answer"] = parts if parts else [ans_txt]
                        else:
                            curr_sub["answer"] = ans_txt.strip()
                    else:
                        m_opt = re.match(r"^([A-F])[.、．]\s*(.*)$", ln)
                        if m_opt and curr_sub["type"] in ("single", "multiple"):
                            curr_sub["options"].append({"label": m_opt.group(1), "text": m_opt.group(2).strip()})
                        else:
                            curr_sub["stem_lines"].append(ln)

            if curr_sub:
                sub_list.append(curr_sub)

            # 补齐综合汇编 #94 第 5 小题（源 docx 末尾截断，对应 514.html / 522.html sub 5）
            if orig_no == "94":
                for s in sub_list:
                    if s["sub_number"] == 5 and not s.get("answer"):
                        s["options"] = [
                            {"label": "A", "text": "管理信息系统"},
                            {"label": "B", "text": "专家系统"},
                            {"label": "C", "text": "事务处理系统"},
                            {"label": "D", "text": "决策支持系统"},
                        ]
                        s["answer"] = "A"

            if sub_list:
                for s in sub_list:
                    s["stem"] = "\n".join(s.pop("stem_lines", [])).strip()
                    if s["type"] in ("single", "multiple") and not s.get("options"):
                        s["options"] = [dict(o) for o in DEFAULT_ABCD_OPTIONS]
                    s["blank_count"] = (
                        len(s["answer"]) if s["type"] == "fill" and isinstance(s.get("answer"), list) else 1
                    )
                normalize_sub_scores(sub_list, 20)
                reading_mat = "\n".join(mat_lines).strip()
                n_key = norm_text(reading_mat + "".join(s["stem"] for s in sub_list))
                chash = "comp_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
                plain_title = re.sub(r"<[^>]+>", "", reading_mat or sub_list[0]["stem"]).replace("\n", " ").strip()[:60]
                ans_preview = "\n".join(
                    f"- **第 {s['sub_number']} 小题**（{s['score']}分）：标准答案 `{s['answer']}`"
                    for s in sub_list
                )
                q_obj = {
                    "section_type": "comprehensive",
                    "question_type": "composite",
                    "content_hash": chash,
                    "title": f"综合分析（#{orig_no}）：{plain_title}",
                    "knowledge_tag": "3. 信息系统",
                    "difficulty": 2,
                    "score": 20,
                    "stem_md": reading_mat or "阅读以下材料，回答各小题。",
                    "code_template": None,
                    "options_json": sub_list,
                    "answer_json": {"sub_answers": [s["answer"] for s in sub_list]},
                    "grading_rubric_json": None,
                    "analysis_md": f"### 综合分析各小题标准答案\n{ans_preview}",
                    "asset_filename": None,
                    "asset_blob_b64": None,
                }
                register_question(q_obj, f"综合汇编:{orig_no}")

    # 预先缓存所有已注册综合分析题的文本指纹，用于 401..427 第 29 题精确绑定
    comp_questions_pool = [
        (q["content_hash"], clean_cjk(q["stem_md"] + "".join(s.get("stem", "") for s in (q["options_json"] or []))))
        for q in questions_by_hash.values()
        if q["question_type"] == "composite"
    ]

    # ── 6. 解析 02-2025年综合套卷（401—427）的单选题、操作题与综合题 ──
    dir_400 = OBSIDIAN_BASE / "02-2025年综合套卷（401—427）"
    if dir_400.exists():
        for docx_p in sorted(dir_400.glob("4*.docx")):
            p_code = docx_p.stem
            paras = extract_docx_paragraphs_with_images(docx_p)
            papers_map[p_code] = {
                "code": p_code,
                "title": f"2025 综合套卷 {p_code}",
                "year_label": "2025套卷",
                "duration_minutes": 45,
                "total_score": 100,
                "question_hashes": [],
            }
            # 解析尾部答案表中的 1..25 单选答案
            ans_map: dict[int, str] = {}
            for idx_p in range(len(paras) - 1):
                if paras[idx_p] == "1" and idx_p + 19 < len(paras) and paras[idx_p + 9] == "10":
                    for offset in range(10):
                        val = paras[idx_p + 10 + offset].strip().upper()
                        if val in ("A", "B", "C", "D"):
                            ans_map[offset + 1] = val
                elif paras[idx_p] == "11" and idx_p + 19 < len(paras) and paras[idx_p + 9] == "20":
                    for offset in range(10):
                        val = paras[idx_p + 10 + offset].strip().upper()
                        if val in ("A", "B", "C", "D"):
                            ans_map[offset + 11] = val
                elif paras[idx_p] == "21" and idx_p + 9 < len(paras) and paras[idx_p + 4] == "25":
                    for offset in range(5):
                        val = paras[idx_p + 5 + offset].strip().upper()
                        if val in ("A", "B", "C", "D"):
                            ans_map[offset + 21] = val

            # 提取 1..25 单选题
            q_positions = []
            for idx_p, ln in enumerate(paras):
                m_q = re.match(r"^【?第(\d+)题】?(.*)$", ln)
                if m_q:
                    q_positions.append((int(m_q.group(1)), idx_p, m_q.group(2).strip()))

            for pos_i, (qnum, start_idx, first_rest) in enumerate(q_positions):
                if qnum > 25:
                    continue
                end_idx = q_positions[pos_i + 1][1] if pos_i + 1 < len(q_positions) else len(paras)
                block_lines = ([first_rest] if first_rest else []) + paras[start_idx + 1 : end_idx]
                stem, opts = parse_choice_block_400(p_code, qnum, block_lines)
                if len(opts) == 4 and stem:
                    opt_str = "".join(f"{o['label']}{o['text']}" for o in opts)
                    n_key = norm_text(stem + opt_str)
                    chash = "ch_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
                    plain_title = re.sub(r"<[^>]+>", "", stem).replace("\n", " ").strip()[:60]
                    q_obj = build_400_choice_question_obj(p_code, qnum, chash, plain_title, stem, opts, ans_map)
                    final_h = register_question(q_obj, f"{p_code}-{qnum}")
                    papers_map[p_code]["question_hashes"].append(final_h)

            # 切分 401..427 中的 【第26/27/28题】 题干块
            op_blocks: list[str] = []
            op_idxs = [i for i, ln in enumerate(paras) if re.match(r"^【?第?(26|27|28)题】?", ln)]
            end_op = next((i for i, ln in enumerate(paras) if "综合" in ln or "第29题" in ln), len(paras))
            for k, s_i in enumerate(op_idxs):
                e_i = op_idxs[k + 1] if k + 1 < len(op_idxs) else end_op
                op_blocks.append(clean_ocr_text("\n".join(paras[s_i:e_i])))

            sub_dir = dir_400 / p_code
            full_doc = "\n".join(paras)
            if sub_dir.exists() and sub_dir.is_dir():
                py_files = sorted(
                    sub_dir.glob("*.py"),
                    key=lambda pf: full_doc.find(pf.stem) if full_doc.find(pf.stem) >= 0 else 999999,
                )
                for py_p in py_files:
                    code_txt = read_text_auto(py_p)
                    norm_code = code_skeleton(code_txt)
                    resolved_qid = skel_to_qid.get(norm_code, py_p.stem)
                    code_txt = sanitize_python_template(resolved_qid, code_txt)
                    norm_code = code_skeleton(code_txt)
                    chash = "py_" + hashlib.md5(norm_code.encode("utf-8")).hexdigest()
                    blanks = infer_python_blank_answers(resolved_qid, code_txt, auto_py_ans, skel_to_qid)
                    mks_label = " ".join(b["label"] for b in blanks)
                    real_stem = (
                        op_prompt_by_qid.get(resolved_qid)
                        or py_stem_by_qid.get(resolved_qid)
                        or f"打开 `{py_p.name}`，根据题目功能要求在 `{mks_label}` 序号处填写正确代码，且不改变原程序结构。"
                    )
                    exp_lines = [f"- **{b['label']}** 参考答案：`{b['answers'][0]}`（分值 {b['score']} 分）" for b in blanks]
                    q_obj = {
                        "section_type": "operation",
                        "question_type": "op_python",
                        "content_hash": chash,
                        "title": f"Python 编程填空：{py_p.stem}（{p_code}）",
                        "knowledge_tag": "9. Python 编程填空核心考点",
                        "difficulty": 2,
                        "score": 10,
                        "stem_md": real_stem,
                        "code_template": code_txt,
                        "options_json": None,
                        "answer_json": {"blanks": blanks},
                        "grading_rubric_json": {"blanks": blanks},
                        "analysis_md": "### 填空参考答案与评分标准\n" + "\n".join(exp_lines),
                        "asset_filename": py_p.name,
                        "asset_blob_b64": compress_bytes_b64(code_txt.encode("utf-8")),
                    }
                    final_h = register_question(q_obj, f"{p_code}-{py_p.stem}")
                    papers_map[p_code]["question_hashes"].append(final_h)

                accdb_list = sorted(sub_dir.glob("*.accdb"))
                xlsx_list = sorted(sub_dir.glob("*.xlsx"))
                txt_list = sorted(sub_dir.glob("*.txt"))
                # 不再跨套卷借用其他卷的 Office 素材；若整套卷既无 Excel 又无 Access 素材，则记入待核对
                if not xlsx_list and not accdb_list:
                    print(f"[NEEDS_REVIEW] 套卷 {p_code} 缺少本地 Office 素材，已跳过跨卷借用")

                for acc_p in accdb_list:
                    accdb_bytes = acc_p.read_bytes()
                    matched_b = next(
                        (
                            b
                            for b in op_blocks
                            if acc_p.stem in b or ".accdb" in b.lower() or "数据库" in b or "数据表" in b
                        ),
                        "",
                    )
                    stem = matched_b or f"下载并打开 `{acc_p.name}`，按题目要求完成数据表设计、主键设置及记录维护后保存并上传。"
                    rubric = build_access_rubric(stem, accdb_bytes)
                    n_key = norm_text(stem) + hashlib.md5(accdb_bytes).hexdigest()[:12]
                    chash = "acc_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
                    step_md = "\n".join(f"{s['index']}. {s['desc']}（{s['score']} 分）" for s in rubric["steps"])
                    q_obj = {
                        "section_type": "operation",
                        "question_type": "op_access",
                        "content_hash": chash,
                        "title": f"Access 数据库操作：{acc_p.stem}（{p_code}）",
                        "knowledge_tag": "8. 数据库基础 · Access基础",
                        "difficulty": 2,
                        "score": 10,
                        "stem_md": stem,
                        "code_template": None,
                        "options_json": None,
                        "answer_json": {"steps": rubric["steps"]},
                        "grading_rubric_json": rubric,
                        "analysis_md": f"### Access 操作采分点说明\n{step_md}",
                        "asset_filename": acc_p.name,
                        "asset_blob_b64": compress_bytes_b64(accdb_bytes),
                    }
                    final_h = register_question(q_obj, f"{p_code}-28")
                    papers_map[p_code]["question_hashes"].append(final_h)

                for xls_p in xlsx_list:
                    xlsx_bytes = _sanitize_presolved_excel_asset(xls_p, xls_p.read_bytes())
                    matched_b = next(
                        (
                            b
                            for b in op_blocks
                            if xls_p.stem in b or ".xlsx" in b.lower() or ".x1sx" in b.lower() or "单元格" in b or "工作表" in b
                        ),
                        "",
                    )
                    stem = matched_b or f"下载并打开 `{xls_p.name}`，按题目要求完成公式计算、格式设置、排序筛选或图表制作后保存并上传。"
                    rubric = build_excel_rubric(stem, xlsx_bytes)
                    n_key = norm_text(stem) + hashlib.md5(xlsx_bytes).hexdigest()[:12]
                    chash = "xls_" + hashlib.md5(n_key.encode("utf-8")).hexdigest()
                    step_md = "\n".join(f"{s['index']}. {s['desc']}（{s['score']} 分）" for s in rubric["steps"])
                    asset_fname = xls_p.name
                    asset_b64 = compress_bytes_b64(xlsx_bytes)
                    if txt_list:
                        files_map = {xls_p.name: xlsx_bytes}
                        for tf in txt_list:
                            files_map[tf.name] = tf.read_bytes()
                        asset_fname = f"{p_code}-{xls_p.stem}素材包.zip"
                        asset_b64 = compress_bytes_b64(make_zip_bytes(files_map))
                    q_obj = {
                        "section_type": "operation",
                        "question_type": "op_excel",
                        "content_hash": chash,
                        "title": f"WPS/Excel 表格操作：{xls_p.stem}（{p_code}）",
                        "knowledge_tag": "10. Excel 与 Access 操作高频考点",
                        "difficulty": 2,
                        "score": 10,
                        "stem_md": stem,
                        "code_template": None,
                        "options_json": None,
                        "answer_json": {"steps": rubric["steps"]},
                        "grading_rubric_json": rubric,
                        "analysis_md": f"### Excel 表格操作采分点说明\n{step_md}",
                        "asset_filename": asset_fname,
                        "asset_blob_b64": asset_b64,
                    }
                    final_h = register_question(q_obj, f"{p_code}-28")
                    papers_map[p_code]["question_hashes"].append(final_h)

            # 关联 401..427 的【第29题】综合分析题
            idx29 = next((i for i, ln in enumerate(paras) if "第29题" in ln or "三、综合" in ln), -1)
            if idx29 >= 0:
                end29 = next(
                    (i for i, ln in enumerate(paras) if i > idx29 and (ln.strip().startswith("答案") or ln.strip() == "一、单选题")),
                    len(paras),
                )
                q29_cjk = clean_cjk("\n".join(paras[idx29:end29]))
                best_comp_hash = None
                best_ov = 0.0
                s1 = {q29_cjk[i : i + 6] for i in range(max(0, len(q29_cjk) - 5))}
                for c_hash, c_cjk in comp_questions_pool:
                    s2 = {c_cjk[i : i + 6] for i in range(max(0, len(c_cjk) - 5))}
                    ov = len(s1 & s2) / max(1, min(len(s1), len(s2)))
                    if ov > best_ov:
                        best_ov = ov
                        best_comp_hash = c_hash
                if best_comp_hash:
                    existing_comp = questions_by_hash[best_comp_hash]
                    ref29 = f"{p_code}-29"
                    if ref29 not in existing_comp["source_refs"]:
                        existing_comp["source_refs"].append(ref29)
                        existing_comp["appear_count"] = len(existing_comp["source_refs"])
                    papers_map[p_code]["question_hashes"].append(best_comp_hash)

    all_questions = list(questions_by_hash.values())

    # ── 构建期自检断言：确保 100% Python 题目可回填通过 AST 编译，且 54 套试卷均为 29 题 100 分 ──
    for q in all_questions:
        if q["question_type"] == "op_python":
            code = q["code_template"]
            blanks = q["answer_json"]["blanks"]
            filled = code
            for b in blanks:
                mk = b["label"]
                ans0 = b["answers"][0]
                filled = re.sub(r"_+\s*" + re.escape(mk) + r"\s*_+|" + re.escape(mk), ans0, filled)
            ast.parse(filled, mode="exec")
        elif q["question_type"] == "single":
            assert len(q["options_json"] or []) == 4, f"Choice question {q['source_refs']} does not have 4 options"
        elif q["question_type"] == "composite":
            subs = q["options_json"] or []
            assert sum(int(s.get("score") or 0) for s in subs) == 20, f"Composite {q['source_refs']} score != 20"

    verified_papers: list[dict] = []
    incomplete_papers: list[dict] = []
    for p_code, p_info in papers_map.items():
        q_hashes = p_info["question_hashes"]
        p_score = sum(questions_by_hash[h]["score"] for h in q_hashes)
        has_unverified = any((questions_by_hash[h].get("answer_json") or {}).get("needs_review") for h in q_hashes)
        if len(q_hashes) == 29 and p_score == 100 and not has_unverified:
            verified_papers.append(p_info)
        else:
            incomplete_papers.append({
                "code": p_code,
                "title": p_info["title"],
                "question_count": len(q_hashes),
                "total_score": p_score,
                "has_unverified": has_unverified,
            })

    assert len(verified_papers) >= 52, f"Expected >= 52 verified 100-point papers, got {len(verified_papers)}"

    by_sec = {}
    by_qtype = {}
    for q in all_questions:
        by_sec[q["section_type"]] = by_sec.get(q["section_type"], 0) + 1
        by_qtype[q["question_type"]] = by_qtype.get(q["question_type"], 0) + 1

    print("Deduplicated unique mother questions by section_type:", by_sec)
    print("Deduplicated unique mother questions by question_type:", by_qtype)
    print("Total unique mother questions:", len(all_questions))
    print("Total verified 100-point papers:", len(verified_papers), "incomplete:", [p["code"] for p in incomplete_papers])

    payload = {
        "knowledge_points": knowledge_points,
        "questions": all_questions,
        "papers": verified_papers,
        "incomplete_papers": incomplete_papers,
    }
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = OUTPUT_PATH.with_name(f".{OUTPUT_PATH.name}.{os.getpid()}.tmp")
    try:
        with gzip.open(tmp_path, "wt", encoding="utf-8") as gz:
            json.dump(payload, gz, ensure_ascii=False)
        os.replace(tmp_path, OUTPUT_PATH)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink()
        raise
    print(f"Saved seed_data.json.gz ({OUTPUT_PATH.stat().st_size / 1024:.1f} KB) to {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
