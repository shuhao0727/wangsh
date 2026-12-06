import type {
  LessonWorksheetLiveData,
  LessonWorksheetTemplate,
  WorksheetDownloadMode,
  WorksheetTableSpec,
} from "./worksheetTypes";

const PAGE_WIDTH_TWIPS = 11906; // A4 width (210mm)
const PAGE_HEIGHT_TWIPS = 16838; // A4 height (297mm)
const PAGE_MARGIN_TB_TWIPS = 1080;
const PAGE_MARGIN_LR_TWIPS = 1134;
const CONTENT_WIDTH_TWIPS = PAGE_WIDTH_TWIPS - PAGE_MARGIN_LR_TWIPS * 2; // 9638 twips

const COLOR_INK = "1E293B";
const COLOR_MUTED = "64748B";
const COLOR_PRIMARY = "1D4ED8";
const COLOR_ACCENT_SOFT = "EFF6FF";
const COLOR_CALLOUT_BG = "F8FAFC";
const COLOR_BORDER = "CBD5E1";
const COLOR_SUCCESS = "15803D";

const UTF8_ENCODER = new TextEncoder();

interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.byteLength; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function currentDosDateTime(): { dosTime: number; dosDate: number } {
  const now = new Date();
  const year = Math.max(1980, now.getFullYear());
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | ((seconds >> 1) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function buildZipStore(entries: ZipEntry[]): Uint8Array {
  const { dosTime, dosDate } = currentDosDateTime();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = UTF8_ENCODER.encode(entry.name);
    const dataBytes = entry.bytes;
    const sum = crc32(dataBytes);
    const byteSize = dataBytes.byteLength;

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const ldv = new DataView(localHeader.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true);
    ldv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    ldv.setUint16(8, 0, true); // STORE
    ldv.setUint16(10, dosTime, true);
    ldv.setUint16(12, dosDate, true);
    ldv.setUint32(14, sum, true);
    ldv.setUint32(18, byteSize, true);
    ldv.setUint32(22, byteSize, true);
    ldv.setUint16(26, nameBytes.byteLength, true);
    ldv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
    const cdv = new DataView(centralHeader.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, dosTime, true);
    cdv.setUint16(14, dosDate, true);
    cdv.setUint32(16, sum, true);
    cdv.setUint32(20, byteSize, true);
    cdv.setUint32(24, byteSize, true);
    cdv.setUint16(28, nameBytes.byteLength, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.byteLength + byteSize;
  }

  let cdSize = 0;
  for (const part of centralParts) {
    cdSize += part.byteLength;
  }

  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, cdSize, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true);

  const totalBytes = offset + cdSize + eocd.byteLength;
  const out = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.byteLength;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.byteLength;
  }
  out.set(eocd, cursor);
  return out;
}

function sanitizeXmlText(raw: string): string {
  // Remove XML 1.0 illegal control characters while preserving tabs and newlines.
  return raw
    .split("")
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code === 0x09 || code === 0x0a || code === 0x0d || code >= 0x20;
    })
    .join("");
}

