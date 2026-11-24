"""Excel 图表核验：仅使用工作表和图表工作表实际关联的图表。"""

from collections import Counter
from dataclasses import dataclass
import re
from typing import Any

from openpyxl.utils.cell import get_column_letter, range_boundaries

from app.services.it_exam.grading_excel_scope import resolve_baseline_sheet, sheet_in_targets
from app.services.it_exam.grading_excel_targets import extract_rename_sheet_map, extract_required_target_sheets

_CHART_TYPE_KEYWORDS = (
    (("折线图",), "line"),
    (("柱形图", "柱状图"), "column"),
    (("条形图",), "bar"),
    (("圆环图",), "doughnut"),
    (("饼图",), "pie"),
    (("散点图",), "scatter"),
    (("面积图",), "area"),
    (("雷达图",), "radar"),
)
_PLOT_TYPES = {
    "lineChart": "line", "line3DChart": "line", "pieChart": "pie", "pie3DChart": "pie", "ofPieChart": "pie",
    "doughnutChart": "doughnut", "scatterChart": "scatter", "bubbleChart": "scatter",
    "areaChart": "area", "area3DChart": "area", "radarChart": "radar",
}
_SOURCE_BOX_RE = re.compile(r"以\s*(?:单元格区域\s*)?(\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+)\s*为数据源", re.I)
_REQUIRED_TITLE_RE = re.compile(r'标题\s*为\s*[“"]([^”"]+)[”"]')
_Range = tuple[int, int, int, int]  # min_col, min_row, max_col, max_row
_Reference = tuple[str, _Range]


@dataclass(frozen=True)
class _LineSeries:
    values: _Reference | None
    categories: _Reference | None
    marked: bool


@dataclass(frozen=True)
class _Chart:
    types: tuple[str, ...]
    title: str
    lines: tuple[tuple[_LineSeries, ...], ...]


def _chart_ref(source: Any) -> _Reference | None:
    sheet, sep, coords = (getattr(source, "f", None) or "").rpartition("!")
    if not sep:
        return None
    try:
        return sheet.strip("'").replace("''", "'"), range_boundaries(coords)
    except ValueError:
        return None


def _chart_title(chart: Any, cells: dict, cached_values: dict) -> str:
    text = getattr(chart.title, "tx", None)
    if text is None:
        return ""
    if text.strRef is not None:
        ref = _chart_ref(text.strRef)
        if ref is not None:
            sheet, (col, row, last_col, last_row) = ref
            if col and row and (col, row) == (last_col, last_row):
                key = f"{sheet}!{get_column_letter(col)}{row}"
                return str(cached_values.get(key, cells.get(key, ""))).strip()
        return ""
    return "".join(run.t or "" for paragraph in text.rich.paragraphs for run in paragraph.r).strip() if text.rich else ""


def _line_series(series: Any, chart_marker: bool) -> _LineSeries:
    categories = series.cat
    category_ref = (categories.numRef or categories.strRef or categories.multiLvlStrRef) if categories else None
    return _LineSeries(
        _chart_ref(getattr(series.val, "numRef", None)), _chart_ref(category_ref),
        chart_marker or bool(getattr(series.marker, "symbol", None)),
    )


def _chart_type(plot: Any) -> str:
    if plot.tagname in {"barChart", "bar3DChart"}:
        return "bar" if plot.type == "bar" else "column"
    return _PLOT_TYPES.get(plot.tagname, plot.tagname)


def _chart_structure(chart: Any, cells: dict, cached_values: dict) -> _Chart:
    plots = chart._charts or [chart]
    lines = tuple(
        tuple(_line_series(s, getattr(plot, "marker", None) is True) for s in plot.series)
        for plot in plots if _chart_type(plot) == "line"
    )
    return _Chart(tuple(_chart_type(plot) for plot in plots), _chart_title(chart, cells, cached_values) if lines else "", lines)


def collect_excel_charts(workbook: Any, cells: dict, cached_values: dict) -> dict[str, list[_Chart]]:
    return {
        sheet.title: [_chart_structure(chart, cells, cached_values) for chart in sheet._charts]
        for sheet in (*workbook.worksheets, *workbook.chartsheets)
    }


def _source_first_data_row(
    sheet: str, box: _Range, snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> int | None:
    base = resolve_baseline_sheet(sheet, snap, init_snap, rename_map)
    source, name = (init_snap, base) if init_snap.get("sheet_bounds") else (snap, sheet)
    bounds = source["sheet_bounds"].get(name)
    if not bounds:
        return None
    left, top, right, bottom = box
    min_row, max_row, min_col, max_col = bounds
    if not (min_row <= top <= bottom <= max_row and min_col <= left <= right <= max_col):
        return None
    source_cells, uploaded_cells = source["cell_values"], snap["cell_values"]
    coordinates = (f"{get_column_letter(col)}{row}" for col in range(left, right + 1) for row in range(top, bottom + 1))
    if any(source_cells.get(f"{name}!{coord}") and not uploaded_cells.get(f"{sheet}!{coord}") for coord in coordinates):
        return None
    header = (source["tables"].get(name) or {}).get("header_row")
    return top + int(header == top)


def _line_sources_match(
    series: tuple[_LineSeries, ...], box: _Range, snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> bool:
    if not series or series[0].values is None:
        return False
    sheet = series[0].values[0]
    first = _source_first_data_row(sheet, box, snap, init_snap, rename_map)
    if first is None:
        return False
    left, _, right, last = box
    category = (sheet.casefold(), (left, first, left, last))
    expected = {(sheet.casefold(), (col, first, col, last)) for col in range(left + int(left != right), right + 1)}
    values = {(ref[0].casefold(), ref[1]) for s in series if (ref := s.values)}
    if len(series) != len(expected) or values != expected:
        return False
    return left == right or all(s.categories and (s.categories[0].casefold(), s.categories[1]) == category for s in series)


def _line_chart_matches(chart: _Chart, box: _Range | None, title: str, markers: bool, snap: dict, init_snap: dict, rename_map: dict[str, str]) -> bool:
    return (not title or chart.title == title) and any(
        (not markers or (series and all(s.marked for s in series)))
        and (box is None or _line_sources_match(series, box, snap, init_snap, rename_map))
        for series in chart.lines
    )


def _added_types(after: list[_Chart], before: list[_Chart]) -> set[str]:
    return set(Counter(t for chart in after for t in chart.types) - Counter(t for chart in before for t in chart.types))


def _sheet_has_matching_new_chart(
    after: list[_Chart],
    before: list[_Chart],
    types: set[str],
    box: _Range | None,
    title: str,
    markers: bool,
    up_snap: dict,
    init_snap: dict,
    rename_map: dict[str, str],
) -> bool:
    if len(after) <= len(before):
        return False
    if types == {"line"} and (box or title or markers):
        matches = sum(_line_chart_matches(ch, box, title, markers, up_snap, init_snap, rename_map) for ch in after)
        already_matched = sum(_line_chart_matches(ch, box, title, markers, init_snap, init_snap, {}) for ch in before)
        return matches > already_matched
    return not types or bool(types.intersection(_added_types(after, before)))


def check_excel_chart(desc: str, up_snap: dict, init_snap: dict, init_sheets: list[str]) -> str:
    rename_map = extract_rename_sheet_map(desc)
    target_sheets = extract_required_target_sheets(desc, up_snap, init_snap, init_sheets)
    types = {kind for cues, kind in _CHART_TYPE_KEYWORDS if any(cue in desc for cue in cues)}
    source_match = _SOURCE_BOX_RE.search(desc)
    title_match = _REQUIRED_TITLE_RE.search(desc)
    box = range_boundaries(source_match[1]) if source_match else None
    title = title_match[1].strip() if title_match else ""
    markers = "带数据标记" in desc
    for sheet, after in up_snap["charts_by_sheet"].items():
        if not sheet_in_targets(sheet, target_sheets):
            continue
        base = resolve_baseline_sheet(sheet, up_snap, init_snap, rename_map)
        before = (init_snap.get("charts_by_sheet") or {}).get(base) or []
        if _sheet_has_matching_new_chart(after, before, types, box, title, markers, up_snap, init_snap, rename_map):
            return f"已在工作表“{sheet}”插入符合要求的图表对象"
    return ""