function escapeXml(raw: string): string {
  return sanitizeXmlText(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function runXml(
  text: string,
  opts?: {
    bold?: boolean;
    sizeHalfPt?: number;
    colorHex?: string;
    italic?: boolean;
  },
): string {
  const size = opts?.sizeHalfPt ?? 20;
  const color = opts?.colorHex ?? COLOR_INK;
  const rPrParts = [
    `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="微软雅黑" w:cs="Calibri"/>`,
    opts?.bold ? "<w:b/>" : "",
    opts?.italic ? "<w:i/>" : "",
    `<w:color w:val="${color}"/>`,
    `<w:sz w:val="${size}"/>`,
    `<w:szCs w:val="${size}"/>`,
  ]
    .filter(Boolean)
    .join("");
  return `<w:r><w:rPr>${rPrParts}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function multiLineParagraphsXml(
  text: string,
  opts?: {
    bold?: boolean;
    sizeHalfPt?: number;
    colorHex?: string;
    spaceBefore?: number;
    spaceAfter?: number;
    lineRuleVal?: number;
    align?: "left" | "center" | "right";
    keepNext?: boolean;
  },
): string {
  const lines = text.length > 0 ? text.split(/\r?\n/) : [""];
  const spaceBefore = opts?.spaceBefore ?? 0;
  const spaceAfter = opts?.spaceAfter ?? 80;
  const lineVal = opts?.lineRuleVal ?? 280;
  const pPrParts = [
    opts?.keepNext ? "<w:keepNext/>" : "",
    `<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${lineVal}" w:lineRule="auto"/>`,
    opts?.align ? `<w:jc w:val="${opts.align}"/>` : "",
  ]
    .filter(Boolean)
    .join("");

  return lines
    .map(
      (line) =>
        `<w:p><w:pPr>${pPrParts}</w:pPr>${runXml(line, {
          bold: opts?.bold,
          sizeHalfPt: opts?.sizeHalfPt,
          colorHex: opts?.colorHex,
        })}</w:p>`,
    )
    .join("");
}

const FULL_TABLE_PCT50 = 5000; // OOXML pct scale where 5000 equals 100%

interface TableColLayout {
  twips: number[];
  pct50: number[];
}

function distributeTotal(total: number, weights: number[], minUnit: number): number[] {
  const sum = weights.reduce((acc, v) => acc + (v > 0 ? v : 1), 0);
  const out: number[] = [];
  let allocated = 0;
  for (let i = 0; i < weights.length; i += 1) {
    if (i === weights.length - 1) {
      out.push(Math.max(minUnit, total - allocated));
    } else {
      const share = Math.max(minUnit, Math.round(((weights[i] > 0 ? weights[i] : 1) / sum) * total));
      out.push(share);
      allocated += share;
    }
  }
  return out;
}

function resolveColLayout(columnsCount: number, colWidthsPct?: number[]): TableColLayout {
  if (columnsCount <= 0) {
    return { twips: [CONTENT_WIDTH_TWIPS], pct50: [FULL_TABLE_PCT50] };
  }
  const weights =
    colWidthsPct && colWidthsPct.length === columnsCount
      ? colWidthsPct
      : Array.from({ length: columnsCount }, () => 100 / columnsCount);
  return {
    twips: distributeTotal(CONTENT_WIDTH_TWIPS, weights, 400),
    pct50: distributeTotal(FULL_TABLE_PCT50, weights, 250),
  };
}

function tableBordersXml(borderHex = COLOR_BORDER, sizeEighthPt = 6): string {
  return (
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="${sizeEighthPt}" w:space="0" w:color="${borderHex}"/>` +
    `<w:left w:val="single" w:sz="${sizeEighthPt}" w:space="0" w:color="${borderHex}"/>` +
    `<w:bottom w:val="single" w:sz="${sizeEighthPt}" w:space="0" w:color="${borderHex}"/>` +
    `<w:right w:val="single" w:sz="${sizeEighthPt}" w:space="0" w:color="${borderHex}"/>` +
    `<w:insideH w:val="single" w:sz="${sizeEighthPt}" w:space="0" w:color="${borderHex}"/>` +
    `<w:insideV w:val="single" w:sz="${sizeEighthPt}" w:space="0" w:color="${borderHex}"/>` +
    `</w:tblBorders>`
  );
}

interface CellBuildSpec {
  text: string;
  colPct50: number;
  bold?: boolean;
  sizeHalfPt?: number;
  colorHex?: string;
  fillHex?: string;
  align?: "left" | "center" | "right";
  vAlign?: "top" | "center";
  leftAccentHex?: string;
}

function buildTableCellXml(cell: CellBuildSpec): string {
  const borders = cell.leftAccentHex
    ? `<w:tcBorders>` +
      `<w:top w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>` +
      `<w:left w:val="single" w:sz="18" w:space="0" w:color="${cell.leftAccentHex}"/>` +
      `<w:bottom w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>` +
      `<w:right w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>` +
      `</w:tcBorders>`
    : "";
  const shd = cell.fillHex ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.fillHex}"/>` : "";
  const vAlign = `<w:vAlign w:val="${cell.vAlign ?? "center"}"/>`;
  return (
    `<w:tc>` +
    `<w:tcPr><w:tcW w:w="${cell.colPct50}" w:type="pct"/>${borders}${shd}${vAlign}</w:tcPr>` +
    multiLineParagraphsXml(cell.text, {
      bold: cell.bold,
      sizeHalfPt: cell.sizeHalfPt ?? 19,
      colorHex: cell.colorHex ?? COLOR_INK,
      spaceBefore: 20,
      spaceAfter: 20,
      lineRuleVal: 260,
      align: cell.align ?? "left",
    }) +
    `</w:tc>`
  );
}

function buildGridAndHeaderXml(layout: TableColLayout, borderHex = COLOR_BORDER): string {
  const gridCols = layout.twips.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  return (
    `<w:tblPr>` +
    `<w:tblW w:w="${FULL_TABLE_PCT50}" w:type="pct"/>` +
    tableBordersXml(borderHex) +
    `<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar>` +
    `<w:top w:w="90" w:type="dxa"/><w:left w:w="130" w:type="dxa"/>` +
    `<w:bottom w:w="90" w:type="dxa"/><w:right w:w="130" w:type="dxa"/>` +
    `</w:tblCellMar>` +
    `</w:tblPr>` +
    `<w:tblGrid>${gridCols}</w:tblGrid>`
  );
}

function buildSectionHeadingXml(title: string): string {
  return (
    `<w:p>` +
    `<w:pPr>` +
    `<w:keepNext/>` +
    `<w:spacing w:before="220" w:after="90" w:line="280" w:lineRule="auto"/>` +
    `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="3" w:color="${COLOR_PRIMARY}"/></w:pBdr>` +
    `</w:pPr>` +
    runXml(title, { bold: true, sizeHalfPt: 24, colorHex: COLOR_PRIMARY }) +
    `</w:p>`
  );
}

function buildWriteBoxXml(
  contentText: string,
  minHeightTwips = 720,
  promptHint = "填写与记录：",
): string {
  const layout = resolveColLayout(1);
  const innerParagraphs = contentText.trim()
    ? multiLineParagraphsXml(contentText, {
        sizeHalfPt: 19,
        colorHex: COLOR_INK,
        spaceBefore: 20,
        spaceAfter: 20,
        lineRuleVal: 260,
      })
    : multiLineParagraphsXml(`${promptHint}\n`, {
        sizeHalfPt: 17,
        colorHex: COLOR_MUTED,
        spaceBefore: 20,
        spaceAfter: 20,
        lineRuleVal: 260,
      });

  return (
    `<w:tbl>` +
    buildGridAndHeaderXml(layout) +
    `<w:tr>` +
    `<w:trPr><w:cantSplit/><w:trHeight w:val="${minHeightTwips}" w:hRule="atLeast"/></w:trPr>` +
    `<w:tc><w:tcPr><w:tcW w:w="${layout.pct50[0]}" w:type="pct"/><w:vAlign w:val="top"/></w:tcPr>` +
    innerParagraphs +
    `</w:tc>` +
    `</w:tr>` +
    `</w:tbl>`
  );
}

function buildDataTableXml(table: WorksheetTableSpec, bodyRowHeightTwips = 500): string {
  const layout = resolveColLayout(table.columns.length, table.colWidthsPct);
  const headerRow =
    `<w:tr>` +
    `<w:trPr><w:tblHeader/><w:cantSplit/><w:trHeight w:val="420" w:hRule="atLeast"/></w:trPr>` +
    table.columns
      .map((col, idx) =>
        buildTableCellXml({
          text: col,
          colPct50: layout.pct50[idx],
          bold: true,
          sizeHalfPt: 19,
          colorHex: COLOR_PRIMARY,
          fillHex: COLOR_ACCENT_SOFT,
          align: "left",
        }),
      )
      .join("") +
    `</w:tr>`;

  const bodyRows = table.rows
    .map(
      (row) =>
        `<w:tr>` +
        `<w:trPr><w:cantSplit/><w:trHeight w:val="${bodyRowHeightTwips}" w:hRule="atLeast"/></w:trPr>` +
        table.columns
          .map((_, idx) =>
            buildTableCellXml({
              text: row[idx] ?? "",
              colPct50: layout.pct50[idx],
              bold: idx === 0 && Boolean(row[idx]?.trim()),
              sizeHalfPt: 19,
              colorHex: COLOR_INK,
              vAlign: "center",
            }),
          )
          .join("") +
        `</w:tr>`,
    )
    .join("");

  return `<w:tbl>${buildGridAndHeaderXml(layout)}${headerRow}${bodyRows}</w:tbl>`;
}

function buildBannerXml(template: LessonWorksheetTemplate, mode: WorksheetDownloadMode): string {
  const modeLabel = mode === "filled" ? "本堂实验记录版" : "空白任务单";
  const courseSub = `${template.courseTitle} · 第 ${template.lessonNumber} 课（约 ${template.durationMinutes} 分钟） · [${modeLabel}]`;
  const titleText = `学生学习任务单：${template.lessonTitle}`;
  return (
    multiLineParagraphsXml(courseSub, {
      bold: true,
      sizeHalfPt: 18,
      colorHex: COLOR_PRIMARY,
      spaceBefore: 0,
      spaceAfter: 40,
    }) +
    multiLineParagraphsXml(titleText, {
      bold: true,
      sizeHalfPt: 30,
      colorHex: COLOR_INK,
      spaceBefore: 0,
      spaceAfter: 140,
    })
  );
}

function buildStudentInfoTableXml(mode: WorksheetDownloadMode, liveData?: LessonWorksheetLiveData): string {
  const filled = mode === "filled";
  const groupVal = filled && liveData?.draft.groupName.trim() ? liveData.draft.groupName.trim() : "";
  const membersVal = filled && liveData?.draft.members.trim() ? liveData.draft.members.trim() : "";
  const todayStr = filled ? new Date().toISOString().slice(0, 10) : "";

  const layout = resolveColLayout(4, [16, 34, 16, 34]);
  const rows: { label1: string; val1: string; label2: string; val2: string }[] = [
    { label1: "班  级", val1: "", label2: "小组名称", val2: groupVal },
    { label1: "小组成员", val1: membersVal, label2: "日  期", val2: todayStr },
  ];

  const trs = rows
    .map(
      (r) =>
        `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="420" w:hRule="atLeast"/></w:trPr>` +
        buildTableCellXml({ text: r.label1, colPct50: layout.pct50[0], bold: true, fillHex: COLOR_CALLOUT_BG }) +
        buildTableCellXml({ text: r.val1, colPct50: layout.pct50[1] }) +
        buildTableCellXml({ text: r.label2, colPct50: layout.pct50[2], bold: true, fillHex: COLOR_CALLOUT_BG }) +
        buildTableCellXml({ text: r.val2, colPct50: layout.pct50[3] }) +
        `</w:tr>`,
    )
    .join("");

  return `<w:tbl>${buildGridAndHeaderXml(layout)}${trs}</w:tbl>`;
}

function buildCoreGoalCalloutXml(coreGoal: string): string {
  const layout = resolveColLayout(1);
  return (
    multiLineParagraphsXml("", { spaceBefore: 0, spaceAfter: 60, lineRuleVal: 200 }) +
    `<w:tbl>` +
    buildGridAndHeaderXml(layout) +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
    buildTableCellXml({
      text: `本课核心认知目标：${coreGoal}`,
      colPct50: layout.pct50[0],
      bold: false,
      sizeHalfPt: 19,
      colorHex: COLOR_INK,
      fillHex: COLOR_CALLOUT_BG,
      leftAccentHex: COLOR_PRIMARY,
    }) +
    `</w:tr></w:tbl>`
  );
}

function buildPythonTableXml(
  template: LessonWorksheetTemplate,
  mode: WorksheetDownloadMode,
  liveData?: LessonWorksheetLiveData,
): string {
  const passedSet = new Set(mode === "filled" && liveData ? liveData.passedPythonLevels : []);
  const layout = resolveColLayout(3, [14, 58, 28]);
  const header =
    `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/><w:trHeight w:val="400" w:hRule="atLeast"/></w:trPr>` +
    buildTableCellXml({ text: "关卡", colPct50: layout.pct50[0], bold: true, colorHex: COLOR_PRIMARY, fillHex: COLOR_ACCENT_SOFT }) +
    buildTableCellXml({ text: "纯 Python 核心任务", colPct50: layout.pct50[1], bold: true, colorHex: COLOR_PRIMARY, fillHex: COLOR_ACCENT_SOFT }) +
    buildTableCellXml({ text: "完成标记与关键输出", colPct50: layout.pct50[2], bold: true, colorHex: COLOR_PRIMARY, fillHex: COLOR_ACCENT_SOFT }) +
    `</w:tr>`;

  const rows = template.step4Experiment.pythonLevels
    .map((lv) => {
      const done = passedSet.has(lv.level);
      const statusText =
        mode === "filled" ? (done ? "☑ 已通过挑战" : "☐ 未完成") : "☐ 已完成（简记结果）：";
      return (
        `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="460" w:hRule="atLeast"/></w:trPr>` +
        buildTableCellXml({ text: `第 ${lv.level} 关`, colPct50: layout.pct50[0], bold: true }) +
        buildTableCellXml({ text: lv.title, colPct50: layout.pct50[1] }) +
        buildTableCellXml({
          text: statusText,
          colPct50: layout.pct50[2],
          colorHex: done ? COLOR_SUCCESS : COLOR_INK,
          bold: done,
        }) +
        `</w:tr>`
      );
    })
    .join("");

  return `<w:tbl>${buildGridAndHeaderXml(layout)}${header}${rows}</w:tbl>`;
}

function buildLiveCardsTableXml(liveData: LessonWorksheetLiveData): string {
  if (liveData.cards.length === 0) return "";
  const cards = liveData.cards.slice(0, 4);
  const layout = resolveColLayout(cards.length);
  const rowCells = cards
    .map((card, idx) =>
      buildTableCellXml({
        text: `${card.label}\n${card.value}\n${card.sub}`,
        colPct50: layout.pct50[idx],
        fillHex: card.highlight ? COLOR_ACCENT_SOFT : COLOR_CALLOUT_BG,
        colorHex: card.highlight ? COLOR_PRIMARY : COLOR_INK,
        sizeHalfPt: 18,
      }),
    )
    .join("");
  const extraLine =
    liveData.extraRecords && liveData.extraRecords.length > 0
      ? multiLineParagraphsXml(
          `附加记录：${liveData.extraRecords.map((r) => `${r.label}：${r.value}`).join(" ｜ ")}`,
          { sizeHalfPt: 18, colorHex: COLOR_MUTED, spaceBefore: 60, spaceAfter: 80 },
        )
      : "";

  return (
    multiLineParagraphsXml("【系统自动带入的本堂实验战绩摘要】", {
      bold: true,
      sizeHalfPt: 19,
      colorHex: COLOR_PRIMARY,
      spaceBefore: 100,
      spaceAfter: 60,
    }) +
    `<w:tbl>${buildGridAndHeaderXml(layout)}<w:tr><w:trPr><w:cantSplit/></w:trPr>${rowCells}</w:tr></w:tbl>` +
    extraLine
  );
}

function buildReportOutlineTableXml(
  template: LessonWorksheetTemplate,
  mode: WorksheetDownloadMode,
  liveData?: LessonWorksheetLiveData,
): string {
  const layout = resolveColLayout(2, [34, 66]);
  const header =
    `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/><w:trHeight w:val="400" w:hRule="atLeast"/></w:trPr>` +
    buildTableCellXml({ text: "汇报维度", colPct50: layout.pct50[0], bold: true, colorHex: COLOR_PRIMARY, fillHex: COLOR_ACCENT_SOFT }) +
    buildTableCellXml({ text: "小组证据与核心结论（含数据 / 参数 / 截图结论）", colPct50: layout.pct50[1], bold: true, colorHex: COLOR_PRIMARY, fillHex: COLOR_ACCENT_SOFT }) +
    `</w:tr>`;

  const draftValues = [
    mode === "filled" ? liveData?.draft.section1.trim() ?? "" : "",
    mode === "filled" ? liveData?.draft.section2.trim() ?? "" : "",
    mode === "filled" ? liveData?.draft.section3.trim() ?? "" : "",
  ];

  const rows = template.step5Report.sectionLabels
    .map(
      (label, idx) =>
        `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="820" w:hRule="atLeast"/></w:trPr>` +
        buildTableCellXml({
          text: `${idx + 1}. ${label}`,
          colPct50: layout.pct50[0],
          bold: true,
          fillHex: COLOR_CALLOUT_BG,
          vAlign: "top",
        }) +
        buildTableCellXml({
          text: draftValues[idx] ?? "",
          colPct50: layout.pct50[1],
          vAlign: "top",
        }) +
        `</w:tr>`,
    )
    .join("");

  return `<w:tbl>${buildGridAndHeaderXml(layout)}${header}${rows}</w:tbl>`;
}

function buildSelfAssessmentTableXml(
  template: LessonWorksheetTemplate,
  mode: WorksheetDownloadMode,
  liveData?: LessonWorksheetLiveData,
): string {
  const layout = resolveColLayout(2, [28, 72]);
  const quizTotal = liveData?.quizTotal ?? 5;
  const quizLine =
    mode === "filled" && liveData && liveData.quizAnswered > 0
      ? `答对 ${liveData.quizCorrect} / ${quizTotal} 题（已作答 ${liveData.quizAnswered} 题）`
      : `____ / ${quizTotal} 题（请简记一道最易错题的关键原因：                              ）`;

  const rows = [
    ...(quizTotal > 0
      ? [
          {
            label: "当堂微检验战绩",
            val: quizLine,
            rowH: 480,
          },
        ]
      : []),
    {
      label: "课堂收获与疑问",
      val: `${template.step5Report.reflectionPrompt}\n`,
      rowH: 760,
    },
    {
      label: "组内分工与星级互评",
      val: "本组得分（请勾选）： ☆   ☆   ☆   ☆   ☆     ｜     互评亮点记录：",
      rowH: 480,
    },
  ];

  const trs = rows
    .map(
      (r) =>
        `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${r.rowH}" w:hRule="atLeast"/></w:trPr>` +
        buildTableCellXml({
          text: r.label,
          colPct50: layout.pct50[0],
          bold: true,
          fillHex: COLOR_CALLOUT_BG,
          vAlign: "top",
        }) +
        buildTableCellXml({ text: r.val, colPct50: layout.pct50[1], vAlign: "top" }) +
        `</w:tr>`,
    )
    .join("");

  return `<w:tbl>${buildGridAndHeaderXml(layout)}${trs}</w:tbl>`;
}

function buildDocumentXml(
  template: LessonWorksheetTemplate,
  mode: WorksheetDownloadMode,
  liveData?: LessonWorksheetLiveData,
): string {
  const parts: string[] = [
    buildBannerXml(template, mode),
    buildStudentInfoTableXml(mode, liveData),
    buildCoreGoalCalloutXml(template.coreGoal),

    // 任务一
    buildSectionHeadingXml(`任务一 · ${template.step1Intro.title}`),
    multiLineParagraphsXml(template.step1Intro.prompt, { sizeHalfPt: 20, spaceAfter: 60 }),
    multiLineParagraphsXml(`填写提示：${template.step1Intro.recordHint}`, {
      sizeHalfPt: 18,
      colorHex: COLOR_MUTED,
      spaceAfter: 80,
    }),
    buildWriteBoxXml("", 760, "我的课前猜想与对比记录："),

    // 任务二
    buildSectionHeadingXml(`任务二 · ${template.step2Explore.title}`),
    multiLineParagraphsXml(template.step2Explore.guide, { sizeHalfPt: 20, spaceAfter: 60 }),
    multiLineParagraphsXml(`表 1：${template.step2Explore.table.title}`, {
      bold: true,
      sizeHalfPt: 19,
      colorHex: COLOR_INK,
      spaceBefore: 40,
      spaceAfter: 60,
      keepNext: true,
    }),
    buildDataTableXml(template.step2Explore.table, 540),
    template.step2Explore.table.note
      ? multiLineParagraphsXml(`说明：${template.step2Explore.table.note}`, {
          sizeHalfPt: 18,
          colorHex: COLOR_MUTED,
          spaceBefore: 60,
          spaceAfter: 80,
        })
      : "",

    // 任务三
    buildSectionHeadingXml(`任务三 · ${template.step3Theory.title}`),
    ...template.step3Theory.prompts.map((item, idx) => {
      const lines = item.answerLines ?? 2;
      const boxTwips = Math.max(540, lines * 360);
      return (
        multiLineParagraphsXml(`${idx + 1}. ${item.label}`, {
          bold: true,
          sizeHalfPt: 19,
          spaceBefore: 80,
          spaceAfter: 40,
          keepNext: true,
        }) +
        (item.hint
          ? multiLineParagraphsXml(`提示：${item.hint}`, {
              sizeHalfPt: 18,
              colorHex: COLOR_MUTED,
              spaceAfter: 50,
              keepNext: true,
            })
          : "") +
        buildWriteBoxXml("", boxTwips, "要点提炼：")
      );
    }),

    // 任务四
    buildSectionHeadingXml(`任务四 · ${template.step4Experiment.title}`),
    multiLineParagraphsXml(template.step4Experiment.guide, { sizeHalfPt: 20, spaceAfter: 60 }),
    template.step4Experiment.table
      ? multiLineParagraphsXml(`表 2：${template.step4Experiment.table.title}`, {
          bold: true,
          sizeHalfPt: 19,
          spaceBefore: 40,
          spaceAfter: 60,
          keepNext: true,
        }) +
        buildDataTableXml(template.step4Experiment.table, 500) +
        (template.step4Experiment.table.note
          ? multiLineParagraphsXml(`说明：${template.step4Experiment.table.note}`, {
              sizeHalfPt: 18,
              colorHex: COLOR_MUTED,
              spaceBefore: 50,
              spaceAfter: 70,
            })
          : "")
      : "",
    multiLineParagraphsXml(`实验关键发现：${template.step4Experiment.discoveryPrompt}`, {
      bold: true,
      sizeHalfPt: 19,
      spaceBefore: 100,
      spaceAfter: 50,
      keepNext: true,
    }),
    buildWriteBoxXml("", 680, "我的实验发现记录："),
    multiLineParagraphsXml("Python 真代码接管通关记录：", {
      bold: true,
      sizeHalfPt: 19,
      spaceBefore: 110,
      spaceAfter: 50,
      keepNext: true,
    }),
    buildPythonTableXml(template, mode, liveData),
    multiLineParagraphsXml(`沙盒自主改参实验：${template.step4Experiment.sandboxPrompt}`, {
      bold: true,
      sizeHalfPt: 19,
      spaceBefore: 100,
      spaceAfter: 50,
      keepNext: true,
    }),
    buildWriteBoxXml("", 620, "参数修改与输出结果观察："),

    // 任务五
    buildSectionHeadingXml(`任务五 · ${template.step5Report.title}`),
    mode === "filled" && liveData ? buildLiveCardsTableXml(liveData) : "",
    multiLineParagraphsXml("小组汇报发言提纲：", {
      bold: true,
      sizeHalfPt: 19,
      spaceBefore: 80,
      spaceAfter: 50,
      keepNext: true,
    }),
    buildReportOutlineTableXml(template, mode, liveData),
    multiLineParagraphsXml(
      (liveData?.quizTotal ?? 5) > 0 ? "当堂微检验与学习自评：" : "课堂反思与学习自评：",
      {
        bold: true,
        sizeHalfPt: 19,
        spaceBefore: 110,
        spaceAfter: 50,
        keepNext: true,
      },
    ),
    buildSelfAssessmentTableXml(template, mode, liveData),
  ];

  const sectPr =
    `<w:sectPr>` +
    `<w:headerReference w:type="default" r:id="rId2"/>` +
    `<w:footerReference w:type="default" r:id="rId3"/>` +
    `<w:pgSz w:w="${PAGE_WIDTH_TWIPS}" w:h="${PAGE_HEIGHT_TWIPS}"/>` +
    `<w:pgMar w:top="${PAGE_MARGIN_TB_TWIPS}" w:right="${PAGE_MARGIN_LR_TWIPS}" w:bottom="${PAGE_MARGIN_TB_TWIPS}" w:left="${PAGE_MARGIN_LR_TWIPS}" w:header="560" w:footer="560" w:gutter="0"/>` +
    `</w:sectPr>`;

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<w:body>${parts.filter(Boolean).join("")}${sectPr}</w:body>` +
    `</w:document>`
  );
}

function buildStylesXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults><w:rPrDefault><w:rPr>` +
    `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="微软雅黑" w:cs="Calibri"/>` +
    `<w:lang w:val="en-US" w:eastAsia="zh-CN"/>` +
    `<w:sz w:val="20"/><w:szCs w:val="20"/>` +
    `</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>` +
    `<w:spacing w:before="0" w:after="80" w:line="280" w:lineRule="auto"/>` +
    `</w:pPr></w:pPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal">` +
    `<w:name w:val="Normal"/><w:qFormat/>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading1">` +
    `<w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    `<w:rPr><w:b/><w:color w:val="${COLOR_INK}"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading2">` +
    `<w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    `<w:rPr><w:b/><w:color w:val="${COLOR_PRIMARY}"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>` +
    `</w:style>` +
    `</w:styles>`
  );
}

function buildHeaderXml(template: LessonWorksheetTemplate): string {
  const headerText = `《${template.courseTitle}》 · 第 ${template.lessonNumber} 课 ${template.shortTitle} · 学生学习任务单`;
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    multiLineParagraphsXml(headerText, {
      sizeHalfPt: 16,
      colorHex: COLOR_MUTED,
      spaceBefore: 0,
      spaceAfter: 0,
      align: "right",
    }) +
    `</w:hdr>`
  );
}

function buildFooterXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>` +
    runXml("第 ", { sizeHalfPt: 16, colorHex: COLOR_MUTED }) +
    `<w:fldSimple w:instr="PAGE"/>` +
    runXml(" 页 / 共 ", { sizeHalfPt: 16, colorHex: COLOR_MUTED }) +
    `<w:fldSimple w:instr="NUMPAGES"/>` +
    runXml(" 页 · 高中信息技术互动课堂", { sizeHalfPt: 16, colorHex: COLOR_MUTED }) +
    `</w:p></w:ftr>`
  );
}

function buildContentTypesXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>` +
    `<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-package.extended-properties+xml"/>` +
    `</Types>`
  );
}

function buildRootRelsXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
    `</Relationships>`
  );
}

function buildDocumentRelsXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>` +
    `</Relationships>`
  );
}

function buildCorePropsXml(template: LessonWorksheetTemplate): string {
  const isoNow = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${escapeXml(`第${template.lessonNumber}课 ${template.shortTitle} 学生学习任务单`)}</dc:title>` +
    `<dc:subject>${escapeXml(template.courseTitle)}</dc:subject>` +
    `<dc:creator>WangSh 互动课堂</dc:creator>` +
    `<cp:lastModifiedBy>WangSh 互动课堂</cp:lastModifiedBy>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:modified>` +
    `</cp:coreProperties>`
  );
}

function buildAppPropsXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
    `<Application>WangSh Interactive Classroom</Application>` +
    `</Properties>`
  );
}

export function buildLessonWorksheetFilename(
  template: LessonWorksheetTemplate,
  mode: WorksheetDownloadMode,
): string {
  const numStr = String(template.lessonNumber).padStart(2, "0");
  const safeShort = template.shortTitle
    .replace(/[\\/:*?"<>|（）()\s]+/g, "")
    .slice(0, 24);
  const modeSuffix = mode === "filled" ? "本堂记录版" : "空白版";
  return `第${numStr}课-${safeShort || template.lessonId}-学生任务单-${modeSuffix}.docx`;
}

export function buildLessonWorksheetDocxBytes(
  template: LessonWorksheetTemplate,
  mode: WorksheetDownloadMode,
  liveData?: LessonWorksheetLiveData,
): Uint8Array {
  const entries: ZipEntry[] = [
    { name: "[Content_Types].xml", bytes: UTF8_ENCODER.encode(buildContentTypesXml()) },
    { name: "_rels/.rels", bytes: UTF8_ENCODER.encode(buildRootRelsXml()) },
    { name: "docProps/core.xml", bytes: UTF8_ENCODER.encode(buildCorePropsXml(template)) },
    { name: "docProps/app.xml", bytes: UTF8_ENCODER.encode(buildAppPropsXml()) },
    { name: "word/_rels/document.xml.rels", bytes: UTF8_ENCODER.encode(buildDocumentRelsXml()) },
    { name: "word/styles.xml", bytes: UTF8_ENCODER.encode(buildStylesXml()) },
    { name: "word/header1.xml", bytes: UTF8_ENCODER.encode(buildHeaderXml(template)) },
    { name: "word/footer1.xml", bytes: UTF8_ENCODER.encode(buildFooterXml()) },
    {
      name: "word/document.xml",
      bytes: UTF8_ENCODER.encode(buildDocumentXml(template, mode, liveData)),
    },
  ];
  return buildZipStore(entries);
}

export function downloadLessonWorksheetDocx(
  template: LessonWorksheetTemplate,
  mode: WorksheetDownloadMode,
  liveData?: LessonWorksheetLiveData,
): string {
  const bytes = buildLessonWorksheetDocxBytes(template, mode, liveData);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const filename = buildLessonWorksheetFilename(template, mode);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
